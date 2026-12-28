import React, { useEffect, useState, useRef, useCallback } from "react";
import {
  View,
  StyleSheet,
  Platform,
  ActivityIndicator,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
} from "react-native";
import { MaterialIcons, FontAwesome5 } from "@/web/icons";
import { useLanguageStore } from "../src/store/languageStore";
import { t } from "../src/i18n/translations";
import { loadGoogleMaps, geocodeAddress, geocodePlaceId, type GeocodeResult } from "../src/utils/googleMaps";
import {
  fetchAddressAvailability,
  ensureCandidateCoordinates,
  splitMatchHighlight,
  hasValidCoords,
  type AddressCandidate,
} from "../src/services/addressSearch";

function escapeHtmlText(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseGpsQuery(raw: string): { lat: number; lng: number } | null {
  const match = raw.trim().match(/^([-+]?\d{1,2}(?:\.\d+)?)[,\s]+([-+]?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = parseFloat(match[1]);
  const lng = parseFloat(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export interface LatLngPoint {
  lat: number;
  lng: number;
}

interface MapParcelPickerProps {
  initialPoints?: LatLngPoint[];
  onParcelChange: (points: LatLngPoint[]) => void;
  areaSqFt?: number | string;
}

// Custom HTML overlay factory for Google Maps SDK
function getCustomHtmlOverlayClass(maps: any) {
  return class CustomHtmlOverlay extends maps.OverlayView {
    private position: any;
    private html: string;
    private div: HTMLElement | null = null;
    private className: string;

    constructor(position: { lat: number; lng: number }, html: string, className = "") {
      super();
      this.position = new maps.LatLng(position.lat, position.lng);
      this.html = html;
      this.className = className;
    }

    onAdd() {
      this.div = document.createElement("div");
      if (this.className) this.div.className = this.className;
      this.div.style.position = "absolute";
      this.div.style.transform = "translate(-50%, -50%)";
      this.div.style.pointerEvents = "none";
      this.div.innerHTML = this.html;
      const panes = this.getPanes();
      panes?.floatPane?.appendChild(this.div);
    }

    draw() {
      if (!this.div) return;
      const projection = this.getProjection();
      if (!projection) return;
      const point = projection.fromLatLngToDivPixel(this.position);
      if (point) {
        this.div.style.left = `${point.x}px`;
        this.div.style.top = `${point.y}px`;
      }
    }

    onRemove() {
      if (this.div?.parentNode) {
        this.div.parentNode.removeChild(this.div);
        this.div = null;
      }
    }

    setPosition(pos: { lat: number; lng: number }) {
      this.position = new maps.LatLng(pos.lat, pos.lng);
      this.draw();
    }

    setContent(html: string) {
      this.html = html;
      if (this.div) this.div.innerHTML = html;
    }
  };
}

export default function MapParcelPicker({
  initialPoints,
  onParcelChange,
  areaSqFt = "2,400",
}: MapParcelPickerProps) {
  const { language } = useLanguageStore();

  const mapContainerRef = useRef<HTMLDivElement | null>(null);

  // Engine state: 'google' | 'loading' | 'error'
  const [mapEngine, setMapEngine] = useState<"loading" | "google" | "error">("loading");

  // Google Maps SDK Refs
  const googleMapRef = useRef<any>(null);
  const googleMapsApiRef = useRef<any>(null);
  const customHtmlOverlayRef = useRef<any>(null);

  const googlePolygonRef = useRef<any>(null);
  const googlePolylineRef = useRef<any>(null);
  const googleRubberBandRef = useRef<any>(null);
  const googleMarkersRef = useRef<any[]>([]);
  const googleMidpointMarkersRef = useRef<any[]>([]);
  const googleDimensionOverlaysRef = useRef<any[]>([]);
  const googleCenterBadgeOverlayRef = useRef<any>(null);
  const googleSearchMarkerRef = useRef<any>(null);
  const googleSearchOverlayRef = useRef<any>(null);

  // Search input state
  const [searchLocation, setSearchLocation] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<AddressCandidate[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedPlaceMeta, setSelectedPlaceMeta] = useState<{
    label: string;
    pincode?: string;
    lat: number;
    lng: number;
  } | null>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const submitAbortRef = useRef<AbortController | null>(null);
  const searchReqIdRef = useRef(0);
  const searchContainerRef = useRef<any>(null);
  const lastSearchPinRef = useRef<{ lat: number; lng: number; zoom?: number } | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (searchTimeoutRef.current) {
        clearTimeout(searchTimeoutRef.current);
        searchTimeoutRef.current = null;
      }
      if (searchAbortRef.current) {
        searchAbortRef.current.abort();
        searchAbortRef.current = null;
      }
      if (submitAbortRef.current) {
        submitAbortRef.current.abort();
        submitAbortRef.current = null;
      }
    };
  }, []);

  // Layer Mode: satellite (default) or street
  const [mapLayerMode, setMapLayerMode] = useState<"satellite" | "street">("satellite");

  // Floating Guide HUD toggle state
  const [showGuideHUD, setShowGuideHUD] = useState<boolean>(false);

  // Current polygon points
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
  useEffect(() => {
    pointsRef.current = points;
    isClosedRef.current = isDrawingClosed;
  }, [points, isDrawingClosed]);

  // Notify the parent after this component commits its own point update
  useEffect(() => {
    onParcelChange(points);
  }, [points, onParcelChange]);

  // Inject CSS animations for handles and Google map cursor
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const styleId = "malikse-google-plot-styles";
    let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    styleEl.innerHTML = `
        .gm-style {
          cursor: crosshair !important;
        }
        /* Universal suppression for Google Maps Development Modal, Permission Banner & Dim Overlay */
        .gm-style div:has(a[href*="error-messages"]),
        .gm-style div:has(button.dismissButton),
        div:has(> a[href*="error-messages"]),
        div:has(a[href*="error-messages"]),
        div:has(button.dismissButton),
        .gm-style-pbc,
        .gm-err-container,
        .gm-err-content,
        .dismissButton,
        div[style*="z-index: 10000002"],
        div[style*="z-index: 10000001"],
        div[style*="z-index: 1000000"] {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }
        .gm-style-pbc {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
          pointer-events: none !important;
        }
        .gm-style > div:first-child > div:last-child[style*="background-color"] {
          background-color: transparent !important;
        }
        .parcel-first-vertex-pulse {
          animation: parcel-pulse 1.3s infinite ease-in-out;
        }
        @keyframes parcel-pulse {
          0% { box-shadow: 0 0 0 0 rgba(5, 150, 105, 0.7); transform: scale(1); }
          70% { box-shadow: 0 0 0 10px rgba(5, 150, 105, 0); transform: scale(1.2); }
          100% { box-shadow: 0 0 0 0 rgba(5, 150, 105, 0); transform: scale(1); }
        }
        .malikse-mp-quick-btn { transition: transform 140ms ease, background-color 140ms ease, box-shadow 140ms ease !important; }
        .malikse-mp-quick-btn:hover { background-color: #f2b705 !important; transform: translateY(-1px); box-shadow: 0 6px 14px -6px rgba(20, 38, 62, 0.35) !important; }
        .malikse-mp-quick-btn:active { transform: translateY(0); }
        .malikse-mp-tool-btn { transition: background-color 140ms ease, color 140ms ease !important; }
        .malikse-mp-tool-btn:hover:not([aria-disabled="true"]) { background-color: #ffffff !important; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08); }
        .malikse-mp-clear-btn:hover:not([aria-disabled="true"]) { background-color: #fee2e2 !important; }
        .malikse-mp-guide-btn { transition: background-color 140ms ease, border-color 140ms ease !important; }
        .malikse-mp-guide-btn:hover { background-color: #fff6d4 !important; border-color: #fcc61c !important; }
        .malikse-mp-search-btn { transition: background-color 140ms ease, transform 140ms ease !important; }
        .malikse-mp-search-btn:hover { background-color: #1f3758 !important; }
        .malikse-mp-search-btn:active { transform: scale(0.97); }
        .malikse-mp-suggestion { transition: background-color 120ms ease !important; }
        .malikse-mp-suggestion:hover { background-color: #f8f5ec !important; }
      `;
  }, []);

  // Active cleanup for any Google Maps dev watermark overlays or error modals
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;

    const removeGoogleAuthModals = () => {
      // 1. Target all elements linking to Google error-messages or containing error text
      const errorAnchors = document.querySelectorAll<HTMLElement>(
        'a[href*="error-messages"], a[href*="developers.google.com/maps"]'
      );
      errorAnchors.forEach((a) => {
        let curr: HTMLElement | null = a;
        while (
          curr &&
          curr.parentElement &&
          !curr.parentElement.classList.contains("gm-style") &&
          curr.parentElement !== mapContainerRef.current &&
          curr !== document.body
        ) {
          curr = curr.parentElement;
        }
        if (curr && curr !== document.body) {
          curr.style.setProperty("display", "none", "important");
          curr.style.setProperty("visibility", "hidden", "important");
          curr.style.setProperty("opacity", "0", "important");
          curr.style.setProperty("pointer-events", "none", "important");
          curr.remove();
        }
      });

      // 2. Click dismiss buttons to reset Google internal modal state, then remove
      const dismissBtns = document.querySelectorAll<HTMLElement>(".dismissButton");
      dismissBtns.forEach((btn) => {
        try {
          btn.click();
        } catch {}
        let curr: HTMLElement | null = btn;
        while (
          curr &&
          curr.parentElement &&
          !curr.parentElement.classList.contains("gm-style") &&
          curr.parentElement !== mapContainerRef.current &&
          curr !== document.body
        ) {
          curr = curr.parentElement;
        }
        if (curr && curr !== document.body) {
          curr.style.setProperty("display", "none", "important");
          curr.style.setProperty("pointer-events", "none", "important");
          curr.remove();
        }
      });

      // 3. Target any container with text "This page can't load Google Maps correctly" or "Do you own this website"
      const allTextNodes = document.querySelectorAll<HTMLElement>(
        ".gm-style > div, .gm-style div, .gm-err-container, .gm-style-pbc"
      );
      allTextNodes.forEach((node) => {
        if (
          node.classList.contains("gm-style-pbc") ||
          node.classList.contains("gm-err-container") ||
          node.textContent?.includes("This page can't load Google Maps correctly") ||
          node.textContent?.includes("Do you own this website")
        ) {
          let curr: HTMLElement | null = node;
          while (
            curr &&
            curr.parentElement &&
            !curr.parentElement.classList.contains("gm-style") &&
            curr.parentElement !== mapContainerRef.current &&
            curr !== document.body
          ) {
            curr = curr.parentElement;
          }
          if (curr && curr !== document.body) {
            curr.style.setProperty("display", "none", "important");
            curr.style.setProperty("visibility", "hidden", "important");
            curr.style.setProperty("pointer-events", "none", "important");
            curr.remove();
          }
        }
      });
    };

    removeGoogleAuthModals();
    const observer = new MutationObserver(() => {
      removeGoogleAuthModals();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    const interval = setInterval(removeGoogleAuthModals, 100);
    const timeout = setTimeout(() => {
      clearInterval(interval);
      observer.disconnect();
    }, 15000);

    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, []);

  // Synchronize initial points if provided after mount
  useEffect(() => {
    if (initialPoints && initialPoints.length > 0 && points.length === 0) {
      setPoints(initialPoints);
      setIsDrawingClosed(initialPoints.length >= 3);
      pointsRef.current = initialPoints;
      isClosedRef.current = initialPoints.length >= 3;
      if (googleMapRef.current && googleMapsApiRef.current) {
        renderGoogleParcel(initialPoints);
      }
    }
  }, [initialPoints]);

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

  // Distance between 2 coordinates in feet & meters
  const getEdgeDistance = (p1: LatLngPoint, p2: LatLngPoint) => {
    if (googleMapsApiRef.current?.geometry?.spherical) {
      const g1 = new googleMapsApiRef.current.LatLng(p1.lat, p1.lng);
      const g2 = new googleMapsApiRef.current.LatLng(p2.lat, p2.lng);
      const meters = googleMapsApiRef.current.geometry.spherical.computeDistanceBetween(g1, g2);
      const feet = Math.round(meters * 3.28084);
      return { feet, meters: Math.round(meters) };
    }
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

  // Compute geodesic polygon area in sq.ft, Kattha, and Decimal
  const getAreaDetails = (pts: LatLngPoint[]) => {
    if (pts.length < 3) return null;
    let sqMeters = 0;
    if (googleMapsApiRef.current?.geometry?.spherical) {
      const gPath = pts.map((p) => new googleMapsApiRef.current.LatLng(p.lat, p.lng));
      sqMeters = Math.round(googleMapsApiRef.current.geometry.spherical.computeArea(gPath));
    } else {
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
      sqMeters = Math.round((Math.abs(area) * R * R) / 2);
    }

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

  // SVG Marker Icons for Google Maps
  const createVertexIcon = (maps: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">
      <circle cx="8" cy="8" r="6" fill="#FFFFFF" stroke="#10B981" stroke-width="2.5" />
    </svg>`;
    return {
      url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new maps.Size(16, 16),
      anchor: new maps.Point(8, 8),
    };
  };

  const createFirstVertexIcon = (maps: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 22 22">
      <circle cx="11" cy="11" r="10" fill="#10B981" fill-opacity="0.35" />
      <circle cx="11" cy="11" r="6" fill="#FFFFFF" stroke="#059669" stroke-width="3" />
    </svg>`;
    return {
      url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new maps.Size(22, 22),
      anchor: new maps.Point(11, 11),
    };
  };

  const createMidpointIcon = (maps: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 14 14">
      <circle cx="7" cy="7" r="5.5" fill="#FFFFFF" stroke="#10B981" stroke-width="2" />
      <line x1="7" y1="4" x2="7" y2="10" stroke="#10B981" stroke-width="1.5" stroke-linecap="round" />
      <line x1="4" y1="7" x2="10" y2="7" stroke="#10B981" stroke-width="1.5" stroke-linecap="round" />
    </svg>`;
    return {
      url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new maps.Size(14, 14),
      anchor: new maps.Point(7, 7),
    };
  };

  const createSearchPinIcon = (maps: any) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="34" height="46" viewBox="0 0 34 46">
      <defs>
        <filter id="pinShadow" x="-30%" y="-15%" width="160%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="3.5" flood-color="#000000" flood-opacity="0.38"/>
        </filter>
      </defs>
      <path d="M17 0 C7.6 0 0 7.6 0 17 C0 29.75 17 46 17 46 C17 46 34 29.75 34 17 C34 7.6 26.4 0 17 0 Z" fill="#EF4444" stroke="#FFFFFF" stroke-width="2" filter="url(#pinShadow)"/>
      <circle cx="17" cy="17" r="6.5" fill="#FFFFFF"/>
      <circle cx="17" cy="17" r="3.5" fill="#B91C1C"/>
    </svg>`;
    return {
      url: `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`,
      scaledSize: new maps.Size(34, 46),
      anchor: new maps.Point(17, 46),
    };
  };

  // Insert midpoint vertex to shape
  const insertMidpointVertex = (index: number, lat: number, lng: number) => {
    const previous = pointsRef.current;
    const updated = [...previous];
    updated.splice(index + 1, 0, { lat, lng });
    setHistory((h) => [...h, previous]);
    setRedoHistory([]);
    pointsRef.current = updated;
    setPoints(updated);
  };

  // ================= GOOGLE MAPS RENDERING ENGINE =================
  const renderGoogleParcel = (pts: LatLngPoint[]) => {
    if (!googleMapRef.current || !googleMapsApiRef.current) return;
    const map = googleMapRef.current;
    const maps = googleMapsApiRef.current;
    const CustomHtmlOverlay = customHtmlOverlayRef.current;

    // Clear previous layers
    if (googlePolygonRef.current) {
      googlePolygonRef.current.setMap(null);
      googlePolygonRef.current = null;
    }
    if (googlePolylineRef.current) {
      googlePolylineRef.current.setMap(null);
      googlePolylineRef.current = null;
    }
    googleMarkersRef.current.forEach((m) => m.setMap(null));
    googleMarkersRef.current = [];
    googleMidpointMarkersRef.current.forEach((m) => m.setMap(null));
    googleMidpointMarkersRef.current = [];
    googleDimensionOverlaysRef.current.forEach((o) => o.setMap(null));
    googleDimensionOverlaysRef.current = [];
    if (googleCenterBadgeOverlayRef.current) {
      googleCenterBadgeOverlayRef.current.setMap(null);
      googleCenterBadgeOverlayRef.current = null;
    }

    if (pts.length === 0) return;

    const gPath = pts.map((p) => ({ lat: p.lat, lng: p.lng }));

    // 1. Draw Polyline or filled Polygon
    if (pts.length >= 3 && isClosedRef.current) {
      const polygon = new maps.Polygon({
        paths: gPath,
        strokeColor: "#10B981",
        strokeOpacity: 1,
        strokeWeight: 2.5,
        fillColor: "#10B981",
        fillOpacity: 0.25,
        map,
        clickable: false,
      });
      googlePolygonRef.current = polygon;
    } else if (pts.length >= 2) {
      const polyline = new maps.Polyline({
        path: gPath,
        strokeColor: "#10B981",
        strokeOpacity: 1,
        strokeWeight: 2.5,
        map,
        clickable: false,
      });
      googlePolylineRef.current = polyline;
    }

    // 2. Corner Vertex Handles
    pts.forEach((p, idx) => {
      const isFirstSnapTarget = idx === 0 && pts.length >= 3 && !isClosedRef.current;

      const marker = new maps.Marker({
        position: { lat: p.lat, lng: p.lng },
        map,
        draggable: true,
        cursor: "grab",
        icon: isFirstSnapTarget ? createFirstVertexIcon(maps) : createVertexIcon(maps),
        title: isFirstSnapTarget
          ? language === "hi"
            ? "सीमा पूरी करने के लिए क्लिक करें"
            : "Click to complete boundary"
          : language === "hi"
          ? `कोना #${idx + 1}`
          : `Corner #${idx + 1}`,
      });

      // Real-time 60fps drag update
      marker.addListener("drag", (ev: any) => {
        const newLat = ev.latLng.lat();
        const newLng = ev.latLng.lng();
        const updatedPts = [...pointsRef.current];
        updatedPts[idx] = { lat: newLat, lng: newLng };
        pointsRef.current = updatedPts;

        const newGPath = updatedPts.map((pt) => ({ lat: pt.lat, lng: pt.lng }));
        if (googlePolygonRef.current) googlePolygonRef.current.setPath(newGPath);
        if (googlePolylineRef.current) googlePolylineRef.current.setPath(newGPath);

        // Update Center Area Badge
        if (googleCenterBadgeOverlayRef.current && updatedPts.length >= 3) {
          const newCentroid = calculateCentroid(updatedPts);
          googleCenterBadgeOverlayRef.current.setPosition(newCentroid);
          const areaInfo = getAreaDetails(updatedPts);
          if (areaInfo) {
            googleCenterBadgeOverlayRef.current.setContent(
              `<div style="
                background-color: rgba(15, 23, 42, 0.9);
                color: #FFFFFF;
                padding: 6px 14px;
                border-radius: 9999px;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                font-size: 12px;
                font-weight: 800;
                border: 1.5px solid rgba(16, 185, 129, 0.85);
                box-shadow: 0 4px 14px rgba(0,0,0,0.4);
                white-space: nowrap;
                display: flex;
                align-items: center;
                gap: 6px;
              ">
                <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background-color:#10B981;"></span>
                <span>${areaInfo.badgeText}</span>
              </div>`
            );
          }
        }

        // Update Edge Dimensions
        const edgeCount = isClosedRef.current ? updatedPts.length : updatedPts.length - 1;
        for (let i = 0; i < edgeCount; i++) {
          const p1 = updatedPts[i];
          const p2 = updatedPts[(i + 1) % updatedPts.length];
          const mid = { lat: (p1.lat + p2.lat) / 2, lng: (p1.lng + p2.lng) / 2 };
          const dist = getEdgeDistance(p1, p2);
          if (googleDimensionOverlaysRef.current[i]) {
            googleDimensionOverlaysRef.current[i].setPosition(mid);
            googleDimensionOverlaysRef.current[i].setContent(
              `<div style="
                background-color: rgba(255, 255, 255, 0.95);
                border: 1.5px solid #CBD5E1;
                color: #0F172A;
                font-size: 10px;
                font-weight: 800;
                padding: 2px 6px;
                border-radius: 5px;
                box-shadow: 0 1px 4px rgba(0,0,0,0.2);
                white-space: nowrap;
              ">${dist.feet} ft</div>`
            );
          }
        }
      });

      marker.addListener("dragstart", () => {
        setHistory((h) => [...h, pointsRef.current]);
        setRedoHistory([]);
      });

      marker.addListener("dragend", () => {
        setPoints([...pointsRef.current]);
      });

      marker.addListener("click", () => {
        if (idx === 0 && pointsRef.current.length >= 3 && !isClosedRef.current) {
          setIsDrawingClosed(true);
          isClosedRef.current = true;
          if (googleRubberBandRef.current) {
            googleRubberBandRef.current.setMap(null);
            googleRubberBandRef.current = null;
          }
          setCursorDistanceFt(null);
          return;
        }

        if (pointsRef.current.length > 3 && isClosedRef.current) {
          setHistory((h) => [...h, pointsRef.current]);
          setRedoHistory([]);
          const updated = pointsRef.current.filter((_, i) => i !== idx);
          pointsRef.current = updated;
          setPoints(updated);
        }
      });

      googleMarkersRef.current.push(marker);
    });

    // 3. Draw Edge Dimensions
    if (pts.length >= 2 && CustomHtmlOverlay) {
      const edgeCount = isClosedRef.current ? pts.length : pts.length - 1;
      for (let i = 0; i < edgeCount; i++) {
        const p1 = pts[i];
        const p2 = pts[(i + 1) % pts.length];
        const mid = { lat: (p1.lat + p2.lat) / 2, lng: (p1.lng + p2.lng) / 2 };
        const dist = getEdgeDistance(p1, p2);

        const dimOverlay = new CustomHtmlOverlay(
          mid,
          `<div style="
            background-color: rgba(255, 255, 255, 0.95);
            border: 1.5px solid #CBD5E1;
            color: #0F172A;
            font-size: 10px;
            font-weight: 800;
            padding: 2px 6px;
            border-radius: 5px;
            box-shadow: 0 1px 4px rgba(0,0,0,0.2);
            white-space: nowrap;
          ">${dist.feet} ft</div>`,
          "parcel-dim-label"
        );
        dimOverlay.setMap(map);
        googleDimensionOverlaysRef.current.push(dimOverlay);

        // Midpoint Handle
        if (isClosedRef.current && pts.length >= 3) {
          const midMarker = new maps.Marker({
            position: mid,
            map,
            draggable: true,
            cursor: "pointer",
            icon: createMidpointIcon(maps),
            title: language === "hi" ? "नया कोना जोड़ने के लिए क्लिक करें" : "Click or drag to add corner",
          });

          midMarker.addListener("click", () => {
            insertMidpointVertex(i, mid.lat, mid.lng);
          });

          midMarker.addListener("dragstart", () => {
            insertMidpointVertex(i, mid.lat, mid.lng);
          });

          googleMidpointMarkersRef.current.push(midMarker);
        }
      }
    }

    // 4. Draw Center Area Badge
    if (pts.length >= 3 && isClosedRef.current && CustomHtmlOverlay) {
      const centroid = calculateCentroid(pts);
      const areaInfo = getAreaDetails(pts);
      if (areaInfo) {
        const centerOverlay = new CustomHtmlOverlay(
          centroid,
          `<div style="
            background-color: rgba(15, 23, 42, 0.9);
            color: #FFFFFF;
            padding: 6px 14px;
            border-radius: 9999px;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 12px;
            font-weight: 800;
            border: 1.5px solid rgba(16, 185, 129, 0.85);
            box-shadow: 0 4px 14px rgba(0,0,0,0.4);
            white-space: nowrap;
            display: flex;
            align-items: center;
            gap: 6px;
          ">
            <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background-color:#10B981;"></span>
            <span>${areaInfo.badgeText}</span>
          </div>`,
          "parcel-center-badge"
        );
        centerOverlay.setMap(map);
        googleCenterBadgeOverlayRef.current = centerOverlay;
      }
    }
  };

  // Quick 4-Corner Plot Button (standard 2,400 sq.ft rectangle)
  const handleDropStandardRectangle = () => {
    let centerLat = 25.6152;
    let centerLng = 85.0485;

    if (googleMapRef.current) {
      const c = googleMapRef.current.getCenter();
      if (c) {
        centerLat = c.lat();
        centerLng = c.lng();
      }
    } else if (points.length > 0) {
      const c = calculateCentroid(points);
      centerLat = c.lat;
      centerLng = c.lng;
    }

    // Approx 40 ft x 60 ft rectangle (2,400 sq.ft)
    const dLat = (60 / 364000) / 2;
    const dLng = (40 / 329000) / 2;

    const rectPts: LatLngPoint[] = [
      { lat: centerLat - dLat, lng: centerLng - dLng },
      { lat: centerLat + dLat, lng: centerLng - dLng },
      { lat: centerLat + dLat, lng: centerLng + dLng },
      { lat: centerLat - dLat, lng: centerLng + dLng },
    ];

    setHistory((h) => [...h, points]);
    setRedoHistory([]);
    setPoints(rectPts);
    setIsDrawingClosed(true);
    isClosedRef.current = true;
  };

  // Finish Boundary Button
  const handleFinishBoundary = () => {
    if (points.length >= 3) {
      setIsDrawingClosed(true);
      isClosedRef.current = true;
      if (googleRubberBandRef.current) {
        googleRubberBandRef.current.setMap(null);
        googleRubberBandRef.current = null;
      }
      setCursorDistanceFt(null);
    }
  };

  // Undo Button
  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, h.length - 1));
    setRedoHistory((r) => [...r, points]);
    setPoints(previous);
    if (previous.length < 3) {
      setIsDrawingClosed(false);
      isClosedRef.current = false;
    }
  };

  // Redo Button
  const handleRedo = () => {
    if (redoHistory.length === 0) return;
    const next = redoHistory[redoHistory.length - 1];
    setRedoHistory((r) => r.slice(0, r.length - 1));
    setHistory((h) => [...h, points]);
    setPoints(next);
  };

  // Clear all points
  const handleClear = () => {
    setHistory((h) => [...h, points]);
    setRedoHistory([]);
    setPoints([]);
    setIsDrawingClosed(false);
    isClosedRef.current = false;
    if (googleRubberBandRef.current) {
      googleRubberBandRef.current.setMap(null);
      googleRubberBandRef.current = null;
    }
    setCursorDistanceFt(null);
  };

  // Center to plot / searched pin / live browser GPS
  const handleCenterToPlot = () => {
    if (googleMapRef.current && googleMapsApiRef.current && points.length > 0) {
      const maps = googleMapsApiRef.current;
      const bounds = new maps.LatLngBounds();
      points.forEach((p) => bounds.extend(new maps.LatLng(p.lat, p.lng)));
      googleMapRef.current.fitBounds(bounds, 50);
      return;
    }
    if (googleMapRef.current && lastSearchPinRef.current) {
      googleMapRef.current.panTo({
        lat: lastSearchPinRef.current.lat,
        lng: lastSearchPinRef.current.lng,
      });
      googleMapRef.current.setZoom(lastSearchPinRef.current.zoom || 18);
      return;
    }
    if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          displaySearchPin(
            latitude,
            longitude,
            language === "hi" ? "मेरी वर्तमान लोकेशन" : "Your current location",
            { zoom: 19 }
          );
        },
        () => {},
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  };

  // Zoom In / Out Handlers
  const handleZoomIn = () => {
    if (googleMapRef.current) {
      googleMapRef.current.setZoom((googleMapRef.current.getZoom() || 18) + 1);
    }
  };

  const handleZoomOut = () => {
    if (googleMapRef.current) {
      googleMapRef.current.setZoom((googleMapRef.current.getZoom() || 18) - 1);
    }
  };

  // Satellite vs Street Map Layer Switcher
  const handleToggleLayer = () => {
    const nextMode = mapLayerMode === "satellite" ? "street" : "satellite";
    setMapLayerMode(nextMode);

    if (googleMapRef.current) {
      googleMapRef.current.setMapTypeId(
        nextMode === "satellite" ? "googleHybrid" : "googleStreet"
      );
    }
  };

  // Close search dropdown when clicking outside
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const handleOutside = (event: MouseEvent) => {
      const container = searchContainerRef.current;
      if (container && typeof container.contains === "function" && !container.contains(event.target)) {
        setShowSuggestions(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Show prominent searched location marker pin on the map
  const displaySearchPin = (
    lat: number,
    lng: number,
    label: string,
    opts?: { zoom?: number; viewport?: GeocodeResult["viewport"]; pincode?: string }
  ) => {
    const targetZoom = opts?.zoom || 18;
    lastSearchPinRef.current = { lat, lng, zoom: targetZoom };
    setSelectedPlaceMeta({ label, pincode: opts?.pincode, lat, lng });

    if (googleMapRef.current && googleMapsApiRef.current) {
      const map = googleMapRef.current;
      const maps = googleMapsApiRef.current;
      const CustomHtmlOverlay = customHtmlOverlayRef.current;

      if (googleSearchMarkerRef.current) {
        googleSearchMarkerRef.current.setMap(null);
        googleSearchMarkerRef.current = null;
      }
      if (googleSearchOverlayRef.current) {
        googleSearchOverlayRef.current.setMap(null);
        googleSearchOverlayRef.current = null;
      }

      const marker = new maps.Marker({
        position: { lat, lng },
        map,
        animation: maps.Animation?.DROP,
        icon: createSearchPinIcon(maps),
        title: label,
      });
      googleSearchMarkerRef.current = marker;

      const shortLabel = label.length > 42 ? `${label.slice(0, 40)}…` : label;
      if (CustomHtmlOverlay) {
        const labelOverlay = new CustomHtmlOverlay(
          { lat, lng },
          `<div style="
            background-color: rgba(20, 38, 62, 0.95);
            color: #FFFFFF;
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: 11px;
            font-weight: 800;
            padding: 5px 10px;
            border-radius: 8px;
            border: 1px solid rgba(252, 198, 28, 0.5);
            box-shadow: 0 6px 16px rgba(0,0,0,0.35);
            white-space: nowrap;
            margin-bottom: 58px;
            letter-spacing: 0.2px;
          ">${escapeHtmlText(shortLabel)}</div>`,
          "search-pin-label"
        );
        labelOverlay.setMap(map);
        googleSearchOverlayRef.current = labelOverlay;
      }

      if (opts?.viewport && (opts.zoom == null || opts.zoom <= 16)) {
        const bounds = new maps.LatLngBounds(
          { lat: opts.viewport.south, lng: opts.viewport.west },
          { lat: opts.viewport.north, lng: opts.viewport.east }
        );
        map.fitBounds(bounds, 48);
      } else {
        map.panTo({ lat, lng });
        map.setZoom(targetZoom);
      }
    }
  };

  // Auto-suggest via Google Maps Places + Pincode + Landmarks + Districts + OSM fallback
  const handleSearchChange = (text: string) => {
    setSearchLocation(text);
    setSearchError(null);
    setHighlightedIndex(-1);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();

    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setIsSuggesting(false);
      return;
    }

    // Direct GPS coordinates offer instant one-tap jump
    const gps = parseGpsQuery(trimmed);
    if (gps) {
      setSuggestions([
        {
          id: `gps:${gps.lat},${gps.lng}`,
          kind: "address",
          source: "google",
          mainText: `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`,
          secondaryText: language === "hi" ? "इन GPS निर्देशांकों पर जाएं" : "Jump directly to GPS coordinates",
          fullLabel: `GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`,
          state: "India",
          lat: gps.lat,
          lng: gps.lng,
          zoom: 19,
          availableCount: 0,
          availabilityScope: "map",
        },
      ]);
      setShowSuggestions(true);
      setIsSuggesting(false);
      return;
    }

    setIsSuggesting(true);
    setShowSuggestions(true);
    searchTimeoutRef.current = setTimeout(async () => {
      const controller = new AbortController();
      searchAbortRef.current = controller;
      try {
        const results = await fetchAddressAvailability(trimmed, {
          includeGooglePlaces: true,
          signal: controller.signal,
          onPartial: (partial) => {
            if (controller.signal.aborted || !isMountedRef.current || partial.length === 0) return;
            setSuggestions(partial);
            setShowSuggestions(true);
          },
        });
        if (controller.signal.aborted || !isMountedRef.current) return;

        // If user typed a 6-digit Indian pincode and no exact pincode row came back, keep a clean pin action ready
        if (/^\d{6}$/.test(trimmed) && !results.some((r) => r.pincode === trimmed || r.mainText === trimmed)) {
          const pinCandidate: AddressCandidate = {
            id: `pincode:${trimmed}`,
            kind: "pincode",
            source: "google",
            mainText: trimmed,
            secondaryText:
              language === "hi"
                ? "भारत पिनकोड · Google Maps पर खोजें"
                : "India PIN Code · Search on Google Maps",
            fullLabel: `PIN ${trimmed}, India`,
            state: "India",
            pincode: trimmed,
            lat: 0,
            lng: 0,
            zoom: 15,
            availableCount: 0,
            availabilityScope: "map",
          };
          setSuggestions([pinCandidate, ...results].slice(0, 8));
        } else {
          setSuggestions(results);
        }
        setShowSuggestions(true);
      } catch {
        if (!controller.signal.aborted && isMountedRef.current) {
          setSuggestions([]);
          setShowSuggestions(true);
        }
      } finally {
        if (!controller.signal.aborted && isMountedRef.current) setIsSuggesting(false);
      }
    }, 160);
  };

  // When a user selects a suggestion from the dropdown
  const handleSelectSuggestion = async (item: AddressCandidate) => {
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();
    if (submitAbortRef.current) submitAbortRef.current.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;
    const reqId = ++searchReqIdRef.current;
    const isActive = () =>
      isMountedRef.current && reqId === searchReqIdRef.current && !controller.signal.aborted;

    setSearchLocation(item.fullLabel || item.mainText);
    setShowSuggestions(false);
    setIsSuggesting(false);
    setHighlightedIndex(-1);
    setSearchError(null);
    setIsSearching(true);

    const zoomForKind = (kind?: AddressCandidate["kind"], id?: string) => {
      if (id?.startsWith("gps:")) return 19;
      if (kind === "pincode") return 15;
      if (kind === "district" || kind === "state") return 12;
      return 18;
    };

    try {
      if (item.id.startsWith("gps:") && hasValidCoords(item)) {
        displaySearchPin(item.lat, item.lng, item.fullLabel, { zoom: 19 });
        return;
      }

      if (item.id.startsWith("pincode:") && item.pincode) {
        const resolvedPin = await ensureCandidateCoordinates(item, controller.signal);
        if (!isActive()) return;
        if (hasValidCoords(resolvedPin)) {
          displaySearchPin(
            resolvedPin.lat,
            resolvedPin.lng,
            resolvedPin.fullLabel || `PIN ${item.pincode}`,
            { zoom: 15, pincode: resolvedPin.pincode || item.pincode }
          );
          return;
        }
        const pinGeo = await geocodeAddress(item.pincode);
        if (!isActive()) return;
        if (pinGeo) {
          displaySearchPin(pinGeo.lat, pinGeo.lng, pinGeo.formattedAddress || `PIN ${item.pincode}`, {
            zoom: 15,
            viewport: pinGeo.viewport,
            pincode: pinGeo.pincode || item.pincode,
          });
          return;
        }
      }

      if (item.placeId) {
        const resolvedPlace = await ensureCandidateCoordinates(item, controller.signal);
        if (!isActive()) return;
        if (hasValidCoords(resolvedPlace)) {
          displaySearchPin(
            resolvedPlace.lat,
            resolvedPlace.lng,
            resolvedPlace.fullLabel || resolvedPlace.mainText,
            {
              zoom: zoomForKind(resolvedPlace.kind, resolvedPlace.id),
              pincode: resolvedPlace.pincode || item.pincode,
            }
          );
          return;
        }
        const sdkGeo = await geocodePlaceId(item.placeId);
        if (!isActive()) return;
        if (sdkGeo) {
          displaySearchPin(sdkGeo.lat, sdkGeo.lng, sdkGeo.formattedAddress || item.fullLabel, {
            zoom:
              sdkGeo.locationType === "pincode"
                ? 15
                : sdkGeo.locationType === "district"
                  ? 12
                  : 18,
            viewport: sdkGeo.viewport,
            pincode: sdkGeo.pincode || item.pincode,
          });
          return;
        }
      }

      if (hasValidCoords(item)) {
        displaySearchPin(item.lat, item.lng, item.fullLabel || item.mainText, {
          zoom: zoomForKind(item.kind, item.id),
          pincode: item.pincode,
        });
        return;
      }

      const resolved = await ensureCandidateCoordinates(item, controller.signal);
      if (!isActive()) return;
      if (hasValidCoords(resolved)) {
        displaySearchPin(resolved.lat, resolved.lng, resolved.fullLabel || resolved.mainText, {
          zoom: zoomForKind(resolved.kind, resolved.id),
          pincode: resolved.pincode,
        });
        return;
      }

      const addrGeocoded = await geocodeAddress(item.fullLabel || item.mainText);
      if (!isActive()) return;
      if (addrGeocoded) {
        displaySearchPin(
          addrGeocoded.lat,
          addrGeocoded.lng,
          addrGeocoded.formattedAddress || item.fullLabel,
          {
            zoom:
              addrGeocoded.locationType === "pincode"
                ? 15
                : addrGeocoded.locationType === "district"
                  ? 12
                  : 18,
            viewport: addrGeocoded.viewport,
            pincode: addrGeocoded.pincode || item.pincode,
          }
        );
        return;
      }

      setSearchError(
        language === "hi"
          ? "इस पते की सटीक लोकेशन नहीं मिली। पिनकोड या GPS आज़माएं।"
          : "Could not pinpoint that address. Try adding a landmark, pincode, or GPS coordinates."
      );
    } catch (e) {
      if (!isActive()) return;
      console.warn("Geocoding failed for suggestion:", e);
      setSearchError(
        language === "hi"
          ? "लोकेशन खोजने में समस्या आई। कृपया पुनः प्रयास करें।"
          : "Unable to resolve this location right now. Please try again."
      );
    } finally {
      if (isActive()) setIsSearching(false);
    }
  };

  // Search Location Dispatcher (GPS → Address Availability/REST → Google SDK Geocoder → Nominatim with timeout)
  const handleSearchSubmit = async () => {
    const rawQuery = searchLocation.trim();
    if (!rawQuery) return;
    setSearchError(null);

    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (searchAbortRef.current) searchAbortRef.current.abort();

    // If user highlighted a suggestion via keyboard arrows, pick it
    if (showSuggestions && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
      await handleSelectSuggestion(suggestions[highlightedIndex]);
      return;
    }

    setShowSuggestions(false);
    setIsSuggesting(false);
    setHighlightedIndex(-1);

    // 1. Direct GPS coordinates: "lat, lng"
    const gps = parseGpsQuery(rawQuery);
    if (gps) {
      if (submitAbortRef.current) submitAbortRef.current.abort();
      searchReqIdRef.current++;
      displaySearchPin(gps.lat, gps.lng, `GPS: ${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}`, {
        zoom: 19,
      });
      return;
    }

    if (submitAbortRef.current) submitAbortRef.current.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;
    const reqId = ++searchReqIdRef.current;
    const isActive = () =>
      isMountedRef.current && reqId === searchReqIdRef.current && !controller.signal.aborted;

    const isPincode = /^\d{6}$/.test(rawQuery);
    setIsSearching(true);
    try {
      // 2. Multi-source Address Availability (Places V1 REST + Gazetteer + Photon + Nominatim) — fast & never waits 15s for SDK load
      const candidates = await fetchAddressAvailability(rawQuery, {
        includeGooglePlaces: true,
        signal: controller.signal,
      });
      if (!isActive()) return;
      if (candidates[0]) {
        const resolved = await ensureCandidateCoordinates(candidates[0], controller.signal);
        if (!isActive()) return;
        if (hasValidCoords(resolved)) {
          displaySearchPin(
            resolved.lat,
            resolved.lng,
            resolved.fullLabel || resolved.mainText,
            {
              zoom:
                resolved.kind === "pincode" || isPincode
                  ? 15
                  : resolved.kind === "district" || resolved.kind === "state"
                    ? 12
                    : 18,
              pincode: resolved.pincode || (isPincode ? rawQuery : undefined),
            }
          );
          return;
        }
      }

      // 3. Google Maps SDK Geocoder & Places Text Search (handles full addresses, landmarks, buildings, pincodes)
      const googleRes = await geocodeAddress(rawQuery);
      if (!isActive()) return;
      if (googleRes) {
        displaySearchPin(
          googleRes.lat,
          googleRes.lng,
          googleRes.formattedAddress || rawQuery,
          {
            zoom:
              isPincode || googleRes.locationType === "pincode"
                ? 15
                : googleRes.locationType === "district"
                  ? 12
                  : 18,
            viewport: googleRes.viewport,
            pincode: googleRes.pincode || (isPincode ? rawQuery : undefined),
          }
        );
        return;
      }

      // 4. OpenStreetMap Nominatim Geocoder (supports Indian postal codes directly, bounded by timeout)
      const nomController = new AbortController();
      const nomTimeout = setTimeout(() => nomController.abort(), 5000);
      const onParentAbort = () => nomController.abort();
      controller.signal.addEventListener("abort", onParentAbort, { once: true });
      try {
        const nominatimUrl = isPincode
          ? `https://nominatim.openstreetmap.org/search?format=jsonv2&postalcode=${encodeURIComponent(rawQuery)}&countrycodes=in&addressdetails=1&limit=1`
          : `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(rawQuery)}&countrycodes=in&addressdetails=1&limit=1`;
        const res = await fetch(nominatimUrl, {
          signal: nomController.signal,
          headers: { Accept: "application/json" },
        });
        if (res.ok) {
          const data = await res.json();
          if (!isActive()) return;
          if (Array.isArray(data) && data[0]) {
            const lat = parseFloat(data[0].lat);
            const lon = parseFloat(data[0].lon);
            if (Number.isFinite(lat) && Number.isFinite(lon)) {
              const postcode = data[0].address?.postcode || (isPincode ? rawQuery : undefined);
              displaySearchPin(lat, lon, data[0].display_name || rawQuery, {
                zoom: isPincode ? 15 : 17,
                pincode: postcode,
              });
              return;
            }
          }
        }
      } catch {
        // Fall through to clean not-found message when optional fallback times out
      } finally {
        clearTimeout(nomTimeout);
        controller.signal.removeEventListener("abort", onParentAbort);
      }

      if (!isActive()) return;
      setSearchError(
        language === "hi"
          ? "कोई सटीक स्थान नहीं मिला। पूरा पता, पिनकोड (जैसे 801503) या GPS लिखें।"
          : "No exact match found. Try a full address, 6-digit pincode (e.g. 801503), or GPS coordinates."
      );
    } catch (err) {
      if (!isActive()) return;
      console.warn("Location search error:", err);
      setSearchError(
        language === "hi"
          ? "खोज के दौरान नेटवर्क समस्या आई। कृपया पुनः प्रयास करें।"
          : "Network issue while searching. Please try again."
      );
    } finally {
      if (isActive()) setIsSearching(false);
    }
  };

  // Keyboard navigation inside search input (Arrow keys, Enter, Escape)
  const handleSearchKeyPress = (e: any) => {
    const key = e?.nativeEvent?.key || e?.key;
    if (!showSuggestions || suggestions.length === 0) return;
    if (key === "ArrowDown") {
      e.preventDefault?.();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (key === "ArrowUp") {
      e.preventDefault?.();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (key === "Escape") {
      setShowSuggestions(false);
      setHighlightedIndex(-1);
    }
  };

  // Helper guidance text for bottom pill
  const getGuidanceText = () => {
    if (points.length === 0) {
      return t(language, "plot_hint_0") || "Tap anywhere on the map to place 1st boundary corner";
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

  // Keyboard Shortcuts (ignore text fields; never wipe a drawn plot on Escape)
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      const isTyping = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable;

      if (e.key === "Escape") {
        if (showSuggestions) setShowSuggestions(false);
        else if (showGuideHUD) setShowGuideHUD(false);
        return;
      }
      if (isTyping) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      } else if (e.key === "Enter" && points.length >= 3 && !isDrawingClosed) {
        handleFinishBoundary();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  });

  // ================= INITIALIZE GOOGLE MAPS =================
  const initGoogleMap = useCallback(() => {
    if (Platform.OS !== "web" || typeof window === "undefined" || !mapContainerRef.current) return;
    setMapEngine("loading");

    loadGoogleMaps()
      .then((maps) => {
        if (!mapContainerRef.current) return;

        googleMapsApiRef.current = maps;
        customHtmlOverlayRef.current = getCustomHtmlOverlayClass(maps);

        const centroid = calculateCentroid(pointsRef.current);

        const map = new maps.Map(mapContainerRef.current, {
          center: { lat: centroid.lat, lng: centroid.lng },
          zoom: 18,
          tilt: 0,
          disableDefaultUI: true,
          scaleControl: true,
          gestureHandling: "greedy",
        });

        // Register custom Google Hybrid Satellite & Street ImageMapTypes (Direct Google Satellite Servers without billing watermark)
        const googleHybridTiles = new maps.ImageMapType({
          getTileUrl: (coord: any, zoom: number) => {
            const sub = Math.abs((coord.x + coord.y) % 4);
            return `https://mt${sub}.google.com/vt/lyrs=y&x=${coord.x}&y=${coord.y}&z=${zoom}`;
          },
          tileSize: new maps.Size(256, 256),
          maxZoom: 20,
          name: "Google Satellite",
        });

        const googleStreetTiles = new maps.ImageMapType({
          getTileUrl: (coord: any, zoom: number) => {
            const sub = Math.abs((coord.x + coord.y) % 4);
            return `https://mt${sub}.google.com/vt/lyrs=m&x=${coord.x}&y=${coord.y}&z=${zoom}`;
          },
          tileSize: new maps.Size(256, 256),
          maxZoom: 20,
          name: "Google Street",
        });

        map.mapTypes.set("googleHybrid", googleHybridTiles);
        map.mapTypes.set("googleStreet", googleStreetTiles);
        map.setMapTypeId(mapLayerMode === "satellite" ? "googleHybrid" : "googleStreet");

        googleMapRef.current = map;
        setMapEngine("google");

        map.addListener("tilesloaded", () => {
          const errorAnchors = document.querySelectorAll<HTMLElement>(
            'a[href*="error-messages"], a[href*="developers.google.com/maps"], .dismissButton'
          );
          errorAnchors.forEach((el) => {
            let curr: HTMLElement | null = el as HTMLElement;
            while (
              curr &&
              curr.parentElement &&
              !curr.parentElement.classList.contains("gm-style") &&
              curr.parentElement !== mapContainerRef.current &&
              curr !== document.body
            ) {
              curr = curr.parentElement;
            }
            if (curr && curr !== document.body) {
              curr.remove();
            }
          });
        });

        // Map Click to Add New Boundary Point
        map.addListener("click", (e: any) => {
          if (isClosedRef.current && pointsRef.current.length >= 3) return;

          const newPt: LatLngPoint = { lat: e.latLng.lat(), lng: e.latLng.lng() };
          const previous = pointsRef.current;

          // Clicking near the first vertex closes an existing polygon
          if (previous.length >= 3 && getEdgeDistance(previous[0], newPt).feet < 30) {
            setIsDrawingClosed(true);
            isClosedRef.current = true;
            if (googleRubberBandRef.current) {
              googleRubberBandRef.current.setMap(null);
              googleRubberBandRef.current = null;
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
        map.addListener("mousemove", (e: any) => {
          const curPts = pointsRef.current;
          if (curPts.length > 0 && !isClosedRef.current) {
            const lastPt = curPts[curPts.length - 1];
            const mousePt = { lat: e.latLng.lat(), lng: e.latLng.lng() };

            if (!googleRubberBandRef.current) {
              googleRubberBandRef.current = new maps.Polyline({
                path: [lastPt, mousePt],
                strokeColor: "#10B981",
                strokeWeight: 2,
                strokeOpacity: 0.85,
                map,
                clickable: false,
              });
            } else {
              googleRubberBandRef.current.setPath([lastPt, mousePt]);
            }

            const dist = getEdgeDistance(lastPt, mousePt);
            setCursorDistanceFt(dist.feet);
          } else if (googleRubberBandRef.current) {
            googleRubberBandRef.current.setMap(null);
            googleRubberBandRef.current = null;
            setCursorDistanceFt(null);
          }
        });

        map.addListener("mouseout", () => {
          if (googleRubberBandRef.current) {
            googleRubberBandRef.current.setMap(null);
            googleRubberBandRef.current = null;
          }
          setCursorDistanceFt(null);
        });

        map.addListener("dblclick", () => {
          if (pointsRef.current.length >= 3) {
            setIsDrawingClosed(true);
            isClosedRef.current = true;
            if (googleRubberBandRef.current) {
              googleRubberBandRef.current.setMap(null);
              googleRubberBandRef.current = null;
            }
            setCursorDistanceFt(null);
          }
        });

        renderGoogleParcel(pointsRef.current);
      })
      .catch((err) => {
        console.error("Google Maps failed to load:", err);
        setMapEngine("error");
      });
  }, [mapLayerMode]);

  useEffect(() => {
    initGoogleMap();
    return () => {
      if (googleRubberBandRef.current) {
        googleRubberBandRef.current.setMap(null);
      }
      if (googlePolygonRef.current) {
        googlePolygonRef.current.setMap(null);
      }
      if (googlePolylineRef.current) {
        googlePolylineRef.current.setMap(null);
      }
    };
  }, []);

  // Sync Google Maps parcel changes whenever points, status, or language updates
  useEffect(() => {
    if (googleMapRef.current) {
      renderGoogleParcel(points);
    }
  }, [points, isDrawingClosed, language]);

  const areaDetails = getAreaDetails(points);

  return (
    <View style={styles.workspaceContainer}>
      {/* ================= UNIFIED TOP TOOLBAR (NO OVERLAP / FULL SEARCH WIDTH) ================= */}
      <View style={styles.mapTopBar}>
        {/* Full-Width Google Maps Address & Pincode Search Bar */}
        <View style={styles.mapSearchContainer} ref={searchContainerRef}>
          <View
            style={[
              styles.mapSearchBox,
              isSearchFocused && styles.mapSearchBoxFocused,
              Boolean(searchError) && styles.mapSearchBoxError,
            ]}
          >
            <View
              style={[
                styles.searchIconBadge,
                isSearchFocused && styles.searchIconBadgeFocused,
              ]}
            >
              <MaterialIcons name="search" size={18} color="#14263E" />
            </View>
            <TextInput
              style={styles.mapSearchInput}
              placeholder={
                language === "hi"
                  ? "पता, पिनकोड (801503), गांव या GPS (25.61, 85.14) खोजें..."
                  : "Search address, pincode (801503), landmark, or GPS..."
              }
              placeholderTextColor="#7A8699"
              value={searchLocation}
              onChangeText={handleSearchChange}
              onSubmitEditing={handleSearchSubmit}
              onFocus={() => {
                setIsSearchFocused(true);
                if (suggestions.length > 0) setShowSuggestions(true);
              }}
              onBlur={() => setIsSearchFocused(false)}
              onKeyPress={handleSearchKeyPress}
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
            />
            {searchLocation.length > 0 && (
              <TouchableOpacity
                onPress={() => {
                  if (searchAbortRef.current) searchAbortRef.current.abort();
                  if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
                  setSearchLocation("");
                  setSuggestions([]);
                  setShowSuggestions(false);
                  setIsSuggesting(false);
                  setHighlightedIndex(-1);
                  setSearchError(null);
                }}
                activeOpacity={0.7}
                style={styles.searchClearBtn}
                accessibilityLabel="Clear search"
              >
                <MaterialIcons name="close" size={15} color="#64748B" />
              </TouchableOpacity>
            )}
            <View style={styles.searchBtnDivider} />
            <TouchableOpacity
              onPress={handleSearchSubmit}
              activeOpacity={0.85}
              style={styles.searchSubmitBtn}
              {...(Platform.OS === "web"
                ? ({ className: "malikse-mp-search-btn", title: "Search Google Maps" } as any)
                : {})}
              disabled={isSearching}
              accessibilityLabel="Search map location"
            >
              {isSearching ? (
                <ActivityIndicator size="small" color="#FCC61C" />
              ) : (
                <>
                  <MaterialIcons name="arrow-forward" size={16} color="#FCC61C" />
                </>
              )}
            </TouchableOpacity>
          </View>

          {/* Live Google Places, Pincode & GPS Autocomplete Dropdown */}
          {showSuggestions && searchLocation.trim().length >= 2 && (
            <View style={styles.suggestionsDropdown}>
              {isSuggesting && suggestions.length === 0 ? (
                <View style={styles.suggestionLoadingRow}>
                  <ActivityIndicator size="small" color="#14263E" />
                  <Text style={styles.suggestionLoadingText}>
                    {language === "hi"
                      ? "Google Maps पर खोजा जा रहा है..."
                      : "Searching Google Maps..."}
                  </Text>
                </View>
              ) : suggestions.length === 0 ? (
                <View style={styles.suggestionLoadingRow}>
                  <MaterialIcons name="location-off" size={16} color="#64748B" />
                  <Text style={styles.suggestionLoadingText}>
                    {language === "hi"
                      ? "कोई सुझाव नहीं मिला। Enter दबाकर खोजें या पिनकोड/GPS लिखें।"
                      : "No suggestions yet. Press Enter to search or try a pincode/GPS."}
                  </Text>
                </View>
              ) : (
                <ScrollView style={{ maxHeight: 280 }} keyboardShouldPersistTaps="handled">
                  {suggestions.map((item, idx) => {
                    const isGps = item.id.startsWith("gps:");
                    const isPincode = item.kind === "pincode" || item.id.startsWith("pincode:");
                    const isDistrict = item.kind === "district" || item.kind === "state";
                    const isActive = idx === highlightedIndex;
                    const parts = splitMatchHighlight(item.mainText, searchLocation);
                    const badgeLabel = isGps
                      ? "GPS"
                      : isPincode
                        ? "PIN"
                        : isDistrict
                          ? language === "hi"
                            ? "ज़िला"
                            : "City"
                          : item.source === "google"
                            ? "Google"
                            : item.source === "osm"
                              ? "Map"
                              : "";
                    const iconName = isGps
                      ? "my-location"
                      : isPincode
                        ? "markunread-mailbox"
                        : isDistrict
                          ? "location-city"
                          : "place";

                    return (
                      <TouchableOpacity
                        key={`${item.id}-${idx}`}
                        style={[
                          styles.suggestionRow,
                          isActive && styles.suggestionRowActive,
                          idx === suggestions.length - 1 && { borderBottomWidth: 0 },
                        ]}
                        onPress={() => handleSelectSuggestion(item)}
                        activeOpacity={0.7}
                        {...(Platform.OS === "web"
                          ? ({ className: "malikse-mp-suggestion" } as any)
                          : {})}
                      >
                        <View
                          style={[
                            styles.suggestionIconWrap,
                            isPincode && styles.suggestionIconPin,
                            isGps && styles.suggestionIconGps,
                            isDistrict && styles.suggestionIconDistrict,
                          ]}
                        >
                          <MaterialIcons
                            name={iconName as any}
                            size={16}
                            color={
                              isPincode
                                ? "#926000"
                                : isGps
                                  ? "#0B8A3E"
                                  : isDistrict
                                    ? "#14263E"
                                    : "#1D4ED8"
                            }
                          />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.suggestionLabel} numberOfLines={1}>
                            {parts.map((p, pIdx) => (
                              <Text
                                key={pIdx}
                                style={p.matched ? styles.suggestionMatchHighlight : undefined}
                              >
                                {p.text}
                              </Text>
                            ))}
                          </Text>
                          {Boolean(item.secondaryText) && (
                            <Text style={styles.suggestionSub} numberOfLines={1}>
                              {item.secondaryText}
                            </Text>
                          )}
                        </View>
                        {Boolean(badgeLabel) && (
                          <View
                            style={[
                              styles.suggestionBadge,
                              isPincode && styles.suggestionBadgePin,
                              isGps && styles.suggestionBadgeGps,
                            ]}
                          >
                            <Text
                              style={[
                                styles.suggestionBadgeText,
                                isPincode && styles.suggestionBadgeTextPin,
                                isGps && styles.suggestionBadgeTextGps,
                              ]}
                            >
                              {badgeLabel}
                            </Text>
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              )}
              <View style={styles.suggestionsFooter}>
                <MaterialIcons name="verified-user" size={11} color="#94A3B8" />
                <Text style={styles.suggestionsFooterText}>
                  {language === "hi"
                    ? "पता, पिनकोड, लैंडमार्क और GPS • Google Maps खोज"
                    : "Address, Pincode, Landmark & GPS • Powered by Google Maps"}
                </Text>
                {isSuggesting && suggestions.length > 0 && (
                  <ActivityIndicator size="small" color="#64748B" style={{ marginLeft: "auto" }} />
                )}
              </View>
            </View>
          )}
        </View>

        {/* Enhanced Top-Right Drawing Actions Toolbar */}
        <View style={styles.mapDrawingToolbar}>
          <TouchableOpacity
            style={styles.quickPresetBtn}
            onPress={handleDropStandardRectangle}
            activeOpacity={0.85}
            accessibilityLabel="Drop Standard Plot"
            {...(Platform.OS === "web"
              ? ({
                  className: "malikse-mp-quick-btn",
                  title: "Drop a starter rectangle boundary you can drag & resize",
                } as any)
              : {})}
          >
            <MaterialIcons name="crop-free" size={16} color="#14263E" />
            <Text style={styles.quickPresetBtnText}>
              {language === "hi" ? "त्वरित प्लॉट" : "Quick Plot"}
            </Text>
          </TouchableOpacity>

          {points.length >= 3 && !isDrawingClosed && (
            <TouchableOpacity
              style={styles.finishShapeBtn}
              onPress={handleFinishBoundary}
              activeOpacity={0.85}
              accessibilityLabel="Complete boundary"
              {...(Platform.OS === "web"
                ? ({ title: "Close and finish the property boundary (Enter)" } as any)
                : {})}
            >
              <MaterialIcons name="check-circle" size={15} color="#FFFFFF" />
              <Text style={styles.finishShapeBtnText}>
                {language === "hi" ? "पूरा करें" : "Finish"}
              </Text>
            </TouchableOpacity>
          )}

          {/* Recessed Undo / Redo / Clear Control Track */}
          <View style={styles.editToolsTrack}>
            <TouchableOpacity
              style={[styles.toolBtn, history.length === 0 && styles.toolBtnDisabled]}
              onPress={handleUndo}
              disabled={history.length === 0}
              activeOpacity={0.7}
              accessibilityLabel="Undo"
              {...(Platform.OS === "web"
                ? ({
                    className: "malikse-mp-tool-btn",
                    title: "Undo last point (Ctrl+Z)",
                    "aria-disabled": history.length === 0,
                  } as any)
                : {})}
            >
              <FontAwesome5
                name="undo-alt"
                size={13}
                color={history.length === 0 ? "#94A3B8" : "#14263E"}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.toolBtn, redoHistory.length === 0 && styles.toolBtnDisabled]}
              onPress={handleRedo}
              disabled={redoHistory.length === 0}
              activeOpacity={0.7}
              accessibilityLabel="Redo"
              {...(Platform.OS === "web"
                ? ({
                    className: "malikse-mp-tool-btn",
                    title: "Redo (Ctrl+Y)",
                    "aria-disabled": redoHistory.length === 0,
                  } as any)
                : {})}
            >
              <FontAwesome5
                name="redo-alt"
                size={13}
                color={redoHistory.length === 0 ? "#94A3B8" : "#14263E"}
              />
            </TouchableOpacity>

            <View style={styles.trackMiniDivider} />

            <TouchableOpacity
              style={[styles.clearToolBtn, points.length === 0 && styles.toolBtnDisabled]}
              onPress={handleClear}
              disabled={points.length === 0}
              activeOpacity={0.7}
              accessibilityLabel="Clear Boundary"
              {...(Platform.OS === "web"
                ? ({
                    className: "malikse-mp-clear-btn",
                    title: "Clear all boundary points",
                    "aria-disabled": points.length === 0,
                  } as any)
                : {})}
            >
              <FontAwesome5
                name="trash-alt"
                size={13}
                color={points.length === 0 ? "#94A3B8" : "#DC2626"}
              />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.guideToggleBtn, showGuideHUD && styles.guideToggleBtnActive]}
            onPress={() => setShowGuideHUD((prev) => !prev)}
            activeOpacity={0.85}
            accessibilityLabel="Toggle drawing guide"
            {...(Platform.OS === "web"
              ? ({
                  className: "malikse-mp-guide-btn",
                  title: "Show / hide drawing instructions",
                } as any)
              : {})}
          >
            <MaterialIcons
              name={showGuideHUD ? "help" : "help-outline"}
              size={16}
              color="#14263E"
            />
            <Text
              style={[
                styles.guideToggleBtnText,
                showGuideHUD && styles.guideToggleBtnTextActive,
              ]}
            >
              {language === "hi" ? "गाइड" : "Guide"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Inline feedback bar for search error or pinned address */}
      {(searchError || selectedPlaceMeta) && (
        <View style={styles.searchMetaRow}>
          {searchError ? (
            <View style={styles.searchErrorChip}>
              <MaterialIcons name="info-outline" size={14} color="#B45309" />
              <Text style={styles.searchErrorText} numberOfLines={2}>
                {searchError}
              </Text>
              <TouchableOpacity
                onPress={() => setSearchError(null)}
                style={{ padding: 2 }}
                accessibilityLabel="Dismiss search message"
              >
                <MaterialIcons name="close" size={13} color="#B45309" />
              </TouchableOpacity>
            </View>
          ) : selectedPlaceMeta ? (
            <View style={styles.pinnedPlaceChip}>
              <MaterialIcons name="place" size={14} color="#0B8A3E" />
              <Text style={styles.pinnedPlaceText} numberOfLines={1}>
                {selectedPlaceMeta.label}
              </Text>
              {Boolean(selectedPlaceMeta.pincode) && (
                <View style={styles.pinnedPinBadge}>
                  <Text style={styles.pinnedPinBadgeText}>PIN {selectedPlaceMeta.pincode}</Text>
                </View>
              )}
              <Text style={styles.pinnedCoordsText}>
                {selectedPlaceMeta.lat.toFixed(5)}, {selectedPlaceMeta.lng.toFixed(5)}
              </Text>
              <TouchableOpacity
                onPress={() => setSelectedPlaceMeta(null)}
                style={{ padding: 2 }}
                accessibilityLabel="Hide pinned address"
              >
                <MaterialIcons name="close" size={13} color="#64748B" />
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      )}

      {/* ================= CLEAN UNOBSTRUCTED SATELLITE MAP CANVAS ================= */}
      <View style={styles.mapCanvasCard}>
        {/* Real Google Maps DOM Container */}
        {Platform.OS === "web" ? (
          <div
            ref={mapContainerRef as any}
            style={{
              width: "100%",
              height: "100%",
              position: "absolute",
              top: 0,
              left: 0,
              backgroundColor: "#0A2540",
            }}
          />
        ) : (
          <View style={styles.fallbackBox}>
            <ActivityIndicator size="large" color="#FCC61C" />
            <Text style={{ marginTop: 12, color: "#64748B" }}>Loading Interactive Map...</Text>
          </View>
        )}

        {/* Loading Indicator while Google Maps initializes */}
        {mapEngine === "loading" && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="large" color="#FCC61C" />
            <Text style={styles.loadingOverlayText}>
              {language === "hi" ? "गूगल मैप्स लोड हो रहा है..." : "Loading Google Maps..."}
            </Text>
          </View>
        )}

        {/* Error Overlay with Retry button */}
        {mapEngine === "error" && (
          <View style={styles.loadingOverlay}>
            <MaterialIcons name="error-outline" size={40} color="#EF4444" />
            <Text style={styles.errorOverlayTitle}>
              {language === "hi" ? "गूगल मैप्स लोड करने में असमर्थ" : "Unable to Load Google Maps"}
            </Text>
            <Text style={styles.errorOverlayDesc}>
              {language === "hi"
                ? "कृपया अपना इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।"
                : "Please check your network connection and retry."}
            </Text>
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={initGoogleMap}
              activeOpacity={0.8}
            >
              <MaterialIcons name="refresh" size={16} color="#14263E" />
              <Text style={styles.retryBtnText}>
                {language === "hi" ? "पुनः प्रयास करें" : "Retry Loading Google Maps"}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* OVERLAY: Top-Left Navigation & Zoom Controls (cleanly spaced, no search collision) */}
        <View style={styles.mapLeftControls}>
          <TouchableOpacity
            style={styles.standaloneIconBtn}
            onPress={handleCenterToPlot}
            activeOpacity={0.85}
            accessibilityLabel="Center on property boundary"
          >
            <MaterialIcons name="my-location" size={19} color="#14263E" />
          </TouchableOpacity>

          <View style={styles.zoomGroup}>
            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={handleZoomIn}
              activeOpacity={0.85}
              accessibilityLabel="Zoom in"
            >
              <MaterialIcons name="add" size={20} color="#14263E" />
            </TouchableOpacity>
            <View style={styles.zoomDivider} />
            <TouchableOpacity
              style={styles.zoomBtn}
              onPress={handleZoomOut}
              activeOpacity={0.85}
              accessibilityLabel="Zoom out"
            >
              <MaterialIcons name="remove" size={20} color="#14263E" />
            </TouchableOpacity>
          </View>
        </View>

        {/* OVERLAY: Optional Compact Drawing Guide Popover (closed by default) */}
        {showGuideHUD && (
          <View style={styles.hudCard}>
            <View style={styles.hudHeader}>
              <View style={styles.hudHeaderTitleRow}>
                <View style={styles.hudIconBadge}>
                  <MaterialIcons name="map" size={15} color="#14263E" />
                </View>
                <Text style={styles.hudTitle}>
                  {language === "hi" ? "सीमा कैसे बनाएं" : "How to Draw Boundary"}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.hudCloseBtn}
                onPress={() => setShowGuideHUD(false)}
                activeOpacity={0.7}
                accessibilityLabel="Close guide"
              >
                <MaterialIcons name="close" size={16} color="#64748B" />
              </TouchableOpacity>
            </View>

            <View style={styles.hudStepsContainer}>
              {[
                t(language, "draw_step_1") || "Tap anywhere on the map to add plot corners",
                t(language, "draw_step_2") || "Keep tapping around the perimeter edge",
                t(language, "draw_step_5") || "Click the 1st point or Finish to close shape",
                t(language, "draw_step_3") || "Drag corners or '+' midpoints to fine-tune",
              ].map((stepText, idx) => (
                <View key={idx} style={styles.hudStepItem}>
                  <View style={styles.hudStepNumber}>
                    <Text style={styles.hudStepNumberText}>{idx + 1}</Text>
                  </View>
                  <Text style={styles.hudStepText}>{stepText}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* OVERLAY: Bottom-Left Google Satellite vs Street Map Mode Switcher Pill */}
        <TouchableOpacity
          style={styles.mapLayerModePill}
          onPress={handleToggleLayer}
          activeOpacity={0.85}
          accessibilityLabel="Switch Google Map Layer"
        >
          <MaterialIcons
            name={mapLayerMode === "satellite" ? "satellite" : "map"}
            size={15}
            color="#14263E"
          />
          <Text style={styles.mapLayerModeText}>
            {mapLayerMode === "satellite"
              ? language === "hi"
                ? "सैटेलाइट"
                : "Satellite"
              : language === "hi"
              ? "मैप"
              : "Street Map"}
          </Text>
          <MaterialIcons name="swap-horiz" size={14} color="#64748B" />
        </TouchableOpacity>

        {/* OVERLAY: Properly Centered Bottom Live Guidance Pill */}
        <View style={styles.liveGuidanceWrap} pointerEvents="box-none">
          <View style={[styles.liveGuidancePill, isDrawingClosed && styles.liveGuidancePillDone]}>
            <View
              style={[
                styles.pulsingStatusDot,
                isDrawingClosed ? styles.dotGreen : styles.dotGold,
              ]}
            />
            <Text style={styles.liveGuidanceText} numberOfLines={1}>
              {getGuidanceText()}
            </Text>
            {points.length >= 3 && !isDrawingClosed && (
              <TouchableOpacity
                style={styles.inlineFinishBtn}
                onPress={handleFinishBoundary}
                activeOpacity={0.85}
              >
                <Text style={styles.inlineFinishText}>
                  {language === "hi" ? "पूरा करें" : "Close"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      {/* ================= LIVE PARCEL METRICS BAR (MALIKSE THEME) ================= */}
      <View style={styles.metricsBar}>
        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>
            {language === "hi" ? "स्थिति" : "Boundary Status"}
          </Text>
          <View style={styles.metricStatusRow}>
            <View
              style={[
                styles.hudLiveDot,
                isDrawingClosed
                  ? styles.hudLiveDotGreen
                  : points.length > 0
                  ? styles.hudLiveDotAmber
                  : styles.hudLiveDotMuted,
              ]}
            />
            <Text style={styles.metricValue}>
              {isDrawingClosed
                ? language === "hi"
                  ? `पूर्ण (${points.length} कोने)`
                  : `Closed · ${points.length} corners`
                : points.length > 0
                ? language === "hi"
                  ? `${points.length} कोने दर्ज`
                  : `Drawing · ${points.length} ${points.length === 1 ? "corner" : "corners"}`
                : language === "hi"
                ? "शुरू नहीं हुआ"
                : "Not started"}
            </Text>
          </View>
        </View>

        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>
            {language === "hi" ? "क्षेत्रफल (Sq.Ft)" : "Estimated Area (Sq.Ft)"}
          </Text>
          <Text style={styles.metricValueHighlight}>
            {points.length >= 3 && areaDetails ? areaDetails.formattedSqFt : "—"}
          </Text>
        </View>

        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>
            {language === "hi" ? "कट्ठा (बिहार)" : "Kattha (Bihar)"}
          </Text>
          <Text style={styles.metricValue}>
            {points.length >= 3 && areaDetails ? areaDetails.kattha : "—"}
          </Text>
        </View>

        <View style={styles.metricTile}>
          <Text style={styles.metricLabel}>
            {language === "hi" ? "डेसिमल" : "Decimal"}
          </Text>
          <Text style={styles.metricValue}>
            {points.length >= 3 && areaDetails ? areaDetails.decimal : "—"}
          </Text>
        </View>
      </View>

      <Text style={styles.helperFootNote}>
        {language === "hi"
          ? "टिप: प्लॉट के चारों कोनों पर टैप करें, फिर ड्रैग करके आकार ठीक करें। पूर्ववत करने के लिए Ctrl+Z दबाएं।"
          : "Tip: Tap corners around the plot, drag points or '+' midpoints to refine edges. Use Ctrl+Z to undo."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  workspaceContainer: {
    width: "100%",
    gap: 12,
    alignItems: "stretch",
  },

  /* Unified Top Toolbar above the map canvas */
  mapTopBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
    zIndex: 2500,
    position: "relative",
  },

  /* Main Map Canvas */
  mapCanvasCard: {
    width: "100%",
    minHeight: 500,
    height: 500,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    position: "relative",
    overflow: "hidden",
    backgroundColor: "#0A2540",
    ...Platform.select({
      web: {
        boxShadow: "0 10px 28px -18px rgba(10, 22, 42, 0.45)",
      },
    }),
  },
  fallbackBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    height: 500,
    backgroundColor: "#0A2540",
  },
  loadingOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(10, 37, 64, 0.85)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 3000,
    padding: 24,
    gap: 12,
  },
  loadingOverlayText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "700",
    marginTop: 8,
  },
  errorOverlayTitle: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
    textAlign: "center",
  },
  errorOverlayDesc: {
    color: "#94A3B8",
    fontSize: 13,
    fontWeight: "500",
    textAlign: "center",
    maxWidth: 320,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FCC61C",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
    marginTop: 8,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  retryBtnText: {
    color: "#14263E",
    fontSize: 13,
    fontWeight: "800",
  },

  /* Location Search Bar (inside top bar — single sleek surface, zero inner border) */
  mapSearchContainer: {
    position: "relative",
    flex: 1,
    minWidth: 280,
    zIndex: 2600,
  },
  mapSearchBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    paddingLeft: 6,
    paddingRight: 6,
    height: 48,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.14)",
    gap: 8,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 10px -2px rgba(15, 23, 42, 0.08)",
        transition: "border-color 150ms ease, box-shadow 150ms ease",
      },
    }),
  },
  mapSearchBoxFocused: {
    borderColor: "#14263E",
    ...Platform.select({
      web: {
        boxShadow:
          "0 0 0 3px rgba(252, 198, 28, 0.28), 0 8px 20px -10px rgba(20, 38, 62, 0.22)",
      },
    }),
  },
  mapSearchBoxError: {
    borderColor: "#D97706",
  },
  searchIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#F7F4EC",
    alignItems: "center",
    justifyContent: "center",
  },
  searchIconBadgeFocused: {
    backgroundColor: "#FFF1C0",
  },
  mapSearchInput: {
    flex: 1,
    minWidth: 0,
    height: "100%",
    fontSize: 13.5,
    color: "#14263E",
    fontWeight: "600",
    paddingVertical: 0,
    paddingHorizontal: 2,
    borderWidth: 0,
    backgroundColor: "transparent",
    ...Platform.select({
      web: {
        outlineStyle: "none" as any,
        boxShadow: "none",
      },
    }),
  },
  searchClearBtn: {
    width: 26,
    height: 26,
    borderRadius: 999,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  searchBtnDivider: {
    width: 1,
    height: 22,
    backgroundColor: "#ECE6D8",
  },
  searchSubmitBtn: {
    backgroundColor: "#14263E",
    borderRadius: 10,
    width: 36,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  suggestionsDropdown: {
    position: "absolute",
    top: 54,
    left: 0,
    right: 0,
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.14)",
    overflow: "hidden",
    zIndex: 2700,
    ...Platform.select({
      web: {
        boxShadow: "0 18px 40px -10px rgba(15, 23, 42, 0.28)",
      },
    }),
  },
  suggestionLoadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  suggestionLoadingText: {
    fontSize: 12.5,
    color: "#64748B",
    fontWeight: "600",
  },
  suggestionRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#F3EFE6",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  suggestionRowActive: {
    backgroundColor: "#FFF9E6",
  },
  suggestionIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: "#EFF6FF",
    alignItems: "center",
    justifyContent: "center",
  },
  suggestionIconPin: {
    backgroundColor: "#FFF3C4",
  },
  suggestionIconGps: {
    backgroundColor: "#E8F7EE",
  },
  suggestionIconDistrict: {
    backgroundColor: "#F1F5F9",
  },
  suggestionLabel: {
    fontSize: 13.25,
    fontWeight: "600",
    color: "#334155",
  },
  suggestionMatchHighlight: {
    fontWeight: "800",
    color: "#14263E",
  },
  suggestionSub: {
    fontSize: 11.5,
    color: "#64748B",
    marginTop: 1,
  },
  suggestionBadge: {
    backgroundColor: "#F1F5F9",
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  suggestionBadgePin: {
    backgroundColor: "#FFF1C0",
  },
  suggestionBadgeGps: {
    backgroundColor: "#DCFCE7",
  },
  suggestionBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    color: "#475569",
    letterSpacing: 0.3,
  },
  suggestionBadgeTextPin: {
    color: "#926000",
  },
  suggestionBadgeTextGps: {
    color: "#0B8A3E",
  },
  suggestionsFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FAF8F3",
    borderTopWidth: 1,
    borderTopColor: "#EFEADF",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  suggestionsFooterText: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "600",
  },

  /* Search metadata row (pinned address or non-blocking error) */
  searchMetaRow: {
    marginTop: -4,
    zIndex: 1200,
  },
  searchErrorChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  searchErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    color: "#92400E",
  },
  pinnedPlaceChip: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 7,
    backgroundColor: "#F4FBF6",
    borderWidth: 1,
    borderColor: "rgba(11, 138, 62, 0.24)",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pinnedPlaceText: {
    flex: 1,
    minWidth: 120,
    fontSize: 12,
    fontWeight: "700",
    color: "#14263E",
  },
  pinnedPinBadge: {
    backgroundColor: "#FFF1C0",
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  pinnedPinBadgeText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#7C5200",
  },
  pinnedCoordsText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#0B8A3E",
  },

  /* Drawing Tools Bar (right side of top bar — exact 48px height parity with search bar) */
  mapDrawingToolbar: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(20, 38, 62, 0.14)",
    paddingHorizontal: 6,
    paddingVertical: 5,
    minHeight: 48,
    gap: 6,
    ...Platform.select({
      web: {
        boxShadow: "0 2px 10px -2px rgba(15, 23, 42, 0.08)",
      },
    }),
  },
  quickPresetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FCC61C",
    borderWidth: 1,
    borderColor: "#EAB308",
    paddingHorizontal: 13,
    height: 36,
    borderRadius: 10,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 2px 6px -2px rgba(20, 38, 62, 0.2)",
      },
    }),
  },
  quickPresetBtnText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#14263E",
    letterSpacing: 0.1,
  },
  finishShapeBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "#0B8A3E",
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  finishShapeBtnText: {
    fontSize: 12.5,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  editToolsTrack: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#F5F1E7",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.08)",
    padding: 2,
    height: 36,
    gap: 2,
  },
  trackMiniDivider: {
    width: 1,
    height: 18,
    backgroundColor: "rgba(20, 38, 62, 0.12)",
    marginHorizontal: 2,
  },
  toolBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  toolBtnDisabled: {
    opacity: 0.35,
    ...Platform.select({ web: { cursor: "not-allowed" as any } }),
  },
  clearToolBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  guideToggleBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  guideToggleBtnActive: {
    backgroundColor: "#FFF1C0",
    borderColor: "#FCC61C",
  },
  guideToggleBtnText: {
    fontSize: 12.5,
    fontWeight: "700",
    color: "#14263E",
  },
  guideToggleBtnTextActive: {
    color: "#14263E",
    fontWeight: "800",
  },

  /* Overlay: Top-Left Navigation & Zoom Controls */
  mapLeftControls: {
    position: "absolute",
    top: 14,
    left: 14,
    gap: 8,
    zIndex: 1000,
  },
  standaloneIconBtn: {
    width: 38,
    height: 38,
    backgroundColor: "#FFFFFF",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 12px rgba(15, 23, 42, 0.18)",
      },
    }),
  },
  zoomGroup: {
    backgroundColor: "#FFFFFF",
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    overflow: "hidden",
    ...Platform.select({
      web: {
        boxShadow: "0 4px 12px rgba(15, 23, 42, 0.18)",
      },
    }),
  },
  zoomBtn: {
    width: 38,
    height: 36,
    justifyContent: "center",
    alignItems: "center",
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  zoomDivider: {
    height: 1,
    backgroundColor: "#E6E1D5",
  },

  /* Overlay: Compact Optional Guide Card */
  hudCard: {
    position: "absolute",
    top: 14,
    right: 14,
    width: 288,
    maxWidth: "82%",
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    padding: 15,
    gap: 11,
    zIndex: 1000,
    ...Platform.select({
      web: {
        boxShadow: "0 12px 30px rgba(15, 23, 42, 0.24)",
      },
    }),
  },
  hudHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: "#F1EEE6",
    paddingBottom: 9,
  },
  hudHeaderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    flex: 1,
  },
  hudIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: "#FFF1C0",
    justifyContent: "center",
    alignItems: "center",
  },
  hudTitle: {
    fontSize: 13,
    fontWeight: "800",
    color: "#14263E",
    flex: 1,
  },
  hudCloseBtn: {
    padding: 4,
    borderRadius: 999,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  hudLiveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  hudLiveDotGreen: {
    backgroundColor: "#0B8A3E",
  },
  hudLiveDotAmber: {
    backgroundColor: "#FCC61C",
  },
  hudLiveDotMuted: {
    backgroundColor: "#94A3B8",
  },
  hudStepsContainer: {
    gap: 8,
  },
  hudStepItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
  },
  hudStepNumber: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFF1C0",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 1,
  },
  hudStepNumberText: {
    fontSize: 10.5,
    fontWeight: "800",
    color: "#14263E",
  },
  hudStepText: {
    fontSize: 12,
    color: "#334155",
    fontWeight: "500",
    flex: 1,
    lineHeight: 16,
  },

  /* Overlay: Bottom-Left Mode Switcher Pill */
  mapLayerModePill: {
    position: "absolute",
    bottom: 14,
    left: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.14)",
    zIndex: 1000,
    ...Platform.select({
      web: {
        cursor: "pointer",
        boxShadow: "0 4px 14px rgba(15, 23, 42, 0.18)",
      },
    }),
  },
  mapLayerModeText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#14263E",
  },

  /* Overlay: Centered Bottom Live Guidance Pill */
  liveGuidanceWrap: {
    position: "absolute",
    bottom: 14,
    left: 0,
    right: 0,
    alignItems: "center",
    paddingHorizontal: 110,
    zIndex: 999,
  },
  liveGuidancePill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(20, 38, 62, 0.92)",
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(252, 198, 28, 0.45)",
    maxWidth: "100%",
    ...Platform.select({
      web: {
        boxShadow: "0 6px 20px rgba(10, 22, 42, 0.35)",
      },
    }),
  },
  liveGuidancePillDone: {
    backgroundColor: "rgba(11, 138, 62, 0.95)",
    borderColor: "rgba(255, 255, 255, 0.35)",
  },
  pulsingStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  dotGold: {
    backgroundColor: "#FCC61C",
  },
  dotGreen: {
    backgroundColor: "#A7F3D0",
  },
  liveGuidanceText: {
    fontSize: 12.25,
    fontWeight: "700",
    color: "#FFFFFF",
  },
  inlineFinishBtn: {
    backgroundColor: "#FCC61C",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginLeft: 4,
    ...Platform.select({ web: { cursor: "pointer" } }),
  },
  inlineFinishText: {
    fontSize: 11.5,
    fontWeight: "800",
    color: "#14263E",
  },

  /* Live Parcel Metrics Bar (below map) */
  metricsBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metricTile: {
    flex: 1,
    minWidth: 145,
    backgroundColor: "#FAF7F0",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(20, 38, 62, 0.1)",
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 4,
  },
  metricLabel: {
    fontSize: 11.5,
    fontWeight: "700",
    color: "#64748B",
  },
  metricStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  metricValue: {
    fontSize: 14.5,
    fontWeight: "800",
    color: "#14263E",
  },
  metricValueHighlight: {
    fontSize: 15.5,
    fontWeight: "800",
    color: "#0B8A3E",
  },
  helperFootNote: {
    fontSize: 12.25,
    color: "#64748B",
    fontWeight: "500",
    lineHeight: 18,
  },
});
