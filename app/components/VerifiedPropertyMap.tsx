import { removeLeafletMap } from "../src/utils/removeLeafletMap";
import React, { useEffect, useRef, useState } from "react";
import { Platform, View, Text, StyleSheet } from "react-native";
import type { Property } from "../src/types/property.types";
import { addParcelBaseLayer, hasParcelBoundary, parcelStyle } from "../src/utils/parcelMap";
import { propertyZoomStyles, validMapPoint, type MapFocus } from "../src/utils/nativeMapHtml";
import { useL } from "../src/i18n/localize";

export default function VerifiedPropertyMap({ properties, onSelect, focus, zoomControls = false, twoFingerPan = false, fixedPreview = false }: { properties: Property[]; onSelect: (property: Property) => void; focus?: MapFocus; zoomControls?: boolean; twoFingerPan?: boolean; fixedPreview?: boolean; selectedId?: string | null; onGestureChange?: (active: boolean) => void }) {
  const { tx } = useL();
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let active = true;
    let map: import("leaflet").Map | undefined;
    let resize: ResizeObserver | undefined;
    import("leaflet").then(module => {
      if (!active || !container.current) return;
      const L = module.default || module;
      map = L.map(container.current, {
        // SVG avoids queued canvas redraws accessing a disposed context when
        // React replaces this map after filters, focus, or navigation change.
        renderer: L.svg(),
        zoomSnap: 0,
        zoomDelta: 0.5,
        bounceAtZoomLimits: false,
        fadeAnimation: false,
        scrollWheelZoom: !twoFingerPan && !zoomControls && !fixedPreview,
        zoomControl: zoomControls && !fixedPreview,
        ...(fixedPreview && { dragging: false, touchZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false }),
        ...(twoFingerPan && !fixedPreview && { dragging: false, touchZoom: true, doubleClickZoom: false, boxZoom: false }),
      }).setView([25.6, 85.1], 7);
      
      // Use satellite base layer if viewing a single property (popup from details), else use OSM for marketplace.
      if (properties.length === 1 && hasParcelBoundary(properties[0].parcelPoints)) {
        addParcelBaseLayer(L, map);
      } else {
        L.tileLayer("https://mt{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}", { subdomains: '0123', updateWhenIdle: true, updateWhenZooming: false, keepBuffer: 4, attribution: 'Map data &copy; <a href="https://maps.google.com">Google</a>', maxZoom: 19 }).addTo(map);
      }
      
      const points: [number, number][] = [];
      properties.forEach(property => {
        const { lat, lng } = property.location;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
        points.push([lat, lng]);
        
        if (hasParcelBoundary(property.parcelPoints)) {
          const polyPoints = property.parcelPoints!.map(p => [p.lat, p.lng] as [number, number]);
          L.polygon(polyPoints, parcelStyle).addTo(map!).on("click", () => onSelect(property));
          polyPoints.forEach(p => points.push(p));
        }
        const label = document.createElement("div");
        label.innerHTML = `<div style="background: #14263E; color: #FCC61C; padding: 6px 12px; border-radius: 20px; font-weight: 700; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.15); border: 2px solid rgba(255,255,255,0.8); font-size: 13px;">₹${(property.price / 100000).toFixed(1)}L</div>
        <div style="width: 0; height: 0; border-left: 6px solid transparent; border-right: 6px solid transparent; border-top: 8px solid #14263E; margin: -2px auto 0 auto; position: relative; z-index: 1;"></div>
        <div style="width: 8px; height: 8px; border-radius: 4px; background: #14263E; margin: 2px auto 0 auto; box-shadow: 0 0 0 2px white, 0 2px 4px rgba(0,0,0,0.2);"></div>`;
        const marker = L.marker([lat, lng], { title: property.title || `${property.type} in ${property.location.district}`, icon: L.divIcon({ html: label, className: "", iconSize: [80, 50], iconAnchor: [40, 50] }) }).addTo(map!).on("click", () => onSelect(property));
        marker.getElement()?.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(property); }
        });
      });
      if (focus && validMapPoint(focus) && Number.isFinite(focus.zoom)) {
        if (focus.label) {
          L.circle([focus.lat, focus.lng], { radius: 900, color: "#DC2626", weight: 1.2, opacity: 0.25, fillColor: "#FCC61C", fillOpacity: 0.1 }).addTo(map!);
          const pin = document.createElement("div");
          pin.style.cssText = "display:flex;flex-direction:column;align-items:center;width:168px;pointer-events:none;";
          const badge = document.createElement("span");
          badge.textContent = focus.label;
          badge.style.cssText = "background:#DC2626;color:#fff;padding:4px 9px;border-radius:14px;border:2px solid #fff;font-size:11px;font-weight:700;white-space:nowrap;max-width:162px;overflow:hidden;text-overflow:ellipsis;box-shadow:0 3px 8px rgba(0,0,0,0.28);";
          const dot = document.createElement("span");
          dot.style.cssText = "width:14px;height:14px;margin-top:3px;border-radius:7px;background:#DC2626;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.35);";
          pin.appendChild(badge);
          pin.appendChild(dot);
          L.marker([focus.lat, focus.lng], { zIndexOffset: 900, icon: L.divIcon({ html: pin, className: "", iconSize: [168, 46], iconAnchor: [84, 46] }) }).addTo(map!);
        }
        map.flyTo([focus.lat, focus.lng], Math.max(1, Math.min(19, focus.zoom)), { animate: true, duration: 0.55 });
      }
      else if (points.length) {
        const hasBoundary = properties.some(property => hasParcelBoundary(property.parcelPoints));
        map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [48, 64], paddingBottomRight: [48, 36], maxZoom: properties.length === 1 ? (hasBoundary ? 19 : 17) : 14 });
      }
      resize = new ResizeObserver(() => {
        if (!map) return;
        map.invalidateSize({ pan: false });
        if (fixedPreview && points.length) {
          const hasBoundary = properties.some(property => hasParcelBoundary(property.parcelPoints));
          map.fitBounds(L.latLngBounds(points), { paddingTopLeft: [48, 64], paddingBottomRight: [48, 36], maxZoom: properties.length === 1 ? (hasBoundary ? 19 : 17) : 14, animate: false });
        }
      });
      resize.observe(container.current);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; resize?.disconnect(); removeLeafletMap(map); };
  }, [properties, onSelect, focus, zoomControls, twoFingerPan, fixedPreview]);
  return <View style={styles.map}>
    {Platform.OS === "web" && <>
      {zoomControls && <style>{propertyZoomStyles}</style>}
      <div ref={container} className={zoomControls ? "property-zoom-map" : undefined} aria-label="Map of verified properties" style={{ width: "100%", height: "100%", touchAction: twoFingerPan ? "pan-y pinch-zoom" : undefined }} />
    </>}
    {(failed || Platform.OS !== "web") && <View style={styles.fallback}><Text style={styles.text}>{failed ? tx("Map unavailable. Explore the verified properties below.", "नक्शा उपलब्ध नहीं है। नीचे सत्यापित प्रॉपर्टी देखें।") : tx("Explore verified properties below. Open a property for its map location.", "नीचे सत्यापित प्रॉपर्टी देखें। नक्शे पर लोकेशन देखने के लिए प्रॉपर्टी खोलें।")}</Text></View>}
  </View>;
}
const styles = StyleSheet.create({ map: { height: "100%", width: "100%", overflow: "hidden", backgroundColor: "#F7F4EC" }, fallback: { flex: 1, justifyContent: "center", padding: 30 }, text: { color: "#284B68", fontSize: 16 } });
