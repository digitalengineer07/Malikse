import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { WebView } from "react-native-webview";
import { currentMapLocation } from "../src/services/currentMapLocation";
import { cachedMapAssets, preloadMapAssets } from "../src/services/mapAssets";
import { nativeMapHtml, validMapPoint, type MapFocus, type MapPoint, type NativeMapOptions, type SearchCircle } from "../src/utils/nativeMapHtml";
import { attachPlacesTransport, receivePlaceResult } from "../src/utils/nativePlacesBridge";

export type ParcelControls = {
  mode: "pin" | "boundary" | null;
  satellite?: boolean;
  searchCircle?: SearchCircle;
  zoomRequest?: { delta: number };
  onPin: (point: MapPoint) => void;
};
type MapProps = { options: NativeMapOptions; focus?: MapFocus; selectedId?: string | null; onSelect?: (id: string) => void; onPoints?: (points: MapPoint[]) => void; parcelControls?: ParcelControls; onGestureChange?: (active: boolean) => void };

export default function NativeLeafletMap({ options, focus, selectedId, onSelect, onPoints, parcelControls, onGestureChange }: MapProps) {
  const [assets, setAssets] = useState(cachedMapAssets);
  const [assetsReady, setAssetsReady] = useState(!!assets);
  useEffect(() => {
    let active = true;
    preloadMapAssets().then(value => { if (active) setAssets(value); }).catch(() => { }).finally(() => { if (active) setAssetsReady(true); });
    return () => { active = false; };
  }, []);
  // Region data and camera changes use the bridge, not a new browser document.
  const documentKey = JSON.stringify(options.regions
    ? { ...options, focus: undefined, pins: [], parcels: [], regions: { groups: [], level: "state" } }
    : options.twoFingerPan ? { ...options, focus: undefined, pins: [], parcels: [] } : options);
  const html = useMemo(() => nativeMapHtml(JSON.parse(documentKey), assets), [documentKey, assets]);
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setAssetsReady(false);
    preloadMapAssets().then(setAssets).catch(() => { }).finally(() => { setAssetsReady(true); setAttempt(value => value + 1); });
  }, []);
  if (!assetsReady) return <View style={styles.container}><View style={styles.overlay}><ActivityIndicator color="#1A365D" /><Text style={styles.text}>Preparing map…</Text></View></View>;
  if (!assets) return <View style={styles.container}><View style={styles.overlay}><Text style={styles.text}>Map files could not download. Check your connection and try again.</Text><TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={retry}><Text style={styles.retryText}>Retry map</Text></TouchableOpacity></View></View>;
  return <NativeMapContent key={html + attempt} html={html} options={options} focus={focus ?? options.focus} selectedId={selectedId} onSelect={onSelect} onPoints={onPoints} parcelControls={parcelControls} onGestureChange={onGestureChange} retry={retry} />;
}
function NativeMapContent({ html, options, focus, selectedId, onSelect, onPoints, parcelControls, onGestureChange, retry }: MapProps & { html: string; retry: () => void }) {
  const webview = useRef<WebView<unknown>>(null);
  const source = useMemo(() => ({ html, baseUrl: "https://malikse.local/" }), [html]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [boundaryError, setBoundaryError] = useState(false);
  const processGone = useRef(false);
  const recoverProcess = () => {
    processGone.current = true;
    if (AppState.currentState === "active") retry();
  };
  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active" && processGone.current) retry();
    });
    return () => subscription.remove();
  }, [retry]);
  const regionsJson = JSON.stringify(options.regions);
  const [previousRegions, setPreviousRegions] = useState(regionsJson);
  if (previousRegions !== regionsJson) { setPreviousRegions(regionsJson); setBoundaryError(false); }
  const focusRef = useRef(focus);
  useEffect(() => {
    focusRef.current = focus;
  }, [focus]);
  const wasFocused = useRef(Boolean(focus));
  const gestureRef = useRef(onGestureChange);
  useEffect(() => {
    gestureRef.current = onGestureChange;
  }, [onGestureChange]);

  const propertiesJson = JSON.stringify({ pins: options.pins?.filter(validMapPoint) ?? [], parcels: options.parcels ?? [] });
  useEffect(() => {
    if (status !== "ready" || (!options.regions && !options.twoFingerPan)) return;
    const shouldFit = Boolean(options.twoFingerPan && !focusRef.current);
    webview.current?.injectJavaScript(`(function(){const data=${propertiesJson.replace(/</g, "\\u003c")};window.updatePropertyData(data.pins,data.parcels,${shouldFit});})();true;`);
  }, [propertiesJson, status, options.regions, options.twoFingerPan]);
  useEffect(() => {
    if (status !== "ready" || selectedId === undefined) return;
    webview.current?.injectJavaScript(`window.selectPropertyPin(${JSON.stringify(selectedId).replace(/</g, "\\u003c")});true;`);
  }, [selectedId, status, propertiesJson]);
  useEffect(() => {
    if (status !== "ready" || !options.marketplace) return;
    return attachPlacesTransport(request => {
      webview.current?.injectJavaScript(`window.runPlaceRequest(${JSON.stringify(request).replace(/</g, "\\u003c")});true;`);
    });
  }, [status, options.marketplace]);
  useEffect(() => {
    if (status !== "ready" || !regionsJson) return;
    webview.current?.injectJavaScript(`window.updateRegions && window.updateRegions(${regionsJson.replace(/</g, "\\u003c")}); true;`);
  }, [regionsJson, status]);
  useEffect(() => {
    if (status !== "ready") return;
    if (focus && validMapPoint(focus) && Number.isFinite(focus.zoom)) {
      wasFocused.current = true;
      const labelJson = JSON.stringify(focus.label || "").replace(/</g, "\\u003c");
      webview.current?.injectJavaScript(`window.focusMap && window.focusMap(${focus.lat},${focus.lng},${Math.max(1, Math.min(19, focus.zoom))},${labelJson}); true;`);
    } else {
      const refit = wasFocused.current && options.twoFingerPan;
      wasFocused.current = false;
      webview.current?.injectJavaScript(`window.clearFocusPin && window.clearFocusPin();${refit ? "window.fitPropertyBounds && window.fitPropertyBounds();" : ""} true;`);
    }
  }, [focus, status, options.twoFingerPan]);
  const mode = parcelControls?.mode;
  const satellite = parcelControls?.satellite;
  const searchCircle = parcelControls?.searchCircle;
  const zoomRequest = parcelControls?.zoomRequest;
  const lastZoom = useRef<typeof zoomRequest>(undefined);
  useEffect(() => {
    if (status !== "ready" || mode === undefined) return;
    webview.current?.injectJavaScript(`window.setParcelEditMode?.(${JSON.stringify(mode)});true;`);
  }, [mode, status]);
  useEffect(() => {
    if (status !== "ready" || satellite === undefined) return;
    webview.current?.injectJavaScript(`window.setParcelSatellite?.(${JSON.stringify(Boolean(satellite))});true;`);
  }, [satellite, status]);
  useEffect(() => {
    if (status !== "ready") return;
    if (searchCircle && validMapPoint(searchCircle)) {
      webview.current?.injectJavaScript(`window.setSearchCircle?.(${searchCircle.lat},${searchCircle.lng},${searchCircle.radiusMeters});true;`);
    } else {
      webview.current?.injectJavaScript(`window.setSearchCircle?.(0,0,0);true;`);
    }
  }, [searchCircle, status]);
  useEffect(() => {
    if (status !== "ready" || !zoomRequest || zoomRequest === lastZoom.current) return;
    lastZoom.current = zoomRequest;
    webview.current?.injectJavaScript(`window.zoomParcelMap?.(${zoomRequest.delta > 0 ? 1 : -1});true;`);
  }, [status, zoomRequest]);
  useEffect(() => {
    const timeout = setTimeout(() => setStatus(current => current === "loading" ? "error" : current), 20000);
    return () => clearTimeout(timeout);
  }, []);
  return <View style={styles.container}>
    <View style={styles.webview} pointerEvents={options.fixedPreview ? "none" : "auto"}>
      <WebView<unknown>
        ref={webview}
        source={source}
        originWhitelist={["*"]}
        javaScriptEnabled
        scrollEnabled={false}
        nestedScrollEnabled={!options.twoFingerPan && !options.fixedPreview}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        style={styles.webview}
        onShouldStartLoadWithRequest={request => {
          if (request.url === "about:blank" || request.url === "https://malikse.local/") return true;
          if (request.url.startsWith("https://www.openstreetmap.org/") || request.url.startsWith("https://indianopenmaps.com/") || request.url.startsWith("https://surveyofindia.gov.in/") || request.url === "https://maps.google.com/") Linking.openURL(request.url).catch(() => { });
          return false;
        }}
        onError={() => setStatus("error")} onHttpError={({ nativeEvent }) => {
          // Android also reports failed subresources here; one failed tile must not hide the map.
          if (nativeEvent.url === source.baseUrl) setStatus("error");
        }} onContentProcessDidTerminate={recoverProcess} onRenderProcessGone={recoverProcess}
        onMessage={({ nativeEvent }) => {
          try {
            const message = JSON.parse(nativeEvent.data);
            if (message.type === "ready") setStatus("ready");
            else if (message.type === "error") setStatus("error");
            else if (message.type === "gesture") gestureRef.current?.(Boolean(message.payload));
            else if (message.type === "boundaryError") setBoundaryError(true);
            else if (message.type === "parcelPin" && mode === "pin" && validMapPoint(message.payload)) parcelControls?.onPin(message.payload);
            else if (message.type === "placeResult" && options.marketplace && typeof message.payload?.id === "number") receivePlaceResult(message.payload.id, message.payload.result);
            else if (message.type === "locate" && options.marketplace) {
              currentMapLocation().then(point => {
                webview.current?.injectJavaScript(`window.focusMap(${point.lat},${point.lng},12);true;`);
              }).catch(() => {
                webview.current?.injectJavaScript("alert('Could not get your location. Check location permissions and try again.');true;");
              });
            }
            else if (message.type === "select" && typeof message.payload === "string" && (options.pins?.some(pin => pin.id === message.payload) || options.parcels?.some(parcel => parcel.id === message.payload) || options.regions?.groups.some(group => group.key === message.payload))) onSelect?.(message.payload);
            else if (message.type === "points" && options.editable && Array.isArray(message.payload) && message.payload.every(validMapPoint)) onPoints?.(message.payload);
          } catch { /* Ignore invalid bridge messages. */ }
        }} />
    </View>
    {boundaryError && <Text accessibilityRole="alert" style={styles.text}>Boundaries could not load. Search for an area above.</Text>}
    {status !== "ready" && <View style={styles.overlay}>
      {status === "loading" ? <><ActivityIndicator color="#1A365D" /><Text style={styles.text}>Loading map…</Text></> : <><Text style={styles.text}>Map could not load. Check your internet connection and try again.</Text><TouchableOpacity accessibilityRole="button" style={styles.retry} onPress={retry}><Text style={styles.retryText}>Retry map</Text></TouchableOpacity></>}
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, width: "100%", overflow: "hidden", backgroundColor: "#E9F3FA" },
  webview: { flex: 1, backgroundColor: "#E9F3FA" },
  overlay: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center", padding: 24, gap: 12, backgroundColor: "#E9F3FA" },
  text: { color: "#284B68", textAlign: "center", lineHeight: 22 },
  retry: { padding: 13, borderRadius: 22, backgroundColor: "#1A365D" }, retryText: { color: "white", fontWeight: "600" },
});
