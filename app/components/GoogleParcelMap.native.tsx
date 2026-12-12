import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import MapView, { Circle, Marker, Polygon, Polyline, PROVIDER_GOOGLE, type LatLng } from "react-native-maps";
import { validParcelPoint, type MapFocus, type MapPoint, type SearchCircle } from "../src/utils/nativeMapHtml";

export type GoogleParcelMapStyle = "normal" | "satellite";

type Props = {
  points: MapPoint[];
  location?: MapPoint;
  focus?: MapFocus;
  searchCircle?: SearchCircle;
  active: boolean;
  mode: "pin" | "boundary" | null;
  mapStyle?: GoogleParcelMapStyle;
  zoomRequest?: { delta: number };
  onPoints: (points: MapPoint[]) => void;
  onPin: (point: MapPoint) => void;
};

const toCoordinate = ({ lat, lng }: MapPoint): LatLng => ({ latitude: lat, longitude: lng });
const fromCoordinate = ({ latitude, longitude }: LatLng): MapPoint => ({ lat: latitude, lng: longitude });

export default function GoogleParcelMap({
  points,
  location,
  focus,
  searchCircle,
  active,
  mode,
  mapStyle = "satellite",
  zoomRequest,
  onPoints,
  onPin,
}: Props) {
  const map = useRef<MapView>(null);
  const safeFocus = validParcelPoint(focus) ? focus : undefined;
  const safeLocation = validParcelPoint(location) ? location : undefined;
  const safeCircle = validParcelPoint(searchCircle) ? searchCircle : undefined;
  const [initialCamera] = useState(() => ({
    center: toCoordinate(safeFocus ?? safeLocation ?? points[0] ?? { lat: 25.6, lng: 85.1 }),
    zoom: Math.min(17.5, safeFocus?.zoom ?? (safeLocation || points.length ? 16.5 : 7)),
    pitch: 0,
    heading: 0,
  }));
  const zoom = useRef(initialCamera.zoom);
  const [ready, setReady] = useState(false);
  const lastZoomRequest = useRef<NonNullable<Props["zoomRequest"]>>(undefined);

  useEffect(() => {
    if (!ready || !focus || !validParcelPoint(focus)) return;
    const clampedZoom = Math.max(3, Math.min(17.5, Number.isFinite(focus.zoom) ? focus.zoom : 16.5));
    zoom.current = clampedZoom;
    map.current?.animateCamera({ center: toCoordinate(focus), zoom: clampedZoom }, { duration: 240 });
  }, [focus, ready]);

  useEffect(() => {
    if (!ready || !zoomRequest || zoomRequest === lastZoomRequest.current) return;
    lastZoomRequest.current = zoomRequest;
    zoom.current = Math.max(3, Math.min(20, zoom.current + zoomRequest.delta));
    map.current?.animateCamera({ zoom: zoom.current }, { duration: 180 });
  }, [ready, zoomRequest]);

  const coordinates = points.map(toCoordinate);

  return (
    <MapView
      ref={map}
      style={StyleSheet.absoluteFill}
      provider={PROVIDER_GOOGLE}
      mapType={mapStyle === "normal" ? "standard" : "hybrid"}
      initialCamera={initialCamera}
      onMapReady={() => setReady(true)}
      scrollEnabled
      zoomEnabled
      zoomTapEnabled
      rotateEnabled
      pitchEnabled={false}
      zoomControlEnabled={false}
      toolbarEnabled={false}
      moveOnMarkerPress={false}
      onPress={({ nativeEvent }) => {
        if (!active || !mode || nativeEvent.action === "marker-press") return;
        const point = fromCoordinate(nativeEvent.coordinate);
        if (mode === "pin") onPin(point);
        else if (points.length < 500) onPoints([...points, point]);
      }}
    >
      {safeCircle && (
        <Circle
          center={toCoordinate(safeCircle)}
          radius={safeCircle.radiusMeters}
          strokeColor="rgba(252, 198, 28, 0.95)"
          strokeWidth={2.5}
          fillColor="rgba(252, 198, 28, 0.16)"
          zIndex={1}
        />
      )}
      {safeLocation && (
        <Marker
          coordinate={toCoordinate(safeLocation)}
          pinColor="#FCC61C"
          title="Property location"
          description="Drag pin to fine-tune exact plot spot"
          draggable
          onDragEnd={({ nativeEvent }) => onPin(fromCoordinate(nativeEvent.coordinate))}
        />
      )}
      {points.length >= 3 ? (
        <Polygon coordinates={coordinates} strokeColor="#10B981" fillColor="rgba(16,185,129,0.28)" strokeWidth={3} />
      ) : points.length === 2 ? (
        <Polyline coordinates={coordinates} strokeColor="#10B981" strokeWidth={3} />
      ) : null}
      {points.map((point, index) => (
        <Marker
          key={index}
          coordinate={toCoordinate(point)}
          anchor={{ x: 0.5, y: 0.5 }}
          draggable
          onDragEnd={({ nativeEvent }) =>
            onPoints(points.map((previous, i) => (i === index ? fromCoordinate(nativeEvent.coordinate) : previous)))
          }
        >
          <View collapsable={false} style={[styles.corner, index === 0 && styles.firstCorner]}>
            <Text style={[styles.cornerNum, index === 0 && { color: "#14263E" }]}>{index + 1}</Text>
          </View>
        </Marker>
      ))}
    </MapView>
  );
}

const styles = StyleSheet.create({
  corner: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2.5,
    borderColor: "#059669",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  firstCorner: {
    borderColor: "#14263E",
    backgroundColor: "#FCC61C",
  },
  cornerNum: {
    fontSize: 10,
    fontWeight: "800",
    color: "#065F46",
  },
});
