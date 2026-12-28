import React, { useState } from "react";
import { StyleSheet } from "react-native";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../../src/services/workflowService";
import PropertyImage from "../PropertyImage";
import { formatTypeLabel, getDateChipInfo, getFirstPhoto } from "./advisorQueueUtils";

interface QueueThumbnailProps {
  item: Listing;
  showChips?: boolean;
  thumbnailWidth?: number;
}

export default function QueueThumbnail({
  item,
  showChips = false,
  thumbnailWidth = 480,
}: QueueThumbnailProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const photo = getFirstPhoto(item);
  const typeLabel = formatTypeLabel(item.type);
  const dateInfo = getDateChipInfo(item);
  const iconName =
    item.type === "land"
      ? "landscape"
      : item.type === "house"
        ? "home"
        : item.type === "shop"
          ? "storefront"
          : item.type === "office"
            ? "business"
            : "apartment";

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
          <span className="aq-thumb-chip is-bottom">{dateInfo.formatted}</span>
        </>
      )}
    </div>
  );
}
