import React, { useMemo } from "react";
import { getPlayStoreUrl } from "../../src/config/appPromo";
import { useAppPromo } from "../../src/hooks/useAppPromo";
import { buildQrSvgPath, encodeQrMatrix } from "../../src/utils/qrCodeSvg";
import "./AppPromo.css";

interface AppQrCardProps {
  variant?: "card" | "overlay";
}

export default function AppQrCard({ variant = "card" }: AppQrCardProps) {
  const { isDesktop } = useAppPromo();

  const qr = useMemo(() => {
    const matrix = encodeQrMatrix(getPlayStoreUrl("qr"));
    return buildQrSvgPath(matrix);
  }, []);

  if (variant === "overlay") {
    return (
      <div
        className="ap-qr-overlay"
        aria-label="QR code to download MalikSe Android app"
      >
        <svg
          className="ap-qr-overlay-svg"
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          role="img"
          aria-label="QR code linking to MalikSe on Google Play"
          shapeRendering="crispEdges"
        >
          <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
          <path d={qr.path} fill="#14263E" />
        </svg>
      </div>
    );
  }

  if (!isDesktop) return null;

  return (
    <div className="ap-qr-card" aria-label="QR code to download MalikSe Android app">
      <span className="ap-qr-eyebrow">Android app</span>
      <div className="ap-qr-box">
        <span className="ap-qr-corners" aria-hidden="true" />
        <svg
          className="ap-qr-svg"
          viewBox={`0 0 ${qr.size} ${qr.size}`}
          width={128}
          height={128}
          role="img"
          aria-label="QR code linking to MalikSe on Google Play"
          shapeRendering="crispEdges"
        >
          <rect width={qr.size} height={qr.size} fill="#FFFFFF" />
          <path d={qr.path} fill="#14263E" />
        </svg>
      </div>
      <div className="ap-qr-text">
        <p className="ap-qr-caption">Scan to download</p>
        <p className="ap-qr-sub">Point phone camera</p>
      </div>
    </div>
  );
}
