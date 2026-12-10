import { removeLeafletMap } from "../src/utils/removeLeafletMap";
import { validParcelPoint, type MapFocus, type MapPoint, type SearchCircle } from "../src/utils/nativeMapHtml";
import TextInput from "./FormInput";
import { addParcelBaseLayer, parcelStyle } from "../src/utils/parcelMap";
import { resolveGoogleAddressPoint, searchAllGoogleAddresses } from "../src/services/addressSearch";
import api from "../src/services/authService";
import React, { useEffect, useState, useRef } from "react";
import {
  View,
  StyleSheet,
  Platform,
  ActivityIndicator,
  ScrollView,
  Text,
  TouchableOpacity,
  } from "react-native";
import { MaterialIcons, FontAwesome5 } from "@expo/vector-icons";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";

export interface LatLngPoint {
  lat: number;
  lng: number;
}

type WebSearchOption = {
  key: string;
  placeId?: string;
  mainText: string;
  secondaryText?: string;
  label: string;
  lat?: number;
  lng?: number;
  zoom?: number;
};

const webAddressCache = new Map<string, { at: number; items: WebSearchOption[] }>();
const readWebAddressCache = (key: string): WebSearchOption[] | null => {
  const entry = webAddressCache.get(key);
  return entry && Date.now() - entry.at < 300000 ? entry.items : null;
};
const writeWebAddressCache = (key: string, items: WebSearchOption[]) => {
  webAddressCache.set(key, { at: Date.now(), items });
};

interface MapParcelPickerProps {
  initialPoints?: LatLngPoint[];
  onParcelChange: (points: LatLngPoint[]) => void;
  areaSqFt?: number | string;
  locationFocus?: MapFocus;
  showLocate?: boolean;
  selectedLocation?: MapPoint;
  onLocationSet?: (point: MapPoint) => void;
  initialSearch?: string;
}

export default function MapParcelPicker({
  initialPoints,
  onParcelChange,
  areaSqFt = "2,400",
  locationFocus,
  selectedLocation,
  onLocationSet,
  initialSearch = "",
}: MapParcelPickerProps) {
  const { language } = useLanguageStore();
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const wideLayout = workspaceWidth >= 980;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const baseLayerRef = useRef<any>(null);
  const pinMarkerRef = useRef<any>(null);
  const searchCircleLayerRef = useRef<any>(null);
  const locationFocusRef = useRef(locationFocus);
  const selectedLocationRef = useRef(selectedLocation);
  const onLocationSetRef = useRef(onLocationSet);
  useEffect(() => {
    locationFocusRef.current = locationFocus;
    if (locationFocus) mapInstanceRef.current?.setView([locationFocus.lat, locationFocus.lng], locationFocus.zoom);
  }, [locationFocus]);
  useEffect(() => { selectedLocationRef.current = selectedLocation; }, [selectedLocation]);
  useEffect(() => { onLocationSetRef.current = onLocationSet; }, [onLocationSet]);

  const polygonLayerRef = useRef<any>(null);
  const markerLayersRef = useRef<any[]>([]);
  const midpointLayersRef = useRef<any[]>([]);
  const dimensionLayersRef = useRef<any[]>([]);
  const centerBadgeMarkerRef = useRef<any>(null);
  const mouseGuideLineRef = useRef<any>(null);

  // Map visual layer ("satellite" | "normal")
  const [mapStyle, setMapStyle] = useState<"satellite" | "normal">("satellite");
  const [searchCircle, setSearchCircle] = useState<SearchCircle | undefined>(undefined);
  const mapStyleRef = useRef(mapStyle);
  useEffect(() => { mapStyleRef.current = mapStyle; }, [mapStyle]);
  // Search input & Google Maps autocomplete state
  const [searchLocation, setSearchLocation] = useState(initialSearch);
  const [searchResults, setSearchResults] = useState<WebSearchOption[]>([]);
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const [searchingAddress, setSearchingAddress] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPinnedCentroidRef = useRef(false);
  const placesSessionTokenRef = useRef<string>("");
  const getPlacesSessionToken = () => {
    if (!placesSessionTokenRef.current) {
      placesSessionTokenRef.current = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    }
    return placesSessionTokenRef.current;
  };
  // Current polygon points - default empty until user clicks/plots
  const [points, setPoints] = useState<LatLngPoint[]>(
    initialPoints && initialPoints.length > 0 ? initialPoints : []
  );
  // Drawing closed state
  const [isDrawingClosed, setIsDrawingClosed] = useState<boolean>(
    Boolean(initialPoints && initialPoints.length >= 3)
  );
  // Undo & Redo History
  const [history, setHistory] = useState<LatLngPoint[][]>([]);
  const [redoHistory, setRedoHistory] = useState<LatLngPoint[][]>([]);
  // Live cursor guide distance in feet
  const [cursorDistanceFt, setCursorDistanceFt] = useState<number | null>(null);

  // Synced refs for event listeners
  const pointsRef = useRef<LatLngPoint[]>(points);
  const isClosedRef = useRef<boolean>(isDrawingClosed);
  useEffect(() => { pointsRef.current = points; isClosedRef.current = isDrawingClosed; }, [points, isDrawingClosed]);

  // Compute centroid of the polygon for badge placement
  const calculateCentroid = (pts: LatLngPoint[]) => {
    if (pts.length === 0) return { lat: 25.6152, lng: 85.0485 };
    let sumLat = 0;
    let sumLng = 0;
    pts.forEach((p) => {
      sumLat += p.lat;
      sumLng += p.lng;
    });
    return { lat: sumLat / pts.length, lng: sumLng / pts.length };
  };

  // Notify the parent after this component commits its own point update.
  useEffect(() => {
    onParcelChange(points);
    if (points.length >= 3 && (!validParcelPoint(selectedLocationRef.current) || autoPinnedCentroidRef.current)) {
      autoPinnedCentroidRef.current = true;
      onLocationSetRef.current?.(calculateCentroid(points));
    }
  }, [points, onParcelChange]);

  // Inject CSS animations for smooth vertex hover and first-point pulse ring
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const styleId = "malikse-smooth-plot-styles";
    if (!document.getElementById(styleId)) {
      const styleEl = document.createElement("style");
      styleEl.id = styleId;
      styleEl.innerHTML = `
        .parcel-vertex-handle {
          width: 14px;
          height: 14px;
          background-color: #FFFFFF;
          border: 2.5px solid #10B981;
          border-radius: 50%;
          box-shadow: 0 2px 6px rgba(0,0,0,0.3);
          cursor: grab;
          transition: transform 0.15s ease, box-shadow 0.15s ease;
        }
        .parcel-vertex-handle:hover {
          transform: scale(1.35);
          box-shadow: 0 0 10px rgba(16, 185, 129, 0.9);
        }
        .parcel-first-vertex-pulse {
          width: 16px;
          height: 16px;
          background-color: #FFFFFF;
          border: 3px solid #059669;
          border-radius: 50%;
          cursor: pointer;
          animation: parcel-pulse 1.3s infinite ease-in-out;
        }
        @keyframes parcel-pulse {
          0% { box-shadow: 0 0 0 0 rgba(5, 150, 105, 0.7); transform: scale(1); }
          70% { box-shadow: 0 0 0 10px rgba(5, 150, 105, 0); transform: scale(1.2); }
          100% { box-shadow: 0 0 0 0 rgba(5, 150, 105, 0); transform: scale(1); }
        }
        .parcel-midpoint-handle {
          width: 11px;
          height: 11px;
          background-color: rgba(255, 255, 255, 0.95);
          border: 2px solid #10B981;
          border-radius: 50%;
          cursor: pointer;
          box-shadow: 0 1px 4px rgba(0,0,0,0.25);
          transition: transform 0.15s ease, background-color 0.15s ease;
        }
        .parcel-midpoint-handle:hover {
          transform: scale(1.4);
          background-color: #10B981;
        }
        .leaflet-container {
          cursor: crosshair !important;
        }
      `;
      document.head.appendChild(styleEl);
    }
  }, []);

  // Distance between 2 coordinates in feet & meters
  const getEdgeDistance = (p1: LatLngPoint, p2: LatLngPoint) => {
    const R = 6371e3; // meters
    const φ1 = (p1.lat * Math.PI) / 180;
    const φ2 = (p2.lat * Math.PI) / 180;
    const Δφ = ((p2.lat - p1.lat) * Math.PI) / 180;
    const Δλ = ((p2.lng - p1.lng) * Math.PI) / 180;
    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const meters = R * c;
    const feet = Math.round(meters * 3.28084);
    return { feet, meters: Math.round(meters) };
  };

  // Compute rough geodesic polygon area in sq.ft, Kattha, and Decimal
  const getAreaDetails = (pts: LatLngPoint[]) => {
    if (pts.length < 3) return null;
    const R = 6378137;
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const p1 = pts[i];
      const p2 = pts[j];
      const lat1 = (p1.lat * Math.PI) / 180;
      const lat2 = (p2.lat * Math.PI) / 180;
      const lon1 = (p1.lng * Math.PI) / 180;
      const lon2 = (p2.lng * Math.PI) / 180;
      area += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
    }
    area = (Math.abs(area) * R * R) / 2;
    const sqMeters = Math.round(area);
    const sqFt = Math.round(sqMeters * 10.7639);
    const kattha = (sqFt / 1361.25).toFixed(2);
    const decimal = (sqFt / 435.6).toFixed(2);
    const formattedSqFt = sqFt.toLocaleString("en-IN");
    return {
      sqFt,
      kattha,
      decimal,
      formattedSqFt,
      badgeText: `${formattedSqFt} sq.ft (${kattha} ${language === "hi" ? "कट्ठा" : "Kattha"})`,
      fullText: `${formattedSqFt} sq.ft • ${kattha} ${language === "hi" ? "कट्ठा" : "Kattha"} • ${decimal} ${language === "hi" ? "डेसिमल" : "Decimal"}`,
    };
  };

  // Render Polygon, Draggable Vertex Handles, Midpoint Handles, Dimension Labels & Centroid Badge
  const renderParcel = (L: any, map: any, pts: LatLngPoint[]) => {
    // Clear old polygon layer
    if (polygonLayerRef.current) {
      map.removeLayer(polygonLayerRef.current);
      polygonLayerRef.current = null;
    }
    // Clear old corner markers
    markerLayersRef.current.forEach((m) => map.removeLayer(m));
    markerLayersRef.current = [];
    // Clear old midpoint markers
    midpointLayersRef.current.forEach((m) => map.removeLayer(m));
    midpointLayersRef.current = [];
    // Clear old dimension markers
    dimensionLayersRef.current.forEach((m) => map.removeLayer(m));
    dimensionLayersRef.current = [];
    // Clear old center badge
    if (centerBadgeMarkerRef.current) {
      map.removeLayer(centerBadgeMarkerRef.current);
      centerBadgeMarkerRef.current = null;
    }

    if (pts.length === 0) return;

    // 1. Draw connecting polyline or filled polygon
    if (pts.length === 2 || (pts.length >= 3 && !isDrawingClosed)) {
      const line = L.polyline(
        pts.map((p) => [p.lat, p.lng]),
        {
          color: "#10B981",
          weight: 2.5,
          dashArray: isDrawingClosed ? undefined : "6, 6",
        }
      ).addTo(map);
      polygonLayerRef.current = line;
    } else if (pts.length >= 3 && isDrawingClosed) {
      const latLngPairs = pts.map((p) => [p.lat, p.lng]);
      const poly = L.polygon(latLngPairs, parcelStyle).addTo(map);
      polygonLayerRef.current = poly;
    }

    // 2. Draw Draggable Corner Vertex Handles
    const normalVertexIcon = L.divIcon({
      className: "parcel-vertex-icon",
      html: `<div class="parcel-vertex-handle"></div>`,
      iconSize: [14, 14],
      iconAnchor: [7, 7],
    });

    const firstVertexPulseIcon = L.divIcon({
      className: "parcel-first-vertex-icon",
      html: `<div class="parcel-first-vertex-pulse" title="${
        language === "hi" ? "सीमा पूरी करने के लिए क्लिक करें" : "Click to complete boundary"
      }"></div>`,
      iconSize: [16, 16],
      iconAnchor: [8, 8],
    });

    pts.forEach((p, idx) => {
      // First vertex pulses when >= 3 points are placed and shape isn't closed yet
      const isFirstSnapTarget = idx === 0 && pts.length >= 3 && !isDrawingClosed;
      const marker = L.marker([p.lat, p.lng], {
        icon: isFirstSnapTarget ? firstVertexPulseIcon : normalVertexIcon,
        draggable: true,
      }).addTo(map);

      // Real-time 60fps drag update without full layer rebuild
      marker.on("drag", (ev: any) => {
        const newLat = ev.latlng.lat;
        const newLng = ev.latlng.lng;
        const updatedPts = [...pointsRef.current];
        updatedPts[idx] = { lat: newLat, lng: newLng };
        pointsRef.current = updatedPts;

        // Directly update polygon geometry
        if (polygonLayerRef.current) {
          polygonLayerRef.current.setLatLngs(
            updatedPts.map((pt) => [pt.lat, pt.lng])
          );
        }

        // Directly update center badge
        if (centerBadgeMarkerRef.current && updatedPts.length >= 3) {
          const newCentroid = calculateCentroid(updatedPts);
          centerBadgeMarkerRef.current.setLatLng([newCentroid.lat, newCentroid.lng]);
          const areaInfo = getAreaDetails(updatedPts);
          if (areaInfo) {
            const badgeEl = document.querySelector(".parcel-center-badge-inner");
            if (badgeEl) badgeEl.textContent = areaInfo.badgeText;
          }
        }
      });

      marker.on("dragstart", () => {
        setHistory((h) => [...h, pts]);
        setRedoHistory([]);
      });

      marker.on("dragend", () => {
        setPoints([...pointsRef.current]);
      });

      // Click on first vertex when >= 3 points snaps and completes the shape
      marker.on("click", (ev: any) => {
        ev.originalEvent?.stopPropagation();
        if (idx === 0 && pts.length >= 3 && !isDrawingClosed) {
          setIsDrawingClosed(true);
          isClosedRef.current = true;
          if (mouseGuideLineRef.current) {
            map.removeLayer(mouseGuideLineRef.current);
            mouseGuideLineRef.current = null;
          }
          setCursorDistanceFt(null);
          return;
        }

        // If shape is closed and > 3 points, clicking a vertex removes it
        if (pts.length > 3 && isDrawingClosed) {
          setHistory((h) => [...h, pts]);
          setRedoHistory([]);
          const updated = pts.filter((_, i) => i !== idx);
          setPoints(updated);
        }
      });

      markerLayersRef.current.push(marker);
    });

    // 3. Draw Edge Dimension Labels & Midpoint Handles
    if (pts.length >= 2) {
      const edgeCount = isDrawingClosed ? pts.length : pts.length - 1;
      for (let i = 0; i < edgeCount; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        const midLat = (p1.lat + p2.lat) / 2;
        const midLng = (p1.lng + p2.lng) / 2;
        const dist = getEdgeDistance(p1, p2);

        // Edge Dimension Pill
        const dimIcon = L.divIcon({
          className: "parcel-dim-label",
          html: `<div style="
            background-color: rgba(255, 255, 255, 0.92);
            border: 1px solid #CBD5E1;
            color: #0F172A;
            font-size: 10px;
            font-weight: 700;
            padding: 2px 6px;
            border-radius: 4px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.18);
            white-space: nowrap;
            pointer-events: none;
            letter-spacing: 0.2px;
          ">${dist.feet} ft</div>`,
          iconSize: [40, 16],
          iconAnchor: [20, 8],
        });

        const dimMarker = L.marker([midLat, midLng], {
          icon: dimIcon,
          interactive: false,
        }).addTo(map);
        dimensionLayersRef.current.push(dimMarker);

        // Interactive Midpoint '+' Handle (Virtual Vertex for smooth refinement)
        if (isDrawingClosed && pts.length >= 3) {
          const midHandleIcon = L.divIcon({
            className: "parcel-midpoint-icon",
            html: `<div class="parcel-midpoint-handle" title="${
              language === "hi" ? "नया कोना जोड़ने के लिए क्लिक करें" : "Click to insert new corner"
            }"></div>`,
            iconSize: [11, 11],
            iconAnchor: [5, 5],
          });

          const midMarker = L.marker([midLat, midLng], {
            icon: midHandleIcon,
            draggable: true,
          }).addTo(map);

          // Clicking or dragging midpoint inserts a new vertex
          midMarker.on("click", (ev: any) => {
            ev.originalEvent?.stopPropagation();
            insertMidpointVertex(i, midLat, midLng);
          });

          midMarker.on("dragstart", () => {
            insertMidpointVertex(i, midLat, midLng);
          });

          midpointLayersRef.current.push(midMarker);
        }
      }
    }

    // 4. Draw Center Dark Area Pill Badge (Sq.Ft + Kattha)
    if (pts.length >= 3 && isDrawingClosed) {
      const centroid = calculateCentroid(pts);
      const areaInfo = getAreaDetails(pts);
      if (areaInfo) {
        const centerBadgeIcon = L.divIcon({
          className: "parcel-center-badge",
          html: `<div style="
            background-color: rgba(15, 23, 42, 0.88);
            color: #FFFFFF;
            padding: 6px 14px;
            border-radius: 9999px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 12px;
            font-weight: 800;
            letter-spacing: 0.2px;
            white-space: nowrap;
            border: 1.5px solid rgba(16, 185, 129, 0.8);
            box-shadow: 0 4px 14px rgba(0, 0, 0, 0.4);
            pointer-events: none;
            display: flex;
            align-items: center;
            gap: 6px;
          ">
            <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background-color:#10B981;"></span>
            <span class="parcel-center-badge-inner">${areaInfo.badgeText}</span>
          </div>`,
          iconSize: [130, 28],
          iconAnchor: [65, 14],
        });

        const badgeMarker = L.marker([centroid.lat, centroid.lng], {
          icon: centerBadgeIcon,
          interactive: false,
        }).addTo(map);
        centerBadgeMarkerRef.current = badgeMarker;
      }
    }
  };

  // Insert a new vertex from a midpoint handle
  const insertMidpointVertex = (insertIndex: number, lat: number, lng: number) => {
    const previous = pointsRef.current;
    const updated = [
      ...previous.slice(0, insertIndex + 1),
      { lat, lng },
      ...previous.slice(insertIndex + 1),
    ];
    setHistory((h) => [...h, previous]);
    setRedoHistory([]);
    pointsRef.current = updated;
    setPoints(updated);
  };

  // Quick 1-Click Standard 4-Corner Plot (2,400 sq.ft)
  const handleDropStandardRectangle = () => {
    if (!mapInstanceRef.current) return;
    const center = mapInstanceRef.current.getCenter();
    const dLat = 0.00008;
    const dLng = 0.00014;
    const rectPoints: LatLngPoint[] = [
      { lat: center.lat + dLat, lng: center.lng - dLng },
      { lat: center.lat + dLat, lng: center.lng + dLng },
      { lat: center.lat - dLat, lng: center.lng + dLng },
      { lat: center.lat - dLat, lng: center.lng - dLng },
    ];
    setHistory((h) => [...h, points]);
    setRedoHistory([]);
    setPoints(rectPoints);
    setIsDrawingClosed(true);
    isClosedRef.current = true;
  };

  // Finish / Close Boundary Manually
  const handleFinishBoundary = () => {
    if (points.length >= 3) {
      setIsDrawingClosed(true);
      isClosedRef.current = true;
      if (mouseGuideLineRef.current && mapInstanceRef.current) {
        mapInstanceRef.current.removeLayer(mouseGuideLineRef.current);
        mouseGuideLineRef.current = null;
      }
      setCursorDistanceFt(null);
    }
  };

  // Undo last action
  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setRedoHistory((r) => [...r, points]);
    setHistory((h) => h.slice(0, -1));
    setPoints(previous);
    if (previous.length < 3) {
      setIsDrawingClosed(false);
      isClosedRef.current = false;
    }
  };

  // Redo last undone action
  const handleRedo = () => {
    if (redoHistory.length === 0) return;
    const next = redoHistory[redoHistory.length - 1];
    setHistory((h) => [...h, points]);
    setRedoHistory((r) => r.slice(0, -1));
    setPoints(next);
  };

  // Clear all points
  const handleClear = () => {
    setHistory((h) => [...h, points]);
    setRedoHistory([]);
    setPoints([]);
    setIsDrawingClosed(false);
    isClosedRef.current = false;
    if (mouseGuideLineRef.current && mapInstanceRef.current) {
      mapInstanceRef.current.removeLayer(mouseGuideLineRef.current);
      mouseGuideLineRef.current = null;
    }
    setCursorDistanceFt(null);
  };

  // Crosshair - Center to plot or property pin
  const handleCenterToPlot = () => {
    if (!mapInstanceRef.current) return;
    if (points.length > 0) {
      const centroid = calculateCentroid(pointsRef.current);
      mapInstanceRef.current.flyTo([centroid.lat, centroid.lng], 17, { duration: 1 });
      return;
    }
    if (validParcelPoint(selectedLocationRef.current)) {
      mapInstanceRef.current.flyTo([selectedLocationRef.current.lat, selectedLocationRef.current.lng], 17, { duration: 1 });
    }
  };

  const runWebAddressSearch = async (rawQuery: string) => {
    const clean = rawQuery.trim();
    searchAbortRef.current?.abort();
    if (clean.length < 2) {
      setSearchResults([]);
      setSearchDropdownOpen(false);
      setSearchingAddress(false);
      return;
    }
    const cacheKey = clean.toLowerCase();
    const cached = readWebAddressCache(cacheKey);
    if (cached) {
      setSearchResults(cached);
      setSearchDropdownOpen(true);
      setSearchingAddress(false);
      return cached;
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearchingAddress(true);
    try {
      const [serverRows, clientRows] = await Promise.all([
        api
          .post<{ placeId: string; label: string; mainText?: string; secondaryText?: string }[]>(
            "/parcel-places/autocomplete",
            { input: clean, sessionToken: getPlacesSessionToken() },
            { signal: controller.signal, timeout: 2400 }
          )
          .then(({ data }) => (Array.isArray(data) ? data : []))
          .catch(() => []),
        searchAllGoogleAddresses(clean, controller.signal, false).catch(() => []),
      ]);
      if (controller.signal.aborted) return;

      const buildList = (extraRows: typeof clientRows = []) => {
        const mergedMap = new Map<string, { key: string; placeId?: string; mainText: string; secondaryText?: string; label: string; lat?: number; lng?: number; zoom?: number }>();
        for (const row of serverRows) {
          if (!row?.label) continue;
          const mainText = row.mainText || row.label.split(",")[0] || row.label;
          const secondaryText =
            row.secondaryText || row.label.slice(mainText.length).replace(/^,\s*/, "");
          const key = row.placeId ? `pid:${row.placeId}` : `lbl:${row.label.toLowerCase()}`;
          if (!mergedMap.has(key)) {
            mergedMap.set(key, { key, placeId: row.placeId, mainText, secondaryText, label: row.label, zoom: 15.6 });
          }
        }
        for (const row of [...clientRows, ...extraRows]) {
          const key = row.placeId ? `pid:${row.placeId}` : `lbl:${row.fullLabel.toLowerCase()}`;
          if (!mergedMap.has(key)) {
            mergedMap.set(key, {
              key,
              placeId: row.placeId,
              mainText: row.mainText,
              secondaryText: row.secondaryText,
              label: row.fullLabel,
              lat: validParcelPoint(row) ? row.lat : undefined,
              lng: validParcelPoint(row) ? row.lng : undefined,
              zoom: row.kind === "district" ? 12.8 : row.kind === "pincode" ? 14.2 : 15.6,
            });
          }
        }
        return Array.from(mergedMap.values()).slice(0, 8);
      };

      let list = buildList();
      if (list.length > 0) {
        setSearchResults(list);
        setSearchDropdownOpen(true);
        setSearchingAddress(false);
        writeWebAddressCache(cacheKey, list);
        return list;
      }

      const osmRows = await searchAllGoogleAddresses(clean, controller.signal, true).catch(() => []);
      if (controller.signal.aborted) return;
      list = buildList(osmRows);
      setSearchResults(list);
      setSearchDropdownOpen(true);
      if (list.length > 0) writeWebAddressCache(cacheKey, list);
      return list;
    } finally {
      if (!controller.signal.aborted) setSearchingAddress(false);
    }
  };

  const handleWebSearchInput = (text: string) => {
    setSearchLocation(text);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (text.trim().length < 2) {
      searchAbortRef.current?.abort();
      setSearchResults([]);
      setSearchDropdownOpen(false);
      setSearchingAddress(false);
      return;
    }
    searchDebounceRef.current = setTimeout(() => {
      void runWebAddressSearch(text);
    }, 110);
  };

  const applyWebSearchCircle = (point: MapPoint, label: string, hintZoom?: number) => {
    const z = hintZoom ?? 15.6;
    const radiusMeters = z <= 13.2 ? 1800 : z <= 14.5 ? 800 : 350;
    const displayZoom = z <= 13.2 ? 12.8 : z <= 14.5 ? 14.2 : 15.6;
    setSearchCircle({ lat: point.lat, lng: point.lng, radiusMeters, label });
    mapInstanceRef.current?.flyTo([point.lat, point.lng], displayZoom, { duration: 0.9 });
  };

  const handleSelectWebAddress = async (option: {
    placeId?: string;
    mainText?: string;
    label: string;
    lat?: number;
    lng?: number;
    zoom?: number;
  }) => {
    setSearchDropdownOpen(false);
    setSearchLocation(option.label);

    let target: MapPoint | null =
      option.lat != null && option.lng != null && validParcelPoint({ lat: option.lat, lng: option.lng })
        ? { lat: option.lat, lng: option.lng }
        : null;

    if (!target) {
      setSearchingAddress(true);
      try {
        if (option.placeId) {
          try {
            const token = getPlacesSessionToken();
            placesSessionTokenRef.current = "";
            const { data } = await api.post<MapPoint>("/parcel-places/resolve", {
              placeId: option.placeId,
              sessionToken: token,
            });
            if (validParcelPoint(data)) target = { lat: data.lat, lng: data.lng };
          } catch {
            // Fall back to direct REST/Geocoding resolver.
          }
        }
        if (!target) {
          const direct = await resolveGoogleAddressPoint(option.placeId, option.label);
          if (direct && validParcelPoint(direct)) target = { lat: direct.lat, lng: direct.lng };
        }
      } finally {
        setSearchingAddress(false);
      }
    }

    if (target) {
      applyWebSearchCircle(target, option.mainText || option.label, option.zoom);
    }
  };

  // Search Location Dispatcher (Google Places + regional search)
  const handleSearchSubmit = async () => {
    const clean = searchLocation.trim();
    if (!clean) return;
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    const list = await runWebAddressSearch(clean);
    if (list && list.length === 0) {
      const direct = await resolveGoogleAddressPoint(undefined, clean);
      if (direct && validParcelPoint(direct)) {
        setSearchDropdownOpen(false);
        applyWebSearchCircle({ lat: direct.lat, lng: direct.lng }, clean, 15.6);
      }
    }
  };

  // Get current guidance message for status pill
  const getGuidanceText = () => {
    if (points.length === 0 && searchCircle) {
      return language === "hi"
        ? `इलाका: ${searchCircle.label || "चुना हुआ"} · घेरे के अंदर अपनी सटीक ज़मीन चुनें`
        : `Search area: ${searchCircle.label || "selected"} · Mark your exact plot inside circle`;
    }
    if (points.length === 0) {
      return t(language, "plot_hint_0") || "Tap anywhere on map to place 1st boundary corner";
    }
    if (points.length === 1) {
      return cursorDistanceFt
        ? `${t(language, "plot_hint_1") || "Tap to place 2nd corner"} (${cursorDistanceFt} ft)`
        : t(language, "plot_hint_1") || "Tap to place 2nd corner (live distance guide)";
    }
    if (points.length === 2) {
      return t(language, "plot_hint_2") || "Tap 3rd corner to form property boundary";
    }
    if (points.length >= 3 && !isDrawingClosed) {
      return t(language, "plot_hint_closing") || "Click the pulsing 1st point to close boundary";
    }
    return t(language, "plot_hint_done") || "Boundary complete! Drag corner points or '+' to fine-tune";
  };

  const renderParcelRef = useRef(renderParcel);
  useEffect(() => { renderParcelRef.current = renderParcel; });

  // Keyboard Shortcuts (Undo with Ctrl+Z / Backspace, Cancel with Esc)
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        handleUndo();
      } else if (e.key === "Escape") {
        handleClear();
      } else if (e.key === "Enter" && points.length >= 3 && !isDrawingClosed) {
        handleFinishBoundary();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // Initialize interactive Leaflet map instance
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;

    let isMounted = true;

    import("leaflet").then((leafletModule) => {
      const L = (leafletModule as any).default || leafletModule;
      if (!isMounted || !mapContainerRef.current) return;

      if (mapInstanceRef.current) {
        removeLeafletMap(mapInstanceRef.current);
        mapInstanceRef.current = null;
      }

      // Initial center
      const focus = locationFocusRef.current ?? (validParcelPoint(selectedLocationRef.current) ? { ...selectedLocationRef.current, zoom: 17 } : undefined);
      const centroid = focus ?? calculateCentroid(pointsRef.current);
      const map = L.map(mapContainerRef.current, {
        center: [centroid.lat, centroid.lng],
        zoom: focus?.zoom ?? 17,
        zoomControl: false,
        attributionControl: true,
        maxZoom: 20,
      });
      mapInstanceRef.current = map;

      baseLayerRef.current = addParcelBaseLayer(L, map, mapStyleRef.current === "satellite");

      // Map Click to Add New Boundary Point
      map.on("click", (e: any) => {
        // If drawing is already closed, don't add points on map click; user can drag handles
        if (isClosedRef.current && pointsRef.current.length >= 3) return;

        const newPt: LatLngPoint = { lat: e.latlng.lat, lng: e.latlng.lng };

        const previous = pointsRef.current;
        // Clicking near the first vertex closes an existing polygon.
        if (previous.length >= 3 && getEdgeDistance(previous[0], newPt).feet < 30) {
          setIsDrawingClosed(true);
          isClosedRef.current = true;
          if (mouseGuideLineRef.current) {
            map.removeLayer(mouseGuideLineRef.current);
            mouseGuideLineRef.current = null;
          }
          setCursorDistanceFt(null);
          return;
        }

        const updated = [...previous, newPt];
        setHistory((h) => [...h, previous]);
        setRedoHistory([]);
        pointsRef.current = updated;
        setPoints(updated);
      });

      // Live Rubber-Band Guide Line to Mouse Cursor
      map.on("mousemove", (e: any) => {
        const curPts = pointsRef.current;
        if (curPts.length > 0 && !isClosedRef.current) {
          const lastPt = curPts[curPts.length - 1];
          const curPt = { lat: e.latlng.lat, lng: e.latlng.lng };

          if (!mouseGuideLineRef.current) {
            mouseGuideLineRef.current = L.polyline(
              [
                [lastPt.lat, lastPt.lng],
                [curPt.lat, curPt.lng],
              ],
              {
                color: "#10B981",
                weight: 2,
                dashArray: "5, 5",
                opacity: 0.85,
              }
            ).addTo(map);
          } else {
            mouseGuideLineRef.current.setLatLngs([
              [lastPt.lat, lastPt.lng],
              [curPt.lat, curPt.lng],
            ]);
          }

          const dist = getEdgeDistance(lastPt, curPt);
          setCursorDistanceFt(dist.feet);
        } else if (mouseGuideLineRef.current) {
          map.removeLayer(mouseGuideLineRef.current);
          mouseGuideLineRef.current = null;
          setCursorDistanceFt(null);
        }
      });

      // Mouse Out: hide rubber band line
      map.on("mouseout", () => {
        if (mouseGuideLineRef.current) {
          map.removeLayer(mouseGuideLineRef.current);
          mouseGuideLineRef.current = null;
        }
        setCursorDistanceFt(null);
      });

      // Double-Click to Finish Shape
      map.on("dblclick", (e: any) => {
        e.originalEvent?.stopPropagation();
        if (pointsRef.current.length >= 3) {
          setIsDrawingClosed(true);
          isClosedRef.current = true;
          if (mouseGuideLineRef.current) {
            map.removeLayer(mouseGuideLineRef.current);
            mouseGuideLineRef.current = null;
          }
          setCursorDistanceFt(null);
        }
      });

      renderParcelRef.current(L, map, pointsRef.current);
    });

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        removeLeafletMap(mapInstanceRef.current);
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Swap Leaflet tile layer smoothly when switching between Normal and Satellite views
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    import("leaflet").then((leafletModule) => {
      const L = (leafletModule as any).default || leafletModule;
      if (baseLayerRef.current && map.hasLayer(baseLayerRef.current)) {
        map.removeLayer(baseLayerRef.current);
      }
      baseLayerRef.current = addParcelBaseLayer(L, map, mapStyleRef.current === "satellite");
    });
  }, [mapStyle]);

  // Keep draggable property pin synced on the web map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    import("leaflet").then((leafletModule) => {
      const L = (leafletModule as any).default || leafletModule;
      if (pinMarkerRef.current && map.hasLayer(pinMarkerRef.current)) {
        map.removeLayer(pinMarkerRef.current);
        pinMarkerRef.current = null;
      }
      if (!validParcelPoint(selectedLocation)) return;
      const pinIcon = L.divIcon({
        className: "",
        html: '<div style="width:18px;height:18px;border-radius:50%;background:#14263E;border:3px solid #FCC61C;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></div>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      });
      const marker = L.marker([selectedLocation.lat, selectedLocation.lng], {
        icon: pinIcon,
        draggable: true,
      }).addTo(map);
      marker.on("dragend", (event: any) => {
        const ll = event.target.getLatLng();
        autoPinnedCentroidRef.current = false;
        onLocationSetRef.current?.({ lat: ll.lat, lng: ll.lng });
      });
      pinMarkerRef.current = marker;
    });
  }, [selectedLocation]);

  // Draw approximate search circle around searched locality on web map
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    import("leaflet").then((leafletModule) => {
      const L = (leafletModule as any).default || leafletModule;
      if (searchCircleLayerRef.current && map.hasLayer(searchCircleLayerRef.current)) {
        map.removeLayer(searchCircleLayerRef.current);
        searchCircleLayerRef.current = null;
      }
      if (!searchCircle || !validParcelPoint(searchCircle)) return;
      searchCircleLayerRef.current = L.circle([searchCircle.lat, searchCircle.lng], {
        radius: searchCircle.radiusMeters,
        color: "#FCC61C",
        weight: 2.5,
        dashArray: "6, 4",
        fillColor: "#FCC61C",
        fillOpacity: 0.16,
        interactive: false,
      }).addTo(map);
    });
  }, [searchCircle]);

  // Re-render polygon & vertex markers when points or closed status changes
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    import("leaflet").then((leafletModule) => {
      const L = (leafletModule as any).default || leafletModule;
      if (mapInstanceRef.current) renderParcelRef.current(L, mapInstanceRef.current, points);
    });
  }, [points, isDrawingClosed, language]);



  return (
    <View style={[styles.workspaceContainer, wideLayout && styles.wideWorkspace]}
      onLayout={event => setWorkspaceWidth(event.nativeEvent.layout.width)}>
      {/* ================= LEFT / MAIN: MAP CANVASES WITH OVERLAYS ================= */}
      <View style={[styles.mapCanvasCard, wideLayout && styles.wideMap]}
        onLayout={() => mapInstanceRef.current?.invalidateSize({ pan: false })}>
        {/* Leaflet DOM Node */}
        {Platform.OS === "web" ? (
          <div
            ref={mapContainerRef as any}
            style={{
              width: "100%",
              height: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              backgroundColor: "transparent",
              borderRadius: 16,
            }}
          />
        ) : (
          <View style={styles.fallbackBox}>
            <ActivityIndicator size="large" color="#059669" />
            <Text style={{ marginTop: 12, color: "#64748B" }}>Loading Interactive Map...</Text>
          </View>
        )}

        {/* OVERLAY: Top-Left Search Location Bar + Autocomplete */}
        <View style={[styles.searchOverlayWrap, !wideLayout && styles.compactSearchWrap]}>
          <View style={styles.mapSearchBox}>
            <MaterialIcons name="search" size={18} color="#14263E" style={{ marginRight: 6 }} />
            <TextInput
              style={styles.mapSearchInput}
              placeholder={
                t(language, "search_map_location") || "Search Google Maps address, area or pincode"
              }
              placeholderTextColor="#94A3B8"
              value={searchLocation}
              onChangeText={handleWebSearchInput}
              onSubmitEditing={() => void handleSearchSubmit()}
              onFocus={() => {
                if (searchResults.length > 0) setSearchDropdownOpen(true);
              }}
            />
            {searchLocation.length > 0 && !searchingAddress && (
              <TouchableOpacity
                onPress={() => {
                  searchAbortRef.current?.abort();
                  setSearchLocation("");
                  setSearchResults([]);
                  setSearchDropdownOpen(false);
                }}
                activeOpacity={0.7}
                style={{ padding: 4 }}
              >
                <MaterialIcons name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={() => void handleSearchSubmit()} activeOpacity={0.7} style={{ padding: 4 }}>
              {searchingAddress ? (
                <ActivityIndicator size="small" color="#14263E" />
              ) : (
                <MaterialIcons name="place" size={18} color="#059669" />
              )}
            </TouchableOpacity>
          </View>
          {searchDropdownOpen && (
            <View style={styles.webSearchDropdown}>
              <ScrollView style={{ maxHeight: 210 }} keyboardShouldPersistTaps="handled">
                {searchResults.length === 0 ? (
                  <Text style={styles.webDropdownEmpty}>
                    {language === "hi" ? "कोई स्थान नहीं मिला" : "No matching Google Maps address found"}
                  </Text>
                ) : (
                  searchResults.map((item) => (
                    <TouchableOpacity
                      key={item.key}
                      style={styles.webDropdownRow}
                      onPress={() => void handleSelectWebAddress(item)}
                      activeOpacity={0.75}
                    >
                      <MaterialIcons name="place" size={16} color="#14263E" />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={styles.webDropdownMain} numberOfLines={1}>
                          {item.mainText}
                        </Text>
                        {Boolean(item.secondaryText) && (
                          <Text style={styles.webDropdownSub} numberOfLines={1}>
                            {item.secondaryText}
                          </Text>
                        )}
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          )}
        </View>

        {/* OVERLAY: Top-Right Toolbar (Quick Template, Finish, Undo, Redo, Delete) */}
        <View style={[styles.mapDrawingToolbar, !wideLayout && styles.compactToolbar]}>
          {/* Quick 4-Corner Plot Button */}
          <TouchableOpacity
            style={styles.quickPresetBtn}
            onPress={handleDropStandardRectangle}
            activeOpacity={0.8}
            accessibilityLabel="Drop Standard Plot"
          >
            <MaterialIcons name="crop-square" size={15} color="#065F46" />
            <Text style={styles.quickPresetBtnText}>
              {language === "hi" ? "त्वरित प्लॉट" : "Quick Plot"}
            </Text>
          </TouchableOpacity>

          {/* Finish Boundary Button (when >= 3 points and not closed) */}
          {points.length >= 3 && !isDrawingClosed && (
            <>
              <View style={styles.toolDivider} />
              <TouchableOpacity
                style={styles.finishShapeBtn}
                onPress={handleFinishBoundary}
                activeOpacity={0.8}
              >
                <MaterialIcons name="check" size={15} color="#FFFFFF" />
                <Text style={styles.finishShapeBtnText}>
                  {language === "hi" ? "पूरा करें" : "Complete"}
                </Text>
              </TouchableOpacity>
            </>
          )}

          <View style={styles.toolDivider} />

          {/* Undo */}
          <TouchableOpacity
            style={[styles.toolBtn, history.length === 0 && styles.toolBtnDisabled]}
            onPress={handleUndo}
            disabled={history.length === 0}
            activeOpacity={0.7}
            accessibilityLabel="Undo"
          >
            <FontAwesome5
              name="undo-alt"
              size={13}
              color={history.length === 0 ? "#94A3B8" : "#065F46"}
            />
          </TouchableOpacity>

          <View style={styles.toolDivider} />

          {/* Redo */}
          <TouchableOpacity
            style={[styles.toolBtn, redoHistory.length === 0 && styles.toolBtnDisabled]}
            onPress={handleRedo}
            disabled={redoHistory.length === 0}
            activeOpacity={0.7}
            accessibilityLabel="Redo"
          >
            <FontAwesome5
              name="redo-alt"
              size={13}
              color={redoHistory.length === 0 ? "#94A3B8" : "#065F46"}
            />
          </TouchableOpacity>

          <View style={styles.toolDivider} />

          {/* Clear */}
          <TouchableOpacity
            style={styles.toolBtn}
            onPress={handleClear}
            activeOpacity={0.7}
            accessibilityLabel="Clear Boundary"
          >
            <FontAwesome5 name="trash-alt" size={13} color="#EF4444" />
          </TouchableOpacity>
        </View>

        {/* Parcel navigation controls */}
        <View style={[styles.mapLeftControls, !wideLayout && styles.compactLeftControls]}>
          <TouchableOpacity
            style={styles.standaloneIconBtn}
            onPress={handleCenterToPlot}
            activeOpacity={0.7}
            accessibilityLabel={language === "hi" ? "प्लॉट पर केंद्रित करें" : "Center on plot"}
          >
            <MaterialIcons name="my-location" size={17} color="#065F46" />
          </TouchableOpacity>
        </View>

        {/* OVERLAY: Bottom-Left Normal / Satellite Switcher */}
        <View style={styles.satelliteModePill}>
          <TouchableOpacity
            style={[styles.layerTab, mapStyle === "normal" && styles.layerTabActive]}
            onPress={() => setMapStyle("normal")}
            activeOpacity={0.85}
          >
            <MaterialIcons name="map" size={14} color={mapStyle === "normal" ? "#FCC61C" : "#14263E"} />
            <Text style={[styles.layerTabText, mapStyle === "normal" && styles.layerTabTextActive]}>
              {language === "hi" ? "नॉर्मल" : "Normal"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.layerTab, mapStyle === "satellite" && styles.layerTabActive]}
            onPress={() => setMapStyle("satellite")}
            activeOpacity={0.85}
          >
            <MaterialIcons name="satellite" size={14} color={mapStyle === "satellite" ? "#FCC61C" : "#14263E"} />
            <Text style={[styles.layerTabText, mapStyle === "satellite" && styles.layerTabTextActive]}>
              {language === "hi" ? "सैटेलाइट" : "Satellite"}
            </Text>
          </TouchableOpacity>
        </View>

        {/* OVERLAY: Live Interactive Guidance Status Pill */}
        <View style={styles.liveGuidancePill}>
          <View style={styles.pulsingStatusDot} />
          <Text style={styles.liveGuidanceText} numberOfLines={1}>
            {getGuidanceText()}
          </Text>
        </View>

      </View>

      {/* ================= RIGHT: CLEAN MINIMAL SIDEBAR ================= */}
      <View style={[styles.sidebarCol, wideLayout && styles.wideSidebar]}>
        {/* Card 1: How to Draw */}
        <View style={styles.sidebarCard}>
          <View style={styles.sidebarTitleRow}>
            <MaterialIcons name="place" size={18} color="#059669" style={{ marginRight: 6 }} />
            <Text style={styles.sidebarHeading}>{t(language, "how_to_draw") || "How to Draw"}</Text>
          </View>

          <View style={styles.stepsList}>
            {/* Step 1 */}
            <View style={styles.instructionStep}>
              <View style={styles.stepNumCircle}>
                <Text style={styles.stepNumText}>1</Text>
              </View>
              <Text style={styles.instructionText}>
                {t(language, "draw_step_1") || "Tap on the map to add boundary points"}
              </Text>
            </View>

            {/* Step 2 */}
            <View style={styles.instructionStep}>
              <View style={styles.stepNumCircle}>
                <Text style={styles.stepNumText}>2</Text>
              </View>
              <Text style={styles.instructionText}>
                {t(language, "draw_step_2") || "Continue tapping to complete the outline"}
              </Text>
            </View>

            {/* Step 3 */}
            <View style={styles.instructionStep}>
              <View style={styles.stepNumCircle}>
                <Text style={styles.stepNumText}>3</Text>
              </View>
              <Text style={styles.instructionText}>
                {t(language, "draw_step_3") || "Drag points to adjust if needed"}
              </Text>
            </View>

            {/* Step 4 */}
            <View style={styles.instructionStep}>
              <View style={styles.stepNumCircle}>
                <Text style={styles.stepNumText}>4</Text>
              </View>
              <Text style={styles.instructionText}>
                {t(language, "draw_step_4") || "Make sure the boundary covers your exact land area"}
              </Text>
            </View>

            {/* Step 5 */}
            <View style={styles.instructionStep}>
              <View style={styles.stepNumCircle}>
                <Text style={styles.stepNumText}>5</Text>
              </View>
              <Text style={styles.instructionText}>
                {t(language, "draw_step_5") || "Close the shape by clicking on the first point"}
              </Text>
            </View>
          </View>
        </View>

        {/* Card 2: Need Help? */}
        <View style={[styles.sidebarCard, styles.needHelpCard]}>
          <View style={styles.sidebarTitleRow}>
            <MaterialIcons name="help" size={18} color="#059669" style={{ marginRight: 6 }} />
            <Text style={styles.sidebarHeading}>{t(language, "need_help") || "Need Help?"}</Text>
          </View>
          <Text style={styles.needHelpDesc}>
            {t(language, "need_help_desc") ||
              "Make sure you are at the correct location and zoom in for better accuracy."}
          </Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  workspaceContainer: {
    width: "100%",
    gap: 24,
    alignItems: "stretch",
  },
  wideWorkspace: { flexDirection: "row" },

  /* Left / Main Map Canvas */
  mapCanvasCard: {
    minWidth: 0,
    minHeight: 520,
    height: 520,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  wideMap: { flex: 1 },
  fallbackBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    height: 520,
    backgroundColor: "transparent",
  },

  /* Overlay: Top-Left Location Search Bar + Dropdown */
  searchOverlayWrap: {
    position: "absolute",
    top: 14,
    left: 14,
    width: 330,
    maxWidth: "70%",
    zIndex: 1001,
  },
  compactSearchWrap: { left: 8, right: 8, width: undefined, maxWidth: undefined },
  mapSearchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
  },
  mapSearchInput: {
    flex: 1,
    fontSize: 12.5,
    color: "#0F172A",
    fontWeight: "500",
    outlineStyle: "none" as any,
  },
  webSearchDropdown: {
    marginTop: 4,
    backgroundColor: "#FFFFFF",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#D8DBDF",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    overflow: "hidden",
  },
  webDropdownRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#EAECEF",
  },
  webDropdownMain: { fontSize: 13, fontWeight: "700", color: "#14263E" },
  webDropdownSub: { fontSize: 11.5, color: "#64748B", marginTop: 1 },
  webDropdownEmpty: { padding: 12, fontSize: 12, color: "#64748B" },

  /* Overlay: Top-Right Drawing Tools Bar */
  mapDrawingToolbar: {
    position: "absolute",
    top: 14,
    right: 14,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    zIndex: 1000,
    gap: 2,
  },
  quickPresetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#E6F4EA",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A7F3D0",
  },
  compactToolbar: { top: 62, left: 8, right: 8, flexWrap: "wrap", backgroundColor: "#FFFFFF" },
  quickPresetBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#065F46",
  },
  finishShapeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#059669",
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
  },
  finishShapeBtnText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  toolBtn: {
    width: 32,
    height: 30,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 6,
  },
  toolBtnDisabled: {
    opacity: 0.4,
  },
  toolDivider: {
    width: 1,
    height: 18,
    backgroundColor: "#E2E8F0",
    marginHorizontal: 2,
  },

  /* Overlay: Middle-Left Navigation Controls */
  mapLeftControls: {
    position: "absolute",
    top: 68,
    left: 14,
    gap: 8,
    zIndex: 1000,
  },
  compactLeftControls: { top: 140 },
  standaloneIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
  },

  /* Overlay: Bottom-Left Mode Switcher Pill (Normal / Satellite) */
  satelliteModePill: {
    position: "absolute",
    bottom: 14,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.96)",
    padding: 3,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    gap: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 6,
    zIndex: 1000,
  },
  layerTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9999,
  },
  layerTabActive: { backgroundColor: "#14263E" },
  layerTabText: { fontSize: 11.5, fontWeight: "700", color: "#14263E" },
  layerTabTextActive: { color: "#FFFFFF" },
  satelliteThumbBox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    backgroundColor: "#E6F4EA",
    justifyContent: "center",
    alignItems: "center",
  },
  satelliteModeText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#065F46",
  },

  /* Overlay: Live Interactive Guidance Status Pill */
  liveGuidancePill: {
    position: "absolute",
    bottom: 14,
    alignSelf: "center",
    left: "50%",
    transform: [{ translateX: -190 }],
    width: 380,
    maxWidth: "88%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1.5,
    borderColor: "#A7F3D0",
    shadowColor: "#059669",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    zIndex: 1000,
  },
  pulsingStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#10B981",
  },
  liveGuidanceText: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#065F46",
  },

  /* Overlay: Bottom-Right Scale Indicator Bar */
  scaleIndicator: {
    position: "absolute",
    bottom: 14,
    right: 14,
    alignItems: "center",
    backgroundColor: "rgba(255, 255, 255, 0.8)",
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 4,
    zIndex: 1000,
  },
  scaleText: {
    fontSize: 10,
    fontWeight: "700",
    color: "#0F172A",
    marginBottom: 2,
  },
  scaleLine: {
    width: 40,
    height: 2,
    backgroundColor: "#0F172A",
  },

  /* ================= RIGHT: SIDEBAR ================= */
  sidebarCol: {
    gap: 16,
  },
  wideSidebar: { width: 330 },
  sidebarCard: {
    backgroundColor: "transparent",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    padding: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
  },
  sidebarTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 14,
  },
  sidebarHeading: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0F172A",
  },
  stepsList: {
    gap: 12,
  },
  instructionStep: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  stepNumCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#E6F4EA",
    borderWidth: 1,
    borderColor: "#A7F3D0",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 1,
  },
  stepNumText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#065F46",
  },
  instructionText: {
    flex: 1,
    fontSize: 12,
    color: "#475569",
    lineHeight: 16,
    fontWeight: "500",
  },
  needHelpCard: {
    backgroundColor: "#FAFAFA",
  },
  needHelpDesc: {
    fontSize: 12,
    color: "#64748B",
    lineHeight: 16,
  },
});
