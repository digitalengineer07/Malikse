import { MaterialIcons } from "@expo/vector-icons";
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { resolveGoogleAddressPoint, searchAllGoogleAddresses } from "../src/services/addressSearch";
import api from "../src/services/authService";
import { currentMapLocation } from "../src/services/currentMapLocation";
import { fetchLocationSuggestions, type LocationSuggestion } from "../src/services/regionService";
import { useLanguageStore } from "../src/store/languageStore";
import { type MapFocus, type MapPoint, type SearchCircle, validParcelPoint } from "../src/utils/nativeMapHtml";
import TextInput from "./FormInput";
import GoogleParcelMap, { type GoogleParcelMapStyle } from "./GoogleParcelMap.native";
import NativeLeafletMap, { type ParcelControls } from "./NativeLeafletMap";

export type LatLngPoint = MapPoint;

type SearchOption = {
  key: string;
  source: "google" | "osm" | "region";
  placeId?: string;
  label: string;
  mainText: string;
  secondaryText?: string;
  lat?: number;
  lng?: number;
  zoom?: number;
};

type BackendAutocompleteRow = {
  placeId: string;
  label: string;
  mainText?: string;
  secondaryText?: string;
};

function computeCentroid(pts: LatLngPoint[]): LatLngPoint | undefined {
  if (!pts.length) return undefined;
  let latSum = 0;
  let lngSum = 0;
  for (const pt of pts) {
    latSum += pt.lat;
    lngSum += pt.lng;
  }
  return { lat: latSum / pts.length, lng: lngSum / pts.length };
}

function computeParcelArea(pts: LatLngPoint[]) {
  if (pts.length < 3) return null;
  const R = 6378137;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p1 = pts[i];
    const p2 = pts[(i + 1) % pts.length];
    const lat1 = (p1.lat * Math.PI) / 180;
    const lat2 = (p2.lat * Math.PI) / 180;
    const lon1 = (p1.lng * Math.PI) / 180;
    const lon2 = (p2.lng * Math.PI) / 180;
    area += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  const sqMeters = Math.round((Math.abs(area) * R * R) / 2);
  const sqFt = Math.round(sqMeters * 10.7639);
  const kattha = (sqFt / 1361.25).toFixed(2);
  return { sqFt, formattedSqFt: sqFt.toLocaleString("en-IN"), kattha };
}

function mergeSearchOptions(rows: SearchOption[]): SearchOption[] {
  const seen = new Set<string>();
  const out: SearchOption[] = [];
  for (const row of rows) {
    const key = row.placeId
      ? `pid:${row.placeId}`
      : `txt:${row.mainText.toLowerCase()}|${(row.secondaryText || "").toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
    if (out.length >= 10) break;
  }
  return out;
}

export default function MapParcelPicker({
  initialPoints,
  onParcelChange,
  locationFocus,
  showLocate = true,
  onLocationSet,
  selectedLocation,
  initialSearch = "",
}: {
  initialPoints?: LatLngPoint[];
  onParcelChange: (points: LatLngPoint[]) => void;
  areaSqFt?: number | string;
  locationFocus?: MapFocus;
  showLocate?: boolean;
  selectedLocation?: MapPoint;
  onLocationSet?: (point: MapPoint) => void;
  initialSearch?: string;
}) {
  const { language } = useLanguageStore();
  const { height } = useWindowDimensions();
  const tx = useCallback((en: string, hi: string) => (language === "hi" ? hi : en), [language]);

  const initialFocus: MapFocus | undefined = validParcelPoint(selectedLocation)
    ? { lat: selectedLocation.lat, lng: selectedLocation.lng, zoom: 16.5 }
    : initialPoints?.length && validParcelPoint(initialPoints[0])
      ? { lat: initialPoints[0].lat, lng: initialPoints[0].lng, zoom: 16.5 }
      : validParcelPoint(locationFocus)
        ? locationFocus
        : undefined;

  const [points, setPoints] = useState<LatLngPoint[]>(initialPoints?.length ? initialPoints : []);
  const [focus, setFocus] = useState<MapFocus | undefined>(initialFocus);
  const [prevLocationFocus, setPrevLocationFocus] = useState<MapFocus | undefined>(locationFocus);
  if (locationFocus !== prevLocationFocus) {
    setPrevLocationFocus(locationFocus);
    if (locationFocus) setFocus(locationFocus);
  }
  const [mapStyle, setMapStyle] = useState<GoogleParcelMapStyle>("satellite");
  const [searchCircle, setSearchCircle] = useState<SearchCircle | undefined>(undefined);
  const [mode, setMode] = useState<"pin" | "boundary" | null>(null);
  const [query, setQuery] = useState(initialSearch);
  const [results, setResults] = useState<SearchOption[]>([]);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [zoomRequest, setZoomRequest] = useState<{ delta: number }>();

  const mountedRef = useRef(true);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const searchCacheRef = useRef<Map<string, { at: number; items: SearchOption[] }>>(new Map());
  const autoPinnedFromBoundaryRef = useRef(false);
  const placesSessionTokenRef = useRef<string>("");
  const getPlacesSessionToken = useCallback(() => {
    if (!placesSessionTokenRef.current) {
      placesSessionTokenRef.current = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    return placesSessionTokenRef.current;
  }, []);

  const googleConfigured =
    Platform.OS === "android" &&
    (isRunningInExpoGo() || Constants.expoConfig?.extra?.androidGoogleMapsConfigured === true);
  const useGoogleMap = Platform.OS === "ios" || googleConfigured;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    onParcelChange(points);
  }, [points, onParcelChange]);

  const parcelArea = useMemo(() => computeParcelArea(points), [points]);

  const mapHeight = Math.max(330, Math.min(430, Math.round(height * 0.48)));

  const handlePointsChange = useCallback(
    (nextPoints: LatLngPoint[]) => {
      setPoints(nextPoints);
      if (nextPoints.length >= 3 && (!validParcelPoint(selectedLocation) || autoPinnedFromBoundaryRef.current)) {
        const centroid = computeCentroid(nextPoints);
        if (centroid && validParcelPoint(centroid)) {
          autoPinnedFromBoundaryRef.current = true;
          onLocationSet?.(centroid);
        }
      }
    },
    [onLocationSet, selectedLocation]
  );

  const handleManualPin = useCallback(
    (pt: LatLngPoint) => {
      autoPinnedFromBoundaryRef.current = false;
      onLocationSet?.(pt);
    },
    [onLocationSet]
  );

  const runAddressSearch = useCallback(async (rawText: string) => {
    const clean = rawText.trim();
    abortRef.current?.abort();
    if (clean.length < 2) {
      setResults([]);
      setResultsOpen(false);
      setBusy(false);
      return;
    }

    const cacheKey = clean.toLowerCase();
    const cached = searchCacheRef.current.get(cacheKey);
    if (cached && Date.now() - cached.at < 300000) {
      setResults(cached.items);
      setResultsOpen(true);
      setBusy(false);
      return cached.items;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);

    try {
      const [backendGoogle, clientGoogle, malikseRegions] = await Promise.all([
        api
          .post<BackendAutocompleteRow[]>(
            "/parcel-places/autocomplete",
            { input: clean, sessionToken: getPlacesSessionToken() },
            { signal: controller.signal, timeout: 2400 }
          )
          .then(({ data }) => (Array.isArray(data) ? data : []))
          .catch(() => [] as BackendAutocompleteRow[]),
        searchAllGoogleAddresses(clean, controller.signal, false).catch(() => []),
        fetchLocationSuggestions(clean, undefined, controller.signal, false).catch(() => [] as LocationSuggestion[]),
      ]);

      if (!mountedRef.current || controller.signal.aborted) return;

      const mapFastResults = (extraOsm: typeof clientGoogle = []) => {
        const mappedServer: SearchOption[] = backendGoogle
          .filter(item => Boolean(item?.label))
          .map((item, idx) => ({
            key: `srv:${item.placeId || idx}`,
            source: "google" as const,
            placeId: item.placeId,
            label: item.label,
            mainText: item.mainText || item.label.split(",")[0] || item.label,
            secondaryText:
              item.secondaryText ||
              item.label.slice((item.mainText || item.label.split(",")[0] || "").length).replace(/^,\s*/, ""),
            zoom: 15.6,
          }));

        const mappedClient: SearchOption[] = [...clientGoogle, ...extraOsm].map(item => ({
          key: item.id,
          source: item.source === "google" ? "google" : "osm",
          placeId: item.placeId,
          label: item.fullLabel,
          mainText: item.mainText,
          secondaryText: item.secondaryText,
          lat: validParcelPoint(item) ? item.lat : undefined,
          lng: validParcelPoint(item) ? item.lng : undefined,
          zoom: item.kind === "district" ? 12.8 : item.kind === "pincode" ? 14.2 : 15.6,
        }));

        const mappedRegions: SearchOption[] = malikseRegions
          .filter(item => validParcelPoint(item))
          .map((item, idx) => ({
            key: `reg:${item.kind}:${idx}:${item.lat}:${item.lng}`,
            source: "region" as const,
            label: item.label,
            mainText: item.label.split(",")[0] || item.label,
            secondaryText: item.label.split(",").slice(1).join(", ").trim() || item.state,
            lat: item.lat,
            lng: item.lng,
            zoom: item.kind === "district" ? 12.8 : item.kind === "pincode" ? 14.2 : 15.6,
          }));

        return mergeSearchOptions([...mappedServer, ...mappedClient, ...mappedRegions]);
      };

      let merged = mapFastResults();
      if (merged.length > 0) {
        setResults(merged);
        setResultsOpen(true);
        setBusy(false);
        searchCacheRef.current.set(cacheKey, { at: Date.now(), items: merged });
        return merged;
      }

      // Only fall back to OSM Photon/Nominatim when Google & MalikSe regions had zero hits.
      const osmRows = await searchAllGoogleAddresses(clean, controller.signal, true).catch(() => []);
      if (!mountedRef.current || controller.signal.aborted) return;
      merged = mapFastResults(osmRows);
      setResults(merged);
      setResultsOpen(true);
      if (merged.length > 0) {
        searchCacheRef.current.set(cacheKey, { at: Date.now(), items: merged });
      }
      return merged;
    } finally {
      if (mountedRef.current && !controller.signal.aborted) {
        setBusy(false);
      }
    }
  }, [getPlacesSessionToken]);

  const handleQueryChange = (text: string) => {
    setQuery(text);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (text.trim().length < 2) {
      abortRef.current?.abort();
      setResults([]);
      setResultsOpen(false);
      setBusy(false);
      return;
    }
    debounceRef.current = setTimeout(() => {
      void runAddressSearch(text);
    }, 110);
  };

  const applySearchAreaCircle = (point: MapPoint, label: string, hintZoom?: number) => {
    const z = hintZoom ?? 15.6;
    const radiusMeters = z <= 13.2 ? 1800 : z <= 14.5 ? 800 : 350;
    const displayZoom = z <= 13.2 ? 12.8 : z <= 14.5 ? 14.2 : 15.6;
    setSearchCircle({ lat: point.lat, lng: point.lng, radiusMeters, label });
    setFocus({ lat: point.lat, lng: point.lng, zoom: displayZoom, label });
    if (!validParcelPoint(selectedLocation)) {
      setMode("pin");
    }
  };

  const selectSearchOption = async (option: SearchOption) => {
    setResultsOpen(false);
    setQuery(option.label);

    if (option.lat != null && option.lng != null && validParcelPoint({ lat: option.lat, lng: option.lng })) {
      applySearchAreaCircle({ lat: option.lat, lng: option.lng }, option.mainText, option.zoom);
      return;
    }

    setBusy(true);
    try {
      let resolved: MapPoint | null = null;
      if (option.placeId) {
        try {
          const token = getPlacesSessionToken();
          placesSessionTokenRef.current = "";
          const { data } = await api.post<MapPoint>("/parcel-places/resolve", {
            placeId: option.placeId,
            sessionToken: token,
          });
          if (validParcelPoint(data)) resolved = { lat: data.lat, lng: data.lng };
        } catch {
          // Fall back to direct REST/Geocoding resolver below.
        }
      }
      if (!resolved) {
        const direct = await resolveGoogleAddressPoint(option.placeId, option.label);
        if (direct && validParcelPoint(direct)) {
          resolved = { lat: direct.lat, lng: direct.lng };
        }
      }

      if (resolved) {
        applySearchAreaCircle(resolved, option.mainText, option.zoom);
      } else {
        Alert.alert(
          tx("Location unavailable", "लोकेशन उपलब्ध नहीं है"),
          tx("Could not get coordinates for this place. Try another address or tap the map.", "इस स्थान के कोऑर्डिनेट नहीं मिल सके। दूसरा पता चुनें या नक्शे पर टैप करें।")
        );
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const handleSubmitSearch = async () => {
    const clean = query.trim();
    if (clean.length < 2) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const merged = await runAddressSearch(clean);
    if (merged && merged.length === 0) {
      const direct = await resolveGoogleAddressPoint(undefined, clean);
      if (direct && validParcelPoint(direct)) {
        setResultsOpen(false);
        applySearchAreaCircle({ lat: direct.lat, lng: direct.lng }, clean, 15.6);
      }
    }
  };

  const handleLocateMe = async () => {
    setLocating(true);
    try {
      const point = await currentMapLocation();
      setFocus({ ...point, zoom: 18 });
      autoPinnedFromBoundaryRef.current = false;
      onLocationSet?.(point);
    } catch (error) {
      Alert.alert(
        tx("Location unavailable", "लोकेशन उपलब्ध नहीं है"),
        error instanceof Error
          ? error.message
          : tx("Enable GPS location to center the map on your plot.", "प्लॉट पर जाने के लिए GPS लोकेशन चालू करें।")
      );
    } finally {
      if (mountedRef.current) setLocating(false);
    }
  };

  const handleCenterOnPin = () => {
    const target = validParcelPoint(selectedLocation) ? selectedLocation : computeCentroid(points);
    if (!target || !validParcelPoint(target)) return;
    setFocus({ ...target, zoom: points.length >= 3 ? 17 : 16.5 });
  };

  const leafletOptions = useMemo(
    () => ({
      points,
      pins: validParcelPoint(selectedLocation)
        ? [{ lat: selectedLocation.lat, lng: selectedLocation.lng, id: "pin", label: "P", title: "" }]
        : undefined,
      satellite: mapStyle === "satellite",
      editable: true,
    }),
    [mapStyle, points, selectedLocation]
  );

  const leafletControls = useMemo<ParcelControls>(
    () => ({
      mode,
      satellite: mapStyle === "satellite",
      searchCircle,
      zoomRequest,
      onPin: handleManualPin,
    }),
    [handleManualPin, mapStyle, mode, searchCircle, zoomRequest]
  );

  const undoPoint = () => handlePointsChange(points.slice(0, -1));
  const clearPoints = () => handlePointsChange([]);

  return (
    <View style={styles.container}>
      {/* Google Maps-style Address Search */}
      <View style={styles.searchBar}>
        <MaterialIcons name="search" size={20} color="#536174" style={styles.searchIcon} />
        <TextInput
          accessibilityLabel={tx("Search Google Maps address, area or pincode", "गूगल मैप्स पर पता, इलाका या पिनकोड खोजें")}
          placeholder={tx("Search any address, colony, landmark or pincode", "कोई भी पता, कॉलोनी, लैंडमार्क या पिनकोड खोजें")}
          placeholderTextColor="#7A8699"
          returnKeyType="search"
          style={styles.input}
          value={query}
          onChangeText={handleQueryChange}
          onSubmitEditing={() => void handleSubmitSearch()}
          onFocus={() => {
            if (results.length > 0) setResultsOpen(true);
          }}
        />
        {query.length > 0 && !busy && (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx("Clear address search", "सर्च साफ करें")}
            style={styles.clearButton}
            onPress={() => {
              abortRef.current?.abort();
              setQuery("");
              setResults([]);
              setResultsOpen(false);
            }}
          >
            <MaterialIcons name="close" size={18} color="#536174" />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={tx("Search location", "लोकेशन खोजें")}
          disabled={busy || query.trim().length < 2}
          style={[styles.searchButton, (busy || query.trim().length < 2) && styles.disabled]}
          onPress={() => void handleSubmitSearch()}
        >
          {busy ? <ActivityIndicator size="small" color="#FCC61C" /> : <MaterialIcons name="travel-explore" size={20} color="#FCC61C" />}
        </TouchableOpacity>
      </View>

      {/* Autocomplete Suggestions Dropdown */}
      {resultsOpen && (
        <View style={styles.results}>
          <View style={styles.resultsHeader}>
            <MaterialIcons name="public" size={14} color="#536174" />
            <Text style={styles.resultsHeading}>
              {results.length > 0
                ? tx("Google Maps & regional places", "गूगल मैप्स और क्षेत्रीय स्थान")
                : tx("No matching address found", "कोई मिलता पता नहीं मिला")}
            </Text>
            <TouchableOpacity onPress={() => setResultsOpen(false)} style={styles.closeResults}>
              <Text style={styles.closeResultsText}>{tx("Close", "बंद करें")}</Text>
            </TouchableOpacity>
          </View>
          {results.length > 0 && (
            <ScrollView style={styles.resultsScroll} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
              {results.map(item => (
                <TouchableOpacity
                  key={item.key}
                  accessibilityRole="button"
                  style={styles.resultRow}
                  onPress={() => void selectSearchOption(item)}
                >
                  <View style={styles.resultPinBadge}>
                    <MaterialIcons
                      name={item.source === "region" ? "location-city" : "place"}
                      size={17}
                      color={item.source === "region" ? "#0B8A3E" : "#14263E"}
                    />
                  </View>
                  <View style={styles.resultTextCol}>
                    <Text style={styles.resultMainText} numberOfLines={1}>
                      {item.mainText}
                    </Text>
                    {Boolean(item.secondaryText) && (
                      <Text style={styles.resultSecondaryText} numberOfLines={1}>
                        {item.secondaryText}
                      </Text>
                    )}
                  </View>
                  <MaterialIcons name="north-west" size={16} color="#8D99AE" />
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {/* Interactive Map Canvas (always pannable & pinch-zoomable) */}
      <View style={[styles.mapFrame, { height: mapHeight }]}>
        {useGoogleMap ? (
          <GoogleParcelMap
            points={points}
            location={selectedLocation}
            focus={focus}
            searchCircle={searchCircle}
            active={mode !== null}
            mode={mode}
            mapStyle={mapStyle}
            zoomRequest={zoomRequest}
            onPoints={handlePointsChange}
            onPin={handleManualPin}
          />
        ) : (
          <NativeLeafletMap
            options={leafletOptions}
            focus={focus}
            onPoints={handlePointsChange}
            parcelControls={leafletControls}
          />
        )}

        {/* Top-Left: Map / Satellite Segmented Switch */}
        <View style={styles.styleSwitch} accessibilityRole="tablist">
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: mapStyle === "normal" }}
            style={[styles.styleTab, mapStyle === "normal" && styles.styleTabActive]}
            onPress={() => setMapStyle("normal")}
          >
            <MaterialIcons name="map" size={14} color={mapStyle === "normal" ? "#FCC61C" : "#14263E"} />
            <Text style={[styles.styleTabText, mapStyle === "normal" && styles.styleTabTextActive]}>
              {tx("Normal", "नॉर्मल")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: mapStyle === "satellite" }}
            style={[styles.styleTab, mapStyle === "satellite" && styles.styleTabActive]}
            onPress={() => setMapStyle("satellite")}
          >
            <MaterialIcons name="satellite" size={14} color={mapStyle === "satellite" ? "#FCC61C" : "#14263E"} />
            <Text style={[styles.styleTabText, mapStyle === "satellite" && styles.styleTabTextActive]}>
              {tx("Satellite", "सैटेलाइट")}
            </Text>
          </Pressable>
        </View>

        {/* Top-Right: Zoom + GPS + Center on Pin Controls */}
        <View style={styles.rightControls}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx("Zoom in", "ज़ूम इन")}
            style={styles.mapControlBtn}
            onPress={() => setZoomRequest({ delta: 1 })}
          >
            <MaterialIcons name="add" size={20} color="#14263E" />
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={tx("Zoom out", "ज़ूम आउट")}
            style={styles.mapControlBtn}
            onPress={() => setZoomRequest({ delta: -1 })}
          >
            <MaterialIcons name="remove" size={20} color="#14263E" />
          </TouchableOpacity>
          {showLocate && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Use current GPS location", "मेरी वर्तमान लोकेशन")}
              disabled={locating}
              style={[styles.mapControlBtn, locating && styles.disabled]}
              onPress={() => void handleLocateMe()}
            >
              {locating ? (
                <ActivityIndicator size="small" color="#14263E" />
              ) : (
                <MaterialIcons name="my-location" size={19} color="#14263E" />
              )}
            </TouchableOpacity>
          )}
          {(validParcelPoint(selectedLocation) || points.length > 0) && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={tx("Center map on property", "नक्शा प्रॉपर्टी पर केंद्रित करें")}
              style={styles.mapControlBtn}
              onPress={handleCenterOnPin}
            >
              <MaterialIcons name="center-focus-strong" size={19} color="#0B8A3E" />
            </TouchableOpacity>
          )}
        </View>

        {/* Bottom Boundary Edit Actions while in boundary mode */}
        {mode === "boundary" && (
          <View style={styles.boundaryOverlayBar}>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={points.length === 0}
              style={[styles.overlayActionBtn, points.length === 0 && styles.disabled]}
              onPress={undoPoint}
            >
              <MaterialIcons name="undo" size={16} color="#14263E" />
              <Text style={styles.overlayActionText}>{tx("Undo", "पीछे")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={points.length === 0}
              style={[styles.overlayActionBtn, points.length === 0 && styles.disabled]}
              onPress={clearPoints}
            >
              <MaterialIcons name="delete-outline" size={16} color="#B42318" />
              <Text style={[styles.overlayActionText, { color: "#B42318" }]}>{tx("Clear", "साफ़")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              style={[styles.overlayActionBtn, styles.overlayDoneBtn]}
              onPress={() => setMode(null)}
            >
              <MaterialIcons name="check" size={16} color="#14263E" />
              <Text style={styles.overlayActionText}>{tx("Done", "हो गया")}</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Live Telemetry & Approximate Search Area Status Pill */}
        {(parcelArea || validParcelPoint(selectedLocation) || searchCircle) && mode !== "boundary" && (
          <View style={styles.telemetryPill}>
            <MaterialIcons
              name={parcelArea ? "polyline" : validParcelPoint(selectedLocation) ? "place" : "radar"}
              size={14}
              color={parcelArea ? "#0B8A3E" : searchCircle && !validParcelPoint(selectedLocation) ? "#9A6B00" : "#14263E"}
            />
            <Text style={styles.telemetryText} numberOfLines={1}>
              {parcelArea
                ? `${points.length} ${tx("corners", "कोने")} · ${parcelArea.formattedSqFt} sq.ft (${parcelArea.kattha} ${tx("Kattha", "कट्ठा")})`
                : validParcelPoint(selectedLocation)
                  ? tx("Pin marked · drag pin anytime to adjust", "पिन लग गया · बदलने के लिए पिन खींचें")
                  : tx(
                      `Area: ${searchCircle?.label || "selected"} · Tap your exact plot inside circle`,
                      `इलाका: ${searchCircle?.label || "चुना हुआ"} · घेरे के अंदर प्लॉट पर टैप करें`
                    )}
            </Text>
            {searchCircle && !validParcelPoint(selectedLocation) && (
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  handleManualPin({ lat: searchCircle.lat, lng: searchCircle.lng });
                }}
                style={styles.pinCenterChip}
              >
                <Text style={styles.pinCenterText}>{tx("Pin center", "केंद्र पिन")}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </View>

      {/* Interactive Plot Selection Tools */}
      <View style={styles.modeRow}>
        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.modeBtn, mode === "pin" && styles.modeBtnActive]}
          onPress={() => setMode(current => (current === "pin" ? null : "pin"))}
        >
          <MaterialIcons
            name={mode === "pin" ? "check-circle" : "add-location-alt"}
            size={18}
            color={mode === "pin" ? "#14263E" : validParcelPoint(selectedLocation) ? "#0B8A3E" : "#14263E"}
          />
          <Text style={styles.modeBtnText}>
            {mode === "pin"
              ? tx("Pin Mode Active", "पिन मोड चालू")
              : validParcelPoint(selectedLocation)
                ? tx("Move Property Pin", "प्रॉपर्टी पिन बदलें")
                : tx("Set Property Pin", "प्रॉपर्टी पिन लगाएं")}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          accessibilityRole="button"
          style={[styles.modeBtn, mode === "boundary" && styles.modeBtnActive]}
          onPress={() => setMode(current => (current === "boundary" ? null : "boundary"))}
        >
          <MaterialIcons
            name="crop-square"
            size={18}
            color={mode === "boundary" ? "#14263E" : points.length >= 3 ? "#0B8A3E" : "#14263E"}
          />
          <Text style={styles.modeBtnText}>
            {mode === "boundary"
              ? tx("Tap Plot Corners", "प्लॉट के कोने टैप करें")
              : points.length > 0
                ? tx(`Boundary (${points.length})`, `सीमा (${points.length})`)
                : tx("Draw Boundary", "सीमा बनाएं")}
          </Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.hint}>
        {mode === "pin"
          ? tx(
              "Pan or zoom freely, then tap the exact property spot (or drag the red pin).",
              "नक्शे को ज़ूम या स्क्रॉल करें, फिर प्रॉपर्टी पर टैप करें या लाल पिन को खींचकर सही जगह रखें।"
            )
          : mode === "boundary"
            ? tx(
                "Tap corners around your plot in sequence. Pinch to zoom in closely; tap Done when finished.",
                "अपने प्लॉट के चारों कोनों पर क्रम से टैप करें। ज़ूम करके सटीक निशान लगाएं और अंत में 'हो गया' दबाएं।"
              )
            : tx(
                "Switch between Normal & Satellite views, drag the map freely, or tap Set Property Pin / Draw Boundary.",
                "नॉर्मल और सैटेलाइट व्यू बदलें, नक्शा स्क्रॉल करें, या प्रॉपर्टी पिन / सीमा बटन चुनें।"
              )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 10 },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#D8DBDF",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 4,
  },
  searchIcon: { marginLeft: 6 },
  input: {
    flex: 1,
    minHeight: 42,
    minWidth: 0,
    paddingHorizontal: 6,
    fontFamily: "Manrope",
    fontSize: 14,
    color: "#14263E",
  },
  clearButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  searchButton: {
    height: 42,
    width: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#14263E",
  },
  disabled: { opacity: 0.5 },
  results: {
    borderWidth: 1,
    borderColor: "#D8DBDF",
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    elevation: 4,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: "#F7F4EC",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#D8DBDF",
  },
  resultsHeading: {
    flex: 1,
    fontFamily: "ManropeBold",
    color: "#536174",
    fontSize: 11.5,
  },
  closeResults: { paddingHorizontal: 6, paddingVertical: 2 },
  closeResultsText: { fontFamily: "ManropeBold", color: "#14263E", fontSize: 11.5 },
  resultsScroll: { maxHeight: 220 },
  resultRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#EAECEF",
  },
  resultPinBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#F7F4EC",
    alignItems: "center",
    justifyContent: "center",
  },
  resultTextCol: { flex: 1, minWidth: 0 },
  resultMainText: { fontFamily: "ManropeBold", fontSize: 13.5, color: "#14263E" },
  resultSecondaryText: { fontFamily: "Manrope", fontSize: 11.5, color: "#536174", marginTop: 1 },
  mapFrame: {
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "#EAECEF",
    borderWidth: 1,
    borderColor: "#D8DBDF",
  },
  styleSwitch: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 22,
    padding: 3,
    gap: 2,
    elevation: 4,
  },
  styleTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 34,
    borderRadius: 18,
  },
  styleTabActive: { backgroundColor: "#14263E" },
  styleTabText: { fontFamily: "ManropeBold", fontSize: 12, color: "#14263E" },
  styleTabTextActive: { color: "#FFFFFF" },
  rightControls: {
    position: "absolute",
    top: 10,
    right: 10,
    gap: 6,
  },
  mapControlBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    alignItems: "center",
    justifyContent: "center",
    elevation: 4,
  },
  boundaryOverlayBar: {
    position: "absolute",
    bottom: 12,
    left: 10,
    right: 10,
    flexDirection: "row",
    justifyContent: "center",
    gap: 8,
  },
  overlayActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    elevation: 4,
  },
  overlayDoneBtn: { backgroundColor: "#FCC61C" },
  overlayActionText: { fontFamily: "ManropeBold", fontSize: 12.5, color: "#14263E" },
  telemetryPill: {
    position: "absolute",
    bottom: 28,
    left: 10,
    maxWidth: "85%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255, 255, 255, 0.94)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 14,
    elevation: 3,
  },
  telemetryText: { fontFamily: "ManropeBold", fontSize: 11.5, color: "#14263E", flexShrink: 1 },
  pinCenterChip: {
    backgroundColor: "#FCC61C",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  pinCenterText: { fontFamily: "ManropeBold", fontSize: 10.5, color: "#14263E" },
  modeRow: { flexDirection: "row", gap: 8 },
  modeBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "#D8DBDF",
    backgroundColor: "#FFFFFF",
  },
  modeBtnActive: {
    backgroundColor: "#FCC61C",
    borderColor: "#FCC61C",
  },
  modeBtnText: { fontFamily: "ManropeBold", fontSize: 13, color: "#14263E" },
  hint: { fontFamily: "Manrope", color: "#536174", fontSize: 12, lineHeight: 17 },
});
