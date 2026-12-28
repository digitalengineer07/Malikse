import { MaterialIcons } from "@/web/icons";
import { currentMapLocation } from "../src/services/currentMapLocation";
import "./VerifiedPropertyMap.css";
import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { Property } from "../src/types/property.types";
import type { ApproxAreaSummary } from "../src/utils/maskedAreaClusters";
import { validMapPoint, type MapFocus } from "../src/utils/nativeMapHtml";
import { addParcelBaseLayer, hasParcelBoundary, parcelStyle } from "../src/utils/parcelMap";

type MapLayerMode = "standard" | "satellite" | "mouza";

function getPropertyKey(property?: Property | null): string {
  return String((property as any)?._id ?? (property as any)?.id ?? "");
}

function formatMapPinPrice(price?: number): string {
  const value = Number(price || 0);
  if (!Number.isFinite(value) || value <= 0) return "View";
  if (value >= 10_000_000) {
    const cr = value / 10_000_000;
    return `₹${cr >= 10 ? cr.toFixed(1) : cr.toFixed(2).replace(/\.?0+$/, "")}Cr`;
  }
  if (value >= 100_000) {
    return `₹${(value / 100_000).toFixed(1)}L`;
  }
  if (value >= 1_000) {
    return `₹${Math.round(value / 1_000)}K`;
  }
  return `₹${Math.round(value)}`;
}

type PinCluster = {
  lead: Property;
  members: Property[];
  lat: number;
  lng: number;
  hasSelected: boolean;
  spreadDegrees: number;
};

type ClusterEntry = {
  marker: import("leaflet").Marker;
  btn: HTMLButtonElement;
  pill: HTMLSpanElement;
  priceText: HTMLSpanElement;
  cluster: PinCluster;
};

function buildPinClusters(
  map: import("leaflet").Map,
  items: Property[],
  activeId: string
): PinCluster[] {
  const valid = items.filter((property) => {
    const { lat, lng } = property.location || {};
    return (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    );
  });

  // Single listing (e.g., site visit detail map) never needs clustering.
  if (valid.length <= 1) {
    return valid.map((property) => ({
      lead: property,
      members: [property],
      lat: property.location.lat,
      lng: property.location.lng,
      hasSelected: Boolean(activeId && getPropertyKey(property) === activeId),
      spreadDegrees: 0,
    }));
  }

  const xThreshold = 58;
  const yThreshold = 34;
  const groups: {
    members: Property[];
    px: number;
    py: number;
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }[] = [];

  for (const property of valid) {
    const { lat, lng } = property.location;
    const pt = map.latLngToContainerPoint([lat, lng]);
    const existing = groups.find(
      (g) => Math.abs(g.px - pt.x) < xThreshold && Math.abs(g.py - pt.y) < yThreshold
    );
    if (existing) {
      const n = existing.members.length;
      existing.px = (existing.px * n + pt.x) / (n + 1);
      existing.py = (existing.py * n + pt.y) / (n + 1);
      existing.minLat = Math.min(existing.minLat, lat);
      existing.maxLat = Math.max(existing.maxLat, lat);
      existing.minLng = Math.min(existing.minLng, lng);
      existing.maxLng = Math.max(existing.maxLng, lng);
      existing.members.push(property);
    } else {
      groups.push({
        members: [property],
        px: pt.x,
        py: pt.y,
        minLat: lat,
        maxLat: lat,
        minLng: lng,
        maxLng: lng,
      });
    }
  }

  return groups.map((group) => {
    const selectedMember = activeId
      ? group.members.find((p) => getPropertyKey(p) === activeId)
      : undefined;
    const lead = selectedMember || group.members[0];
    const spreadDegrees = Math.max(
      group.maxLat - group.minLat,
      group.maxLng - group.minLng
    );
    return {
      lead,
      members: group.members,
      lat: lead.location.lat,
      lng: lead.location.lng,
      hasSelected: Boolean(selectedMember),
      spreadDegrees,
    };
  });
}

function fitPointsInMap(
  L: any,
  map: import("leaflet").Map,
  list: Property[],
  animate: boolean,
  extraFocus?: MapFocus,
  approxAreas: ApproxAreaSummary[] = []
) {
  const fitPoints: [number, number][] = [];
  list.forEach((property) => {
    const { lat, lng } = property.location || {};
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      fitPoints.push([lat, lng]);
    }
    if (hasParcelBoundary(property.parcelPoints)) {
      property.parcelPoints!.forEach((pt) => fitPoints.push([pt.lat, pt.lng]));
    }
  });
  approxAreas.forEach((area) => {
    if (
      Number.isFinite(area.lat) &&
      Number.isFinite(area.lng) &&
      Math.abs(area.lat) <= 90 &&
      Math.abs(area.lng) <= 180
    ) {
      fitPoints.push([area.lat, area.lng]);
    }
  });
  if (extraFocus && validMapPoint(extraFocus) && Number.isFinite(extraFocus.zoom)) {
    fitPoints.push([extraFocus.lat, extraFocus.lng]);
  }

  if (!fitPoints.length) {
    map.setView([25.6, 85.1], 7, { animate });
    return;
  }

  const narrow = map.getSize().x < 600;
  map.fitBounds(L.latLngBounds(fitPoints), {
    paddingTopLeft: narrow ? [44, 90] : [76, 102],
    paddingBottomRight: narrow ? [44, 62] : [76, 62],
    maxZoom: list.length === 1 && !approxAreas.length ? 19 : 14,
    animate,
  });
}

function getPinAriaLabel(cluster: PinCluster, lead: Property): string {
  const district = lead.location?.district || "Bihar";
  const priceLabel = formatMapPinPrice(lead.price);
  if (cluster.members.length > 1) {
    return `${cluster.members.length} listings near ${district} — previewing ${lead.title || lead.type} (${priceLabel})`;
  }
  return `${lead.title || `${lead.type} in ${district}`} — ${priceLabel}`;
}

export default function VerifiedPropertyMap({
  properties,
  onSelect,
  approxAreas = [],
  onSelectArea,
  selectedId,
  focus,
  zoomRequest,
  fitAllRequest,
  mapLayer = "standard",
  showControls = false,
}: {
  properties: Property[];
  onSelect: (property: Property, cluster?: Property[]) => void;
  approxAreas?: ApproxAreaSummary[];
  onSelectArea?: (area: ApproxAreaSummary) => void;
  selectedId?: string | null;
  focus?: MapFocus;
  zoomRequest?: { lat: number; lng: number; zoom?: number; nonce: number } | null;
  fitAllRequest?: { nonce: number } | null;
  mapLayer?: MapLayerMode;
  showControls?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [zoomVersion, setZoomVersion] = useState(0);
  const [zoomLimits, setZoomLimits] = useState({ min: false, max: false });
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const myLocationLayer = useRef<import("leaflet").CircleMarker | null>(null);

  const leafletRef = useRef<any>(null);
  const mapRef = useRef<import("leaflet").Map | undefined>(undefined);
  const tileLayerRef = useRef<import("leaflet").LayerGroup | undefined>(undefined);
  const markersLayerRef = useRef<import("leaflet").LayerGroup | undefined>(undefined);
  const focusLayerRef = useRef<import("leaflet").LayerGroup | undefined>(undefined);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onSelectAreaRef = useRef(onSelectArea);
  onSelectAreaRef.current = onSelectArea;
  const approxAreasRef = useRef(approxAreas);
  approxAreasRef.current = approxAreas;
  const propertiesRef = useRef(properties);
  propertiesRef.current = properties;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const clustersByKeyRef = useRef<Map<string, ClusterEntry>>(new Map());
  const markerKeyByPropIdRef = useRef<Map<string, string>>(new Map());

  const focusRef = useRef(focus);
  focusRef.current = focus;
  const lastMarkersKeyRef = useRef<string>("");
  const lastFocusKeyRef = useRef<string>("");
  const lastZoomNonceRef = useRef<number>(0);
  const lastFitAllNonceRef = useRef<number>(0);

  // 1. Initialize Leaflet map instance cleanly once on mount.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let active = true;
    let resize: ResizeObserver | undefined;

    import("leaflet")
      .then((module) => {
        if (!active || !container.current) return;
        const L = module.default || module;
        const map = L.map(container.current, {
          scrollWheelZoom: true,
          zoomControl: false,
          ...(showControls ? { minZoom: 3, maxZoom: 20 } : {}),
        }).setView([25.6, 85.1], 7);
        map.attributionControl?.setPrefix(false);
        const updateZoomLimits = () => {
          setZoomVersion((v) => v + 1);
          if (!showControls) return;
          const zoom = map.getZoom();
          setZoomLimits({ min: zoom <= map.getMinZoom(), max: zoom >= map.getMaxZoom() });
        };
        map.on("zoomend zoomlevelschange", updateZoomLimits);
        updateZoomLimits();

        leafletRef.current = L;
        mapRef.current = map;
        tileLayerRef.current = L.layerGroup().addTo(map);
        markersLayerRef.current = L.layerGroup().addTo(map);
        focusLayerRef.current = L.layerGroup().addTo(map);

        resize = new ResizeObserver(() => map.invalidateSize());
        resize.observe(container.current);
        setMapReady(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      setMapReady(false);
      resize?.disconnect();
      mapRef.current?.remove();
      mapRef.current = undefined;
      myLocationLayer.current = null;
      tileLayerRef.current = undefined;
      markersLayerRef.current = undefined;
      focusLayerRef.current = undefined;
      clustersByKeyRef.current.clear();
      markerKeyByPropIdRef.current.clear();
      leafletRef.current = undefined;
    };
  }, [showControls]);

  // 2. Swap only base tiles when layer mode or single-parcel view toggles.
  const useSingleParcelBase =
    properties.length === 1 && hasParcelBoundary(properties[0]?.parcelPoints);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const group = tileLayerRef.current;
    if (!mapReady || !L || !map || !group) return;

    group.clearLayers();
    if (useSingleParcelBase) {
      addParcelBaseLayer(L, group as unknown as import("leaflet").Map);
      return;
    }

    const lyrs =
      mapLayer === "satellite" ? "y" : mapLayer === "mouza" ? "s,h" : "m";
    const attribution =
      mapLayer === "mouza"
        ? 'Cadastral &copy; <a href="https://maps.google.com" target="_blank" rel="noopener">Google</a>'
        : 'Map data &copy; <a href="https://maps.google.com" target="_blank" rel="noopener">Google</a>';

    L.tileLayer(`https://mt{s}.google.com/vt/lyrs=${lyrs}&x={x}&y={y}&z={z}`, {
      attribution,
      maxZoom: 20,
      subdomains: "0123",
      updateWhenIdle: true,
      updateWhenZooming: false,
      keepBuffer: 4,
    }).addTo(group);
  }, [mapReady, mapLayer, useSingleParcelBase]);

  // 3. Render grouped property pins & parcel polygons cleanly; regroup smoothly on zoom changes.
  const markersSignature = [
    properties
      .map((p) => {
        const { lat, lng } = p.location || {};
        return `${getPropertyKey(p)}:${p.price || 0}:${lat ?? ""},${lng ?? ""}`;
      })
      .join("|"),
    approxAreas.map((a) => `${a.key}:${a.count}`).join(","),
  ].join("::");

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!mapReady || !L || !map || !markersGroup) return;

    const list = propertiesRef.current;
    const maskedAreas = approxAreasRef.current;
    const activeId = String(selectedIdRef.current || "");
    const markersChanged = markersSignature !== lastMarkersKeyRef.current;
    lastMarkersKeyRef.current = markersSignature;

    // Fit bounds before clustering when the filtered property set changes so groupings match the visible zoom.
    if (markersChanged) {
      const currentFocus = focusRef.current;
      fitPointsInMap(L, map, list, false, currentFocus, maskedAreas);
    }

    markersGroup.clearLayers();
    clustersByKeyRef.current.clear();
    markerKeyByPropIdRef.current.clear();

    // Render parcel polygons underneath pins first.
    list.forEach((property) => {
      if (hasParcelBoundary(property.parcelPoints)) {
        const polyPoints = property.parcelPoints!.map(
          (p) => [p.lat, p.lng] as [number, number]
        );
        L.polygon(polyPoints, parcelStyle)
          .addTo(markersGroup)
          .on("click", (e: any) => {
            if (e?.originalEvent) {
              e.originalEvent.stopPropagation();
              e.originalEvent.preventDefault();
            }
            onSelectRef.current(property, [property]);
          });
      }
    });

    const clusters = buildPinClusters(map, list, activeId);
    clusters.forEach((cluster, index) => {
      const lead = cluster.lead;
      const clusterKey = `cluster-${index}`;
      const isSelected = cluster.hasSelected;

      const selectCluster = (event?: Event) => {
        if (event) {
          event.stopPropagation();
          event.preventDefault();
        }
        onSelectRef.current(cluster.lead, cluster.members);
      };

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = isSelected ? "verified-map-pin is-selected" : "verified-map-pin";
      btn.setAttribute("aria-label", getPinAriaLabel(cluster, lead));
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");

      const pill = document.createElement("span");
      pill.className = "verified-map-pin-pill";
      const priceText = document.createElement("span");
      priceText.textContent = formatMapPinPrice(lead.price);
      pill.appendChild(priceText);

      if (cluster.members.length > 1) {
        const countBadge = document.createElement("span");
        countBadge.className = "verified-map-pin-count";
        countBadge.textContent = String(cluster.members.length);
        countBadge.setAttribute("aria-hidden", "true");
        pill.appendChild(countBadge);
      }

      const arrow = document.createElement("span");
      arrow.className = "verified-map-pin-arrow";
      const dot = document.createElement("span");
      dot.className = "verified-map-pin-dot";
      btn.appendChild(pill);
      btn.appendChild(arrow);
      btn.appendChild(dot);

      btn.addEventListener("pointerdown", (event) => event.stopPropagation());
      btn.addEventListener("mousedown", (event) => event.stopPropagation());
      btn.addEventListener("touchstart", (event) => event.stopPropagation(), { passive: true });
      btn.addEventListener("dblclick", (event) => {
        event.stopPropagation();
        event.preventDefault();
      });
      btn.addEventListener("click", (event) => selectCluster(event));

      const marker = L.marker([cluster.lat, cluster.lng], {
        title:
          cluster.members.length > 1
            ? `${cluster.members.length} listings near ${lead.location?.district || "Bihar"}`
            : lead.title || `${lead.type} in ${lead.location?.district || "Bihar"}`,
        zIndexOffset: isSelected ? 1300 : cluster.members.length > 1 ? 100 : 0,
        interactive: true,
        icon: L.divIcon({
          html: btn,
          className: "verified-map-pin-wrapper",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      })
        .addTo(markersGroup)
        .on("click", (e: any) => selectCluster(e?.originalEvent));

      clustersByKeyRef.current.set(clusterKey, {
        marker,
        btn,
        pill,
        priceText,
        cluster,
      });
      cluster.members.forEach((member) => {
        const propId = getPropertyKey(member);
        if (propId) markerKeyByPropIdRef.current.set(propId, clusterKey);
      });
    });

    // Render approximate district/city count bubbles for listings whose exact GPS is masked.
    maskedAreas.forEach((area) => {
      const handleAreaSelect = (event?: Event) => {
        if (event) {
          event.stopPropagation();
          event.preventDefault();
        }
        onSelectAreaRef.current?.(area);
      };

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "verified-map-pin is-area";
      btn.setAttribute(
        "aria-label",
        `${area.count} ${area.count === 1 ? "listing" : "listings"} in ${area.label} (approximate area — exact pin hidden until check-in)`
      );

      const pill = document.createElement("span");
      pill.className = "verified-map-pin-pill verified-map-pin-area-pill";
      const areaLabel = document.createElement("span");
      areaLabel.textContent = area.label;
      const areaCount = document.createElement("span");
      areaCount.className = "verified-map-pin-count";
      areaCount.textContent = String(area.count);
      areaCount.setAttribute("aria-hidden", "true");
      pill.appendChild(areaLabel);
      pill.appendChild(areaCount);

      const arrow = document.createElement("span");
      arrow.className = "verified-map-pin-arrow verified-map-pin-area-arrow";
      const dot = document.createElement("span");
      dot.className = "verified-map-pin-dot";
      btn.appendChild(pill);
      btn.appendChild(arrow);
      btn.appendChild(dot);

      btn.addEventListener("pointerdown", (event) => event.stopPropagation());
      btn.addEventListener("mousedown", (event) => event.stopPropagation());
      btn.addEventListener("touchstart", (event) => event.stopPropagation(), { passive: true });
      btn.addEventListener("click", (event) => handleAreaSelect(event));

      L.marker([area.lat, area.lng], {
        title: `${area.label} · ${area.count} listings (approximate area)`,
        zIndexOffset: 50,
        interactive: true,
        icon: L.divIcon({
          html: btn,
          className: "verified-map-pin-wrapper",
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        }),
      })
        .addTo(markersGroup)
        .on("click", (e: any) => handleAreaSelect(e?.originalEvent));
    });
  }, [mapReady, markersSignature, zoomVersion]);

  // 3b. Highlight the selected pin (and update cluster lead price if browsing inside a stack) without rebuilding markers.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    const activeId = String(selectedId || "");
    const activeClusterKey = activeId ? markerKeyByPropIdRef.current.get(activeId) : undefined;
    let selectedEntry: ClusterEntry | undefined;

    clustersByKeyRef.current.forEach((entry, key) => {
      const isSelected = Boolean(activeClusterKey && key === activeClusterKey);
      entry.btn.classList.toggle("is-selected", isSelected);
      entry.btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
      entry.marker.setZIndexOffset(
        isSelected ? 1300 : entry.cluster.members.length > 1 ? 100 : 0
      );
      if (isSelected) {
        const member =
          entry.cluster.members.find((m) => getPropertyKey(m) === activeId) ||
          entry.cluster.lead;
        entry.cluster.lead = member;
        entry.priceText.textContent = formatMapPinPrice(member.price);
        entry.btn.setAttribute("aria-label", getPinAriaLabel(entry.cluster, member));
        selectedEntry = entry;
      }
    });

    if (selectedEntry) {
      const latLng = selectedEntry.marker.getLatLng();
      const bounds = map.getBounds().pad(-0.18);
      if (!bounds.contains(latLng)) {
        map.panTo(latLng, { animate: true, duration: 0.35 });
      }
    }
  }, [mapReady, selectedId, markersSignature, zoomVersion]);

  // 3c. Explicit zoom request from cluster preview card ("Zoom in" to separate stacked pins).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || !zoomRequest) return;
    if (zoomRequest.nonce === lastZoomNonceRef.current) return;
    lastZoomNonceRef.current = zoomRequest.nonce;
    const nextZoom = Math.min(
      map.getMaxZoom(),
      Math.max(map.getZoom() + 3, zoomRequest.zoom || map.getZoom() + 3)
    );
    map.flyTo([zoomRequest.lat, zoomRequest.lng], nextZoom, {
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      duration: 0.45,
    });
  }, [mapReady, zoomRequest]);

  // 3d. Explicit "All on map" request: fit map bounds to all available property locations (or Bihar overview).
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!mapReady || !L || !map || !fitAllRequest) return;
    if (fitAllRequest.nonce === lastFitAllNonceRef.current) return;
    lastFitAllNonceRef.current = fitAllRequest.nonce;

    const animate = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    fitPointsInMap(L, map, propertiesRef.current, animate, undefined, approxAreasRef.current);
  }, [mapReady, fitAllRequest]);

  // 4. Update landmark pin, radius circle, and smooth flyTo when search focus changes.
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const focusGroup = focusLayerRef.current;
    if (!mapReady || !L || !map || !focusGroup) return;

    focusGroup.clearLayers();
    if (!focus || !validMapPoint(focus) || !Number.isFinite(focus.zoom)) {
      if (lastFocusKeyRef.current) {
        lastFocusKeyRef.current = "";
      }
      return;
    }

    const focusKey = `${focus.lat.toFixed(5)}:${focus.lng.toFixed(5)}:${focus.zoom}:${focus.label || ""}`;
    if (focus.label) {
      L.circle([focus.lat, focus.lng], {
        radius: 900,
        color: "#DC2626",
        weight: 1.2,
        opacity: 0.25,
        fillColor: "#FCC61C",
        fillOpacity: 0.1,
      }).addTo(focusGroup);

      const pin = document.createElement("div");
      pin.style.cssText =
        "display:flex;flex-direction:column;align-items:center;width:168px;pointer-events:none;";
      const badge = document.createElement("span");
      badge.textContent = focus.label;
      badge.style.cssText =
        "background:#DC2626;color:#fff;padding:4px 9px;border-radius:14px;border:2px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;max-width:162px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 8px rgba(0,0,0,0.28);";
      const dot = document.createElement("span");
      dot.style.cssText =
        "width:14px;height:14px;margin-top:3px;border-radius:7px;background:#DC2626;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);";
      pin.appendChild(badge);
      pin.appendChild(dot);

      L.marker([focus.lat, focus.lng], {
        zIndexOffset: 900,
        icon: L.divIcon({
          html: pin,
          className: "",
          iconSize: [168, 46],
          iconAnchor: [84, 46],
        }),
      }).addTo(focusGroup);
    }

    if (focusKey !== lastFocusKeyRef.current) {
      lastFocusKeyRef.current = focusKey;
      if (!markersLayerRef.current?.getLayers().length) {
        map.flyTo([focus.lat, focus.lng], Math.max(1, Math.min(19, focus.zoom)), {
          animate: true,
          duration: 0.55,
        });
      }
    }
  }, [mapReady, focus]);

  const changeZoom = (delta: number) => {
    const map = mapRef.current;
    if (!map) return;
    const zoom = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), map.getZoom() + delta));
    map.setZoom(zoom, { animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches });
  };

  const locate = async () => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    setLocating(true);
    setLocationError("");
    try {
      const point = await currentMapLocation();
      if (mapRef.current !== map) return;
      const coordinates: [number, number] = [point.lat, point.lng];
      myLocationLayer.current?.remove();
      myLocationLayer.current = L.circleMarker(coordinates, {
        radius: 7,
        color: "#fff",
        weight: 3,
        fillColor: "#2563eb",
        fillOpacity: 1,
      }).bindTooltip("Your location").addTo(map);
      const zoom = Math.max(map.getZoom(), 13);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        map.setView(coordinates, zoom, { animate: false });
      } else {
        map.flyTo(coordinates, zoom, { duration: 0.7 });
      }
    } catch (error) {
      if (mapRef.current === map) {
        setLocationError(error instanceof Error ? error.message : "Your location could not be determined.");
      }
    } finally {
      if (mapRef.current === map) setLocating(false);
    }
  };

  return (
    <View style={styles.map}>
      {Platform.OS === "web" && (
        <div
          ref={container}
          aria-label="Map of verified properties"
          style={{ width: "100%", height: "100%" }}
        />
      )}
      {showControls && mapReady && (
        <div className="verified-map-controls" role="group" aria-label="Map controls">
          <div className="verified-map-zoom">
            <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoomLimits.max} onClick={() => changeZoom(1)}>
              <MaterialIcons name="add" size={20} />
            </button>
            <button type="button" aria-label="Zoom out" title="Zoom out" disabled={zoomLimits.min} onClick={() => changeZoom(-1)}>
              <MaterialIcons name="remove" size={20} />
            </button>
          </div>
          <button type="button" aria-label={locating ? "Finding your location" : "Show my location"} title="Show my location" disabled={locating} aria-busy={locating} onClick={() => void locate()}>
            <MaterialIcons name="my-location" size={19} />
          </button>
          {locationError && <div role="status" className="verified-map-location-error">{locationError}</div>}
        </div>
      )}
      {(failed || Platform.OS !== "web") && (
        <View style={styles.fallback}>
          <Text style={styles.text}>
            {failed
              ? "Map unavailable. Explore the verified properties below."
              : "Explore verified properties below. Open a property for its map location."}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  map: { height: "100%", width: "100%", overflow: "hidden", backgroundColor: "#E9E4D5" },
  fallback: { flex: 1, justifyContent: "center", padding: 30 },
  text: { color: "#14263E", fontSize: 15, fontWeight: "600" },
});
