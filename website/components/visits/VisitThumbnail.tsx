import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { MaterialIcons } from "@/web/icons";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import PropertyImage from "../PropertyImage";
import {
  formatTypeLabel,
  formatVisitDateChip,
  getVisitFirstPhoto,
} from "./siteVisitsQueueUtils";

interface VisitThumbnailProps {
  visit: SiteVisit;
  showChips?: boolean;
  thumbnailWidth?: number;
}

export default function VisitThumbnail({
  visit,
  showChips = false,
  thumbnailWidth = 480,
}: VisitThumbnailProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const photo = getVisitFirstPhoto(visit);
  const type = visit.propertyId?.type;
  const typeLabel = type ? formatTypeLabel(type) : "Property";
  const dateChip = formatVisitDateChip(visit.scheduledDate);
  const iconName =
    type === "land"
      ? "landscape"
      : type === "house"
        ? "home"
        : type === "shop"
          ? "storefront"
          : type === "office"
            ? "business"
            : "event";

  return (
    <div className="aq-thumb">
      {photo && !imgFailed ? (
        <PropertyImage
          source={{ uri: photo }}
          thumbnailWidth={thumbnailWidth}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <div className="aq-thumb-fallback" aria-hidden="true">
          <MaterialIcons name={iconName} size={28} color="#7a8599" />
          <span>No photo</span>
        </div>
      )}

      {showChips && (
        <>
          <span className="aq-thumb-chip is-top">{typeLabel}</span>
          <span className="aq-thumb-chip is-bottom">{dateChip}</span>
        </>
      )}
    </div>
  );
}
