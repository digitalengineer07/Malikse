import React, { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, type ImageProps, type ImageSourcePropType, type ImageURISource } from "react-native";
import api, { authService } from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";

export interface PropertyImageProps extends ImageProps {
  isPublic?: boolean;
  thumbnailWidth?: number;
  fallbackSource?: ImageSourcePropType;
  onAspectRatio?: (ratio: number) => void;
}

export function resolveAdaptivePhotoFrame(naturalRatio?: number) {
  const isExtremeAspect = Boolean(naturalRatio && (naturalRatio < 0.78 || naturalRatio > 1.85));
  const frameAspectRatio = naturalRatio ? Math.min(1.85, Math.max(0.78, naturalRatio)) : 4 / 3;
  return { frameAspectRatio, isExtremeAspect };
}

// In-memory cache for private blob URLs to prevent redundant network fetches
const blobCache = new Map<string, string>();

function normalizePhotoUri(rawUri: string | undefined, apiOrigin: string | undefined): string | undefined {
  if (!rawUri) return undefined;
  const trimmed = rawUri.trim();
  if (!trimmed) return undefined;
  const targetOrigin = (apiOrigin || "https://server.malikse.com").replace(/\/+$/, "");
  if (trimmed.startsWith("/property-photos/")) return `${targetOrigin}${trimmed}`;
  const malikSePhotoMatch = /^https?:\/\/[^/?#]+(\/property-photos\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(?:jpg|jpeg|png|webp)(?:\?[^#]*)?)$/i.exec(trimmed);
  if (malikSePhotoMatch) return `${targetOrigin}${malikSePhotoMatch[1]}`;
  return trimmed;
}

function sourceKey(source: ImageSourcePropType | undefined): string {
  if (!source) return "none";
  if (typeof source === "number") return `asset:${source}`;
  if (Array.isArray(source)) return source.map(item => item?.uri || "").join(",");
  if (typeof source === "object" && "uri" in source) return `uri:${source.uri || ""}`;
  return String(source);
}

// Never send account credentials to externally hosted listing images.
export default function PropertyImage(props: PropertyImageProps) {
  const accessToken = useAuthStore(state => state.accessToken);
  const apiOrigin = React.useMemo(() => {
    try {
      return new URL(api.defaults.baseURL || "https://server.malikse.com").origin;
    } catch {
      return "https://server.malikse.com";
    }
  }, []);
  const rawUri = typeof props.source === "object" && !Array.isArray(props.source) ? (props.source as ImageURISource)?.uri : undefined;
  const normalizedOriginalUri = React.useMemo(() => normalizePhotoUri(rawUri, apiOrigin), [rawUri, apiOrigin]);
  const instanceKey = [
    normalizedOriginalUri ? `uri:${normalizedOriginalUri}` : sourceKey(props.source),
    props.isPublic ? "pub" : "priv",
    props.thumbnailWidth || 0,
    accessToken ? accessToken.slice(-8) : "anon",
    sourceKey(props.fallbackSource),
  ].join("|");

  return (
    <PropertyImageInner
      key={instanceKey}
      {...props}
      apiOrigin={apiOrigin}
      originalUri={normalizedOriginalUri}
      accessToken={accessToken}
    />
  );
}

function PropertyImageInner(
  props: PropertyImageProps & { apiOrigin: string; originalUri?: string; accessToken?: string | null },
) {
  const {
    isPublic,
    thumbnailWidth,
    fallbackSource,
    onAspectRatio,
    source: rawSource,
    onError,
    onLoad,
    style: rawStyle,
    apiOrigin,
    originalUri,
    accessToken,
    ...restProps
  } = props;
  const flattenedStyle = StyleSheet.flatten(rawStyle);
  // Static require(...) assets carry intrinsic pixel dimensions that override StyleSheet.absoluteFill in Yoga unless 100% width/height are set.
  const resolvedStyle =
    flattenedStyle?.position === "absolute" && flattenedStyle.width === undefined && flattenedStyle.height === undefined
      ? [rawStyle, { width: "100%" as const, height: "100%" as const }]
      : rawStyle;
  const source = rawSource as ImageURISource | undefined;
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [retriedAuthUri, setRetriedAuthUri] = useState<string | null>(null);
  const [refreshedAuthUri, setRefreshedAuthUri] = useState<string | null>(null);

  // Append thumbnail width optimization query if applicable
  const optimizedUri = React.useMemo(() => {
    if (!originalUri) return undefined;
    if (thumbnailWidth && originalUri.includes("/property-photos/") && !originalUri.includes("w=")) {
      const sep = originalUri.includes("?") ? "&" : "?";
      return `${originalUri}${sep}w=${thumbnailWidth}`;
    }
    return originalUri;
  }, [originalUri, thumbnailWidth]);

  const usingFallback = Boolean(optimizedUri && failedUri === optimizedUri && fallbackSource);
  const uri = usingFallback ? undefined : optimizedUri;

  let protectedUri = false;
  try {
    const url = new URL(optimizedUri || "");
    protectedUri = url.origin === apiOrigin && url.pathname.startsWith("/property-photos/");
  } catch { /* Bundled images and external images need no authentication. */ }

  const useAuth = !isPublic || (Boolean(accessToken) && retriedAuthUri === optimizedUri);
  const cacheKey = uri && accessToken ? `${accessToken}\n${uri}` : undefined;
  const cachedBlob = cacheKey ? blobCache.get(cacheKey) : undefined;
  const [download, setDownload] = useState<{ key: string; blob: string }>();

  useEffect(() => {
    // If it's a public listing image, the browser/app can fetch directly without auth headers
    if (!useAuth || usingFallback) return;
    if (Platform.OS !== "web" || !protectedUri || !uri || !cacheKey || cachedBlob) return;

    const controller = new AbortController();
    api.get(uri, { responseType: "blob", signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      const blob = URL.createObjectURL(response.data);
      blobCache.set(cacheKey, blob);
      setDownload({ key: cacheKey, blob });
    }).catch(() => {
      if (!controller.signal.aborted && fallbackSource) {
        setFailedUri(uri);
      }
    });

    return () => {
      controller.abort();
    };
  }, [uri, protectedUri, cacheKey, cachedBlob, useAuth, usingFallback, fallbackSource]);

  const handleLoad = (event: any) => {
    const src = event?.nativeEvent?.source;
    const target = event?.nativeEvent?.target ?? event?.target;
    const w = Number(src?.width || target?.naturalWidth || 0);
    const h = Number(src?.height || target?.naturalHeight || 0);
    if (w > 0 && h > 0 && onAspectRatio) {
      onAspectRatio(w / h);
    }
    onLoad?.(event);
  };

  const handleError = (event: any) => {
    if (optimizedUri && !useAuth && protectedUri && accessToken) {
      setRetriedAuthUri(optimizedUri);
      return;
    }
    if (optimizedUri && useAuth && protectedUri && accessToken && refreshedAuthUri !== optimizedUri) {
      setRefreshedAuthUri(optimizedUri);
      void authService
        .getMe()
        .then(() => {
          if (useAuthStore.getState().accessToken === accessToken && fallbackSource && !usingFallback) {
            setFailedUri(optimizedUri);
          }
        })
        .catch(() => {
          if (fallbackSource && !usingFallback) setFailedUri(optimizedUri);
        });
      return;
    }
    if (optimizedUri && fallbackSource && !usingFallback) {
      setFailedUri(optimizedUri);
    }
    onError?.(event);
  };

  const unauthenticatedSource = uri
    ? { ...source, uri }
    : rawSource && typeof rawSource === "object" && !Array.isArray(rawSource) && "uri" in rawSource
      ? fallbackSource
      : rawSource || fallbackSource;

  if (usingFallback && fallbackSource) {
    return (
      <Image
        key={`fallback:${uri || "none"}:${String(fallbackSource)}`}
        {...restProps}
        style={resolvedStyle}
        onLoad={handleLoad}
        source={fallbackSource}
      />
    );
  }

  // If public or unauthenticated, let browser/app render natively and leverage HTTP/disk caching
  if (!useAuth || !protectedUri || !accessToken) {
    return (
      <Image
        key={uri ? `pub:${uri}` : `asset:${sourceKey(unauthenticatedSource)}`}
        {...restProps}
        style={resolvedStyle}
        onLoad={handleLoad}
        onError={handleError}
        source={unauthenticatedSource}
      />
    );
  }

  if (Platform.OS === "web") {
    const activeBlob = download && download.key === cacheKey ? download.blob : cachedBlob;
    return (
      <Image
        key={`web:${uri || "none"}:${activeBlob ? "blob" : "fb"}`}
        {...restProps}
        style={resolvedStyle}
        onLoad={activeBlob ? handleLoad : onLoad}
        onError={handleError}
        source={activeBlob ? { uri: activeBlob } : fallbackSource}
      />
    );
  }

  return (
    <Image
      key={`auth:${uri || "none"}:${accessToken.slice(-8)}`}
      {...restProps}
      style={resolvedStyle}
      onLoad={handleLoad}
      onError={handleError}
      source={{ ...source, uri, headers: { ...source?.headers, Authorization: `Bearer ${accessToken}` } }}
    />
  );
}
