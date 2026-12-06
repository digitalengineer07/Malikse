import { MaterialIcons } from "@/web/icons";
import { currentMapLocation } from "../src/services/currentMapLocation";
import "./VerifiedPropertyMap.css";
import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, Text, View } from "react-native";
import type { Property } from "../src/types/property.types";
import { validMapPoint, type MapFocus } from "../src/utils/nativeMapHtml";
import { addParcelBaseLayer, hasParcelBoundary, parcelStyle } from "../src/utils/parcelMap";

type MapLayerMode = "standard" | "satellite" | "mouza";

export default function VerifiedPropertyMap({
  properties,
  onSelect,
  focus,
  mapLayer = "standard",
  showControls = false,
}: {
  properties: Property[];
  onSelect: (property: Property) => void;
  focus?: MapFocus;
  mapLayer?: MapLayerMode;
  showControls?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [mapReady, setMapReady] = useState(false);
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

  const focusRef = useRef(focus);
  focusRef.current = focus;
  const lastMarkersKeyRef = useRef<string>("");
  const lastFocusKeyRef = useRef<string>("");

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

  // 3. Render property pins & parcel polygons cleanly without remounting the map.
  const markersSignature = properties
    .map((p) => {
      const { lat, lng } = p.location || {};
      return `${p._id || ""}:${p.price || 0}:${lat ?? ""},${lng ?? ""}`;
    })
    .join("|");

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!mapReady || !L || !map || !markersGroup) return;

    markersGroup.clearLayers();
    const points: [number, number][] = [];

    properties.forEach((property) => {
      const { lat, lng } = property.location || {};
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180
      ) {
        return;
      }
      points.push([lat, lng]);

      if (hasParcelBoundary(property.parcelPoints)) {
        const polyPoints = property.parcelPoints!.map(
          (p) => [p.lat, p.lng] as [number, number]
        );
        L.polygon(polyPoints, parcelStyle)
          .addTo(markersGroup)
          .on("click", () => onSelectRef.current(property));
        polyPoints.forEach((p) => points.push(p));
      }

      const label = document.createElement("div");
      label.innerHTML = `<div style="background: #14263E; color: #FFFFFF; padding: 6px 12px; border-radius: 999px; font-family: Manrope, system-ui, sans-serif; font-weight: 800; white-space: nowrap; box-shadow: 0 8px 18px -4px rgba(12,26,44,0.42); border: 2px solid #FCC61C; font-size: 12.5px; letter-spacing: -0.2px;">₹${(
        property.price / 100000
      ).toFixed(1)}L</div>
        <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 8px solid #14263E; margin: -2px auto 0 auto; position: relative; z-index: 1;"></div>
        <div style="width: 8px; height: 8px; border-radius: 4px; background: #FCC61C; border: 1.5px solid #14263E; margin: 2px auto 0 auto; box-shadow: 0 2px 4px rgba(12,26,44,0.3);"></div>`;

      const marker = L.marker([lat, lng], {
        title: property.title || `${property.type} in ${property.location?.district || "Bihar"}`,
        icon: L.divIcon({
          html: label,
          className: "",
          iconSize: [80, 50],
          iconAnchor: [40, 50],
        }),
      })
        .addTo(markersGroup)
        .on("click", () => onSelectRef.current(property));

      marker.getElement()?.addEventListener("keydown", (event: KeyboardEvent) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelectRef.current(property);
        }
      });
    });

    const markersChanged = markersSignature !== lastMarkersKeyRef.current;
    lastMarkersKeyRef.current = markersSignature;

    const currentFocus = focusRef.current;
    const hasActiveFocus = Boolean(
      currentFocus && validMapPoint(currentFocus) && Number.isFinite(currentFocus.zoom)
    );
    if (points.length && markersChanged) {
      if (currentFocus && hasActiveFocus) points.push([currentFocus.lat, currentFocus.lng]);
      map.fitBounds(L.latLngBounds(points), {
        padding: [65, 65],
        maxZoom: properties.length === 1 ? 19 : 14,
      });
    }
  }, [mapReady, markersSignature, properties]);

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
