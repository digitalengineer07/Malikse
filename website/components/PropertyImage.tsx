import React, { useEffect, useState } from "react";
import { Image, Platform, StyleSheet, type ImageProps, type ImageURISource } from "react-native";
import api from "../src/services/authService";
import { useAuthStore } from "../src/store/authStore";

export interface PropertyImageProps extends ImageProps {
  isPublic?: boolean;
  thumbnailWidth?: number;
  fallbackUri?: string;
  onAspectRatio?: (ratio: number) => void;
}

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

// Never send account credentials to externally hosted listing images.
export default function PropertyImage(props: PropertyImageProps) {
  const accessToken = useAuthStore(state => state.accessToken);
  const apiOrigin = React.useMemo(() => {
    try {
      const base = api.defaults.baseURL || (typeof window !== "undefined" ? window.location.origin : "https://server.malikse.com");
      return new URL(base, typeof window !== "undefined" ? window.location.origin : undefined).origin;
    } catch {
      return "https://server.malikse.com";
    }
  }, []);
  const rawUri = typeof props.source === "object" && !Array.isArray(props.source) ? (props.source as ImageURISource)?.uri : typeof props.source === "string" ? props.source : undefined;
  const normalizedOriginalUri = React.useMemo(() => normalizePhotoUri(rawUri, apiOrigin), [rawUri, apiOrigin]);
  const instanceKey = [
    normalizedOriginalUri || String(props.source || "none"),
    props.isPublic ? "pub" : "priv",
    props.thumbnailWidth || 0,
    accessToken ? accessToken.slice(-8) : "anon",
    props.fallbackUri || "",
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
    fallbackUri,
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
  const resolvedStyle =
    flattenedStyle?.position === "absolute" && flattenedStyle.width === undefined && flattenedStyle.height === undefined
      ? [rawStyle, { width: "100%" as const, height: "100%" as const }]
      : rawStyle;
  const source = rawSource as ImageURISource | undefined;
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const [retriedAuthUri, setRetriedAuthUri] = useState<string | null>(null);

  // Append thumbnail width optimization query if applicable
  const optimizedUri = React.useMemo(() => {
    if (!originalUri) return undefined;
    if (thumbnailWidth && originalUri.includes("/property-photos/") && !originalUri.includes("w=")) {
      const sep = originalUri.includes("?") ? "&" : "?";
      return `${originalUri}${sep}w=${thumbnailWidth}`;
    }
    return originalUri;
  }, [originalUri, thumbnailWidth]);

  const usingFallback = Boolean(optimizedUri && failedUri === optimizedUri && fallbackUri);
  const uri = usingFallback ? fallbackUri : (optimizedUri || fallbackUri);

  let protectedUri = false;
  try {
    const url = new URL(optimizedUri || "");
    protectedUri = url.origin === apiOrigin && url.pathname.startsWith("/property-photos/");
  } catch { /* Bundled images and external images need no authentication. */ }

  const useAuth = !isPublic || (Boolean(accessToken) && retriedAuthUri === optimizedUri);
  const [download, setDownload] = useState<{ uri: string; token: string; blob: string }>();

  useEffect(() => {
    // If it's a public listing image, the browser can fetch directly without auth headers
    if (!useAuth || usingFallback) return;
    if (Platform.OS !== "web" || !protectedUri || !uri || !accessToken) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    api.get(uri, { responseType: "blob", signal: controller.signal }).then(response => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(response.data);
      setDownload({ uri, token: accessToken, blob: objectUrl });
    }).catch(() => {
      if (!controller.signal.aborted && fallbackUri) {
        setFailedUri(uri);
      }
    });

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [uri, protectedUri, accessToken, useAuth, usingFallback, fallbackUri]);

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
    if (optimizedUri && fallbackUri && !usingFallback && optimizedUri !== fallbackUri) {
      setFailedUri(optimizedUri);
    }
    onError?.(event);
  };

  // If public, unauthenticated, or fallen back to local asset, render natively with HTTP/disk caching
  if (!useAuth || usingFallback || !protectedUri || !accessToken) {
    const resolvedSource = uri
      ? { ...(typeof source === "object" && !Array.isArray(source) ? source : {}), uri }
      : fallbackUri
        ? { uri: fallbackUri }
        : rawSource;
    return (
      <Image
        key={usingFallback ? `fallback:${uri || "none"}:${fallbackUri || "none"}` : `pub:${uri || "none"}`}
        {...restProps}
        style={resolvedStyle}
        onLoad={handleLoad}
        onError={usingFallback ? undefined : handleError}
        source={resolvedSource}
      />
    );
  }

  if (Platform.OS === "web") {
    const activeBlob = download?.uri === uri && download?.token === accessToken ? download?.blob : undefined;
    const webSource = activeBlob ? { uri: activeBlob } : (fallbackUri ? { uri: fallbackUri } : undefined);
    return <Image key={`web:${uri || "none"}:${activeBlob ? "blob" : "fb"}`} {...restProps} style={resolvedStyle} onLoad={activeBlob ? handleLoad : onLoad} onError={handleError} source={webSource} />;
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
