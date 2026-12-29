import React, { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { MaterialIcons } from "@/web/icons";
import type { Listing } from "../src/services/workflowService";
import { statusLabels } from "../src/services/workflowService";
import type { UserRole } from "../src/types/auth.types";
import { addParcelBaseLayer, hasParcelBoundary } from "../src/utils/parcelMap";
import AppHeader from "./AppHeader";
import WebFooter from "./WebFooter";
import PropertyImage from "./PropertyImage";
import "./VerificationWorkspace.css";

export type NavSectionItem = { id: string; label: string; highlight?: boolean; count?: number };

const MISSING = "—";

export const formatMoney = (value?: number) =>
  value != null && Number.isFinite(value)
    ? "₹" + value.toLocaleString("en-IN", { maximumFractionDigits: 0 })
    : MISSING;

export const formatMeasure = (value?: number, unit = "sq ft") =>
  value != null && Number.isFinite(value)
    ? value.toLocaleString("en-IN") + " " + unit
    : undefined;

export const formatDate = (value?: string, withTime = true) => {
  if (!value || !Number.isFinite(Date.parse(value))) return undefined;
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  });
};

export const capitalize = (value?: string) => {
  const clean = value?.trim();
  if (!clean) return undefined;
  return clean.charAt(0).toUpperCase() + clean.slice(1);
};

export const cleanPlace = (parts: (string | undefined)[]) =>
  parts
    .map(part => part?.trim())
    .filter((part): part is string => Boolean(part))
    .filter((part, idx, arr) => arr.findIndex(item => item.toLowerCase() === part.toLowerCase()) === idx)
    .join(", ");

const personName = (value: Listing["assignedAdvisorId"]) =>
  typeof value === "string" ? value : value?.name;

const initialsOf = (name?: string) => {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

const shortId = (id: string) => (id.length > 14 ? `${id.slice(0, 8)}…${id.slice(-5)}` : id);

const roleWorkspaceLabel: Record<UserRole, string> = {
  admin: "Admin review",
  advisor: "Advisor inspection",
  verifier: "Verifier inspection",
  user: "Owner workspace",
  agent: "Agent listing",
  malikse: "MalikSe listing",
};

const BADGE_CHECKS = [
  ["identityVerified", "Identity verified", "verified-user"],
  ["documentsChecked", "Documents checked", "description"],
  ["siteVisited", "Site visited", "location-on"],
  ["lawyerReviewed", "Lawyer reviewed", "gavel"],
  ["fullyVerified", "Fully verified", "workspace-premium"],
] as const;

export function CopyPill({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  className = "",
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  async function handleCopy() {
    clearTimeout(timerRef.current);
    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
    timerRef.current = setTimeout(() => setState("idle"), 1600);
  }

  return (
    <button
      type="button"
      className={`vw-copy-pill ${state === "copied" ? "is-copied" : ""} ${className}`.trim()}
      onClick={handleCopy}
      aria-live="polite"
    >
      <MaterialIcons
        name={state === "copied" ? "check" : "content-copy"}
        size={13}
        color="currentColor"
      />
      <span>{state === "copied" ? copiedLabel : state === "failed" ? "Failed" : label}</span>
    </button>
  );
}

export function WorkspaceCard({
  title,
  subtitle,
  icon,
  action,
  badge,
  children,
  id,
  className = "",
}: React.PropsWithChildren<{
  title: string;
  subtitle?: string;
  icon: string;
  action?: ReactNode;
  badge?: ReactNode;
  id?: string;
  className?: string;
}>) {
  return (
    <section className={`vw-card ${className}`.trim()} id={id}>
      <header className="vw-card-head">
        <div className="vw-card-title-group">
          <span className="vw-icon" aria-hidden="true">
            <MaterialIcons name={icon} size={20} color="currentColor" />
          </span>
          <div className="vw-card-heading-copy">
            <h2>{title}</h2>
            {subtitle && <p className="vw-card-subtitle">{subtitle}</p>}
          </div>
        </div>
        {(badge || action) && (
          <div className="vw-card-head-right">
            {badge}
            {action}
          </div>
        )}
      </header>
      <div className="vw-card-body">{children}</div>
    </section>
  );
}

type KeyValueRow = readonly [string, ReactNode];

function KeyValueList({ items, columns = 2 }: { items: KeyValueRow[]; columns?: 1 | 2 }) {
  return (
    <dl className={`vw-kv-grid ${columns === 1 ? "is-single" : ""}`}>
      {items.map(([label, value]) => (
        <div className="vw-kv-row" key={label}>
          <dt>{label}</dt>
          <dd>{value == null || value === "" ? <span className="vw-dash">{MISSING}</span> : value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type GalleryEditOptions = {
  canReplace: boolean;
  replacingIndex: number | null;
  lockedReason?: string;
  feedback?: { tone: "ok" | "error"; text: string } | null;
  onReplace: (index: number, file?: File | null) => void;
};

function HeroGallery({
  photos,
  title,
  galleryEdit,
}: {
  photos: string[];
  title: string;
  galleryEdit?: GalleryEditOptions;
}) {
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const safeIndex = Math.min(index, Math.max(photos.length - 1, 0));
  const url = photos[safeIndex];
  const isReplacingCurrent = galleryEdit?.replacingIndex === safeIndex;
  const triggerReplace = () => {
    if (!galleryEdit?.canReplace || galleryEdit.replacingIndex !== null) return;
    fileInputRef.current?.click();
  };

  useEffect(() => {
    setZoomed(false);
  }, [safeIndex, lightboxOpen]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxOpen(false);
      else if (event.key === "ArrowLeft") setIndex(i => Math.max(0, i - 1));
      else if (event.key === "ArrowRight") setIndex(i => Math.min(photos.length - 1, i + 1));
      else if (event.key === "z" || event.key === "Z") setZoomed(v => !v);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxOpen, photos.length]);

  if (!photos.length) {
    return (
      <div className="vw-gallery-wrap">
        <div className="vw-gallery vw-gallery--empty">
          <div className="vw-gallery-placeholder">
            <span className="vw-gallery-placeholder-icon" aria-hidden="true">
              <MaterialIcons name="photo-library" size={28} color="currentColor" />
            </span>
            <strong>No listing photos uploaded</strong>
            <span>Photos added by the seller will appear here for inspection.</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="vw-gallery-wrap">
      <figure className="vw-gallery">
        {failed.includes(url) ? (
          <div className="vw-gallery-placeholder">
            <MaterialIcons name="broken-image" size={28} color="currentColor" />
            <strong>Photo unavailable</strong>
          </div>
        ) : (
          <button
            type="button"
            className="vw-gallery-stage-btn"
            onClick={() => setLightboxOpen(true)}
            aria-label={`Inspect photo ${safeIndex + 1} of ${photos.length} full screen`}
          >
            <PropertyImage
              source={{ uri: url }}
              thumbnailWidth={960}
              accessibilityLabel={`${title}, photo ${safeIndex + 1}`}
              resizeMode="cover"
              style={{ width: "100%", height: "100%" }}
              onError={() => setFailed(old => (old.includes(url) ? old : [...old, url]))}
            />
          </button>
        )}

        <div className="vw-gallery-top">
          <span className="vw-gallery-count" aria-live="polite">
            <MaterialIcons name="photo-camera" size={14} color="currentColor" />
            {safeIndex + 1} / {photos.length}
          </span>
          <div className="vw-gallery-top-actions">
            {galleryEdit?.canReplace && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: "none" }}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    galleryEdit.onReplace(safeIndex, file);
                  }}
                />
                <button
                  type="button"
                  className="vw-gallery-replace"
                  disabled={galleryEdit.replacingIndex !== null}
                  onClick={triggerReplace}
                  aria-label={`Replace photo ${safeIndex + 1}`}
                  title={`Replace photo ${safeIndex + 1}`}
                >
                  <MaterialIcons name="swap-horiz" size={16} color="currentColor" />
                  <span>{isReplacingCurrent ? "Replacing…" : "Replace"}</span>
                </button>
              </>
            )}
            {galleryEdit && !galleryEdit.canReplace && galleryEdit.lockedReason && (
              <span className="vw-gallery-locked" title={galleryEdit.lockedReason}>
                <MaterialIcons name="lock" size={13} color="currentColor" />
                <span>Locked</span>
              </span>
            )}
            {!failed.includes(url) && (
              <button
                type="button"
                className="vw-gallery-expand"
                onClick={() => setLightboxOpen(true)}
                aria-label="Open photo in full screen"
              >
                <MaterialIcons name="fullscreen" size={18} color="currentColor" />
                <span>Expand</span>
              </button>
            )}
          </div>
        </div>

        {isReplacingCurrent && (
          <div className="vw-gallery-uploading" role="status" aria-live="polite">
            <span className="vw-gallery-spinner" aria-hidden="true" />
            <span>Replacing photo {safeIndex + 1}…</span>
          </div>
        )}

        {photos.length > 1 && (
          <figcaption className="vw-gallery-nav">
            <button
              type="button"
              aria-label="Previous photo"
              disabled={safeIndex === 0}
              onClick={() => setIndex(i => Math.max(0, i - 1))}
            >
              <MaterialIcons name="chevron-left" size={20} color="currentColor" />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              disabled={safeIndex === photos.length - 1}
              onClick={() => setIndex(i => Math.min(photos.length - 1, i + 1))}
            >
              <MaterialIcons name="chevron-right" size={20} color="currentColor" />
            </button>
          </figcaption>
        )}
      </figure>

      {photos.length > 1 && (
        <div className="vw-thumbs" role="tablist" aria-label="Property thumbnails">
          {photos.slice(0, 6).map((thumbUrl, thumbIndex) => (
            <button
              key={thumbUrl + thumbIndex}
              type="button"
              role="tab"
              aria-selected={thumbIndex === safeIndex}
              aria-label={`Show photo ${thumbIndex + 1}`}
              className={`vw-thumb ${thumbIndex === safeIndex ? "is-active" : ""}`}
              onClick={() => setIndex(thumbIndex)}
            >
              <PropertyImage
                source={{ uri: thumbUrl }}
                thumbnailWidth={220}
                accessibilityLabel={`${title} thumbnail ${thumbIndex + 1}`}
                resizeMode="cover"
                style={{ width: "100%", height: "100%" }}
              />
            </button>
          ))}
          {photos.length > 6 && (
            <button
              type="button"
              className="vw-thumb vw-thumb--more"
              onClick={() => setLightboxOpen(true)}
              aria-label={`View all ${photos.length} photos`}
            >
              +{photos.length - 6}
            </button>
          )}
        </div>
      )}

      {galleryEdit?.feedback && (
        <div
          className={`vw-gallery-feedback ${galleryEdit.feedback.tone === "ok" ? "is-ok" : "is-error"}`}
          role="status"
          aria-live="polite"
        >
          <MaterialIcons
            name={galleryEdit.feedback.tone === "ok" ? "check-circle" : "error-outline"}
            size={14}
            color="currentColor"
          />
          <span>{galleryEdit.feedback.text}</span>
        </div>
      )}

      {lightboxOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="vw-lightbox"
            role="dialog"
            aria-modal="true"
            aria-label={`${title} photo viewer`}
            onClick={() => setLightboxOpen(false)}
          >
            <div className="vw-lightbox-card" onClick={e => e.stopPropagation()}>
              <header className="vw-lightbox-head">
                <div className="vw-lightbox-head-left">
                  <span className="vw-lightbox-badge" aria-hidden="true">
                    <MaterialIcons name="photo-camera" size={20} color="currentColor" />
                  </span>
                  <div className="vw-lightbox-titles">
                    <div className="vw-lightbox-title-row">
                      <h3>{title}</h3>
                      <span className="vw-lightbox-pill">
                        {safeIndex + 1} of {photos.length}
                      </span>
                    </div>
                    <p className="vw-lightbox-sub">
                      Listing photo preview · Click image to {zoomed ? "fit frame" : "zoom in"}
                    </p>
                  </div>
                </div>
                <div className="vw-lightbox-actions">
                  {galleryEdit?.canReplace && (
                    <button
                      type="button"
                      className="vw-lightbox-tool is-active"
                      disabled={galleryEdit.replacingIndex !== null}
                      onClick={triggerReplace}
                    >
                      <MaterialIcons name="swap-horiz" size={17} color="currentColor" />
                      <span>{isReplacingCurrent ? "Replacing…" : "Replace"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className={`vw-lightbox-tool ${zoomed ? "is-active" : ""}`}
                    disabled={failed.includes(url)}
                    onClick={() => setZoomed(v => !v)}
                  >
                    <MaterialIcons
                      name={zoomed ? "zoom-out" : "zoom-in"}
                      size={17}
                      color="currentColor"
                    />
                    <span>{zoomed ? "100% Fit" : "Zoom 1.75×"}</span>
                  </button>
                  <button
                    type="button"
                    className="vw-lightbox-close"
                    onClick={() => setLightboxOpen(false)}
                    aria-label="Close photo viewer"
                    title="Close (Esc)"
                  >
                    <MaterialIcons name="close" size={20} color="currentColor" />
                  </button>
                </div>
              </header>

              <div className={`vw-lightbox-stage ${zoomed ? "is-zoomed" : ""}`}>
                {photos.length > 1 && !zoomed && (
                  <>
                    <button
                      type="button"
                      className="vw-lightbox-arrow is-prev"
                      aria-label="Previous photo"
                      disabled={safeIndex === 0}
                      onClick={e => {
                        e.stopPropagation();
                        setIndex(i => Math.max(0, i - 1));
                      }}
                    >
                      <MaterialIcons name="chevron-left" size={24} color="currentColor" />
                    </button>
                    <button
                      type="button"
                      className="vw-lightbox-arrow is-next"
                      aria-label="Next photo"
                      disabled={safeIndex === photos.length - 1}
                      onClick={e => {
                        e.stopPropagation();
                        setIndex(i => Math.min(photos.length - 1, i + 1));
                      }}
                    >
                      <MaterialIcons name="chevron-right" size={24} color="currentColor" />
                    </button>
                  </>
                )}
                <div className="vw-lightbox-viewport site-scrollbar">
                  <div
                    className="vw-lightbox-canvas"
                    role="button"
                    tabIndex={0}
                    aria-label={zoomed ? "Zoom out photo" : "Zoom in photo"}
                    onClick={() => !failed.includes(url) && setZoomed(v => !v)}
                    onKeyDown={e => {
                      if ((e.key === "Enter" || e.key === " ") && !failed.includes(url)) {
                        e.preventDefault();
                        setZoomed(v => !v);
                      }
                    }}
                  >
                    {failed.includes(url) ? (
                      <div className="vw-lightbox-empty">
                        <MaterialIcons name="broken-image" size={28} color="currentColor" />
                        <strong>Photo unavailable</strong>
                        <span>This image could not be loaded.</span>
                      </div>
                    ) : (
                      <PropertyImage
                        source={{ uri: url }}
                        accessibilityLabel={`${title}, full size photo ${safeIndex + 1}`}
                        resizeMode="contain"
                        style={{ width: "100%", height: "100%" }}
                        onError={() => setFailed(old => (old.includes(url) ? old : [...old, url]))}
                      />
                    )}
                  </div>
                </div>
              </div>

              <footer className="vw-lightbox-foot">
                {photos.length > 1 ? (
                  <>
                    <div className="vw-lightbox-thumbs" role="tablist" aria-label="All property photos">
                      {photos.map((p, i) => (
                        <button
                          key={p + i}
                          type="button"
                          role="tab"
                          aria-selected={i === safeIndex}
                          aria-label={`Show photo ${i + 1}`}
                          className={`vw-lightbox-thumb ${i === safeIndex ? "is-active" : ""}`}
                          onClick={() => setIndex(i)}
                        >
                          <PropertyImage
                            source={{ uri: p }}
                            thumbnailWidth={180}
                            accessibilityLabel={`${title} thumbnail ${i + 1}`}
                            resizeMode="cover"
                            style={{ width: "100%", height: "100%" }}
                          />
                        </button>
                      ))}
                    </div>
                    <div className="vw-lightbox-nav">
                      <button
                        type="button"
                        disabled={safeIndex === 0}
                        onClick={() => setIndex(i => Math.max(0, i - 1))}
                      >
                        <MaterialIcons name="arrow-back" size={16} color="currentColor" />
                        <span>Previous</span>
                      </button>
                      <span className="vw-lightbox-counter" aria-live="polite">
                        {safeIndex + 1} / {photos.length}
                      </span>
                      <button
                        type="button"
                        disabled={safeIndex === photos.length - 1}
                        onClick={() => setIndex(i => Math.min(photos.length - 1, i + 1))}
                      >
                        <span>Next</span>
                        <MaterialIcons name="arrow-forward" size={16} color="currentColor" />
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="vw-lightbox-meta">
                      <span className="vw-lightbox-chip">
                        {zoomed ? "175% Zoomed" : "100% Fit"}
                      </span>
                      <span className="vw-lightbox-hint">
                        Press Esc or click outside to close
                      </span>
                    </div>
                    <button
                      type="button"
                      className="vw-lightbox-done"
                      onClick={() => setLightboxOpen(false)}
                    >
                      Close preview
                    </button>
                  </>
                )}
              </footer>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

function WorkspaceSatelliteMap({ property }: { property: Listing }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { lat, lng } = property.location ?? {};
  const validGps =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0);
  const points = property.parcelPoints;
  const hasBoundary = hasParcelBoundary(points);
  const canRenderMap = validGps || hasBoundary;

  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    if (!canRenderMap || !containerRef.current) return;
    let active = true;
    let map: import("leaflet").Map | undefined;

    import("leaflet")
      .then(module => {
        if (!active || !containerRef.current) return;
        const L = module.default || module;
        const fallbackLat = hasBoundary && points ? points[0].lat : lat;
        const fallbackLng = hasBoundary && points ? points[0].lng : lng;
        map = L.map(containerRef.current, { scrollWheelZoom: false, maxZoom: 20 }).setView(
          [fallbackLat, fallbackLng],
          17
        );
        addParcelBaseLayer(L, map).on("tileerror", () => {
          if (active) setTileError(true);
        });

        if (validGps) {
          L.circleMarker([lat, lng], {
            radius: 8,
            color: "#14263E",
            weight: 3,
            fillColor: "#FCC61C",
            fillOpacity: 1,
          }).addTo(map);
        }

        if (hasBoundary && points) {
          const polygon = L.polygon(
            points.map(pt => [pt.lat, pt.lng] as [number, number]),
            {
              color: "#FCC61C",
              weight: 3,
              dashArray: "7 5",
              fillColor: "#FCC61C",
              fillOpacity: 0.2,
            }
          ).addTo(map);
          const bounds = polygon.getBounds();
          if (validGps) bounds.extend([lat, lng]);
          map.fitBounds(bounds, { padding: [26, 26], maxZoom: 19 });
        }
      })
      .catch(() => {
        if (active) setTileError(true);
      });

    return () => {
      active = false;
      map?.remove();
    };
  }, [canRenderMap, validGps, hasBoundary, lat, lng, points]);

  const gpsText = validGps ? `${lat.toFixed(6)}, ${lng.toFixed(6)}` : "";

  if (!canRenderMap) {
    return (
      <div className="vw-map-empty">
        <span className="vw-map-empty-icon" aria-hidden="true">
          <MaterialIcons name="location-off" size={24} color="currentColor" />
        </span>
        <div>
          <strong>No map coordinates recorded</strong>
          <p>This listing does not have GPS coordinates or a parcel boundary polygon yet.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="vw-map-shell">
      <div className="vw-map-frame" ref={containerRef} aria-label="Satellite map of property location" />
      <div className="vw-map-overlay">
        <div className="vw-map-coords">
          <MaterialIcons name="my-location" size={15} color="currentColor" />
          <span>
            {tileError ? "Satellite tiles unavailable · " : ""}
            {validGps ? gpsText : `${points?.length || 0} boundary points`}
          </span>
          {hasBoundary && (
            <span className="vw-map-pill">{points?.length} parcel points</span>
          )}
        </div>
        {validGps && (
          <div className="vw-map-actions">
            <CopyPill value={`${lat}, ${lng}`} label="Copy GPS" />
            <a
              className="vw-map-ext"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`}
              target="_blank"
              rel="noreferrer"
            >
              <span>Open in Maps</span>
              <MaterialIcons name="open-in-new" size={14} color="currentColor" />
            </a>
          </div>
        )}
      </div>
    </div>
  );
}

function VerificationPipelineCard({ property, verifier = false }: { property: Listing; verifier?: boolean }) {
  const badges = property.badges;
  const completedBadges = BADGE_CHECKS.filter(([key]) => badges?.[key] === true).length;
  const percent = badges ? Math.round((completedBadges / BADGE_CHECKS.length) * 100) : 0;
  const nextBadge = BADGE_CHECKS.find(([key]) => badges?.[key] !== true);
  const circumference = 2 * Math.PI * 42;

  const hasAssignedStaff = Boolean(property.assignedAdvisorId || property.assignedVerifierId);
  const hasAnyReport = Boolean(property.advisorReview || property.verifierReview) && !(verifier && property.status === "pending");
  const isPublished = property.status === "verified" || property.status === "sold";
  const isBlocked = property.status === "rejected" || property.status === "correction_required";

  const stages = [
    {
      label: "Submitted",
      done: property.status !== "draft",
      active: property.status === "draft" || property.status === "queued",
      note: formatDate(property.createdAt, false) || "Listing filed",
    },
    {
      label: "Assigned",
      done: hasAssignedStaff || hasAnyReport || isPublished,
      active: property.status === "pending" && !hasAssignedStaff,
      note: hasAssignedStaff ? "Reviewer linked" : "Awaiting reviewer",
    },
    {
      label: verifier && property.status === "pending" ? "In review" : "Reviewed",
      done: hasAnyReport || isPublished,
      active: (property.status === "pending" || property.status === "advisor_verified") && hasAssignedStaff,
      note: isBlocked
        ? property.status === "rejected"
          ? "Rejected"
          : "Corrections requested"
        : hasAnyReport
          ? "Report filed"
          : "Pending inspection",
      warn: isBlocked,
    },
    {
      label: property.status === "sold" ? "Sold" : "Published",
      done: isPublished,
      active: false,
      note: verifier && property.status === "sold"
        ? formatDate(property.soldAt, false) || "Marked sold"
        : isPublished
        ? formatDate(property.firstPublishedAt, false) || "Live on MalikSe"
        : "After approval",
    },
  ];

  return (
    <WorkspaceCard
      id="sec-verification"
      title="Verification status & trust checks"
      subtitle={verifier ? undefined : "Lifecycle stage and completed MalikSe trust milestones"}
      icon="verified-user"
      badge={
        badges ? (
          <span className="vw-pill vw-pill--gold">
            {completedBadges} / {BADGE_CHECKS.length} checks
          </span>
        ) : (
          <span className="vw-pill">{statusLabels[property.status] || property.status}</span>
        )
      }
    >
      <ol className="vw-stepper" aria-label="Verification lifecycle stages">
        {stages.map((stage, idx) => (
          <li
            key={stage.label}
            className={`vw-step ${stage.done ? "is-done" : ""} ${stage.active ? "is-active" : ""} ${stage.warn ? "is-warn" : ""}`}
          >
            <span className="vw-step-node" aria-hidden="true">
              {stage.warn ? (
                <MaterialIcons name="priority-high" size={14} color="currentColor" />
              ) : stage.done ? (
                <MaterialIcons name="check" size={14} color="currentColor" />
              ) : (
                idx + 1
              )}
            </span>
            <div className="vw-step-copy">
              <strong>{stage.label}</strong>
              <span>{stage.note}</span>
            </div>
          </li>
        ))}
      </ol>

      {badges && (
        <div className="vw-badges-panel">
          <div className="vw-ring-summary">
            <div className="vw-ring" aria-hidden="true">
              <svg viewBox="0 0 100 100">
                <circle className="vw-ring-track" cx="50" cy="50" r="42" />
                <circle
                  className="vw-ring-fill"
                  cx="50"
                  cy="50"
                  r="42"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - percent / 100)}
                />
              </svg>
              <strong>{percent}%</strong>
            </div>
            <div className="vw-ring-copy">
              <span className="vw-ring-kicker">Trust score</span>
              <h3>{nextBadge ? `Next: ${nextBadge[1]}` : "All verification badges earned"}</h3>
              <p>
                {completedBadges === BADGE_CHECKS.length
                  ? "Every verification milestone on this listing is complete."
                  : `${BADGE_CHECKS.length - completedBadges} milestone${BADGE_CHECKS.length - completedBadges === 1 ? "" : "s"} remaining before full verification.`}
              </p>
            </div>
          </div>

          <div className="vw-badge-grid">
            {BADGE_CHECKS.map(([key, label, icon]) => {
              const checked = Boolean(badges[key]);
              return (
                <div key={key} className={`vw-badge-tile ${checked ? "is-checked" : ""}`}>
                  <span className="vw-badge-tile-icon" aria-hidden="true">
                    <MaterialIcons name={checked ? "check" : icon} size={15} color="currentColor" />
                  </span>
                  <div className="vw-badge-tile-text">
                    <strong>{label}</strong>
                    <span>{checked ? "Completed" : "Pending"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </WorkspaceCard>
  );
}

export function WorkspaceLayout({
  inspection,
  role,
  property,
  loading,
  busy,
  error,
  refresh,
  navItems = [],
  docsCount = 0,
  galleryEdit,
  children,
}: React.PropsWithChildren<{
  role: UserRole;
  property: Listing | null;
  inspection?: { checked: number; total: number };
  loading: boolean;
  busy: boolean;
  error: string;
  refresh: () => void;
  navItems?: NavSectionItem[];
  docsCount?: number;
  galleryEdit?: GalleryEditOptions;
}>) {
  const formattedType = capitalize(property?.type);
  const title =
    capitalize(property?.title) ||
    [formattedType, property?.location?.district?.trim()].filter(Boolean).join(" in ") ||
    "Property details";
  const where = cleanPlace([
    property?.location?.block,
    property?.location?.district,
    property?.location?.state,
  ]);
  const fullWhere = property?.location?.pincode
    ? [where, property.location.pincode].filter(Boolean).join(" · ")
    : where;
  const photos = property?.media?.photos?.filter(Boolean) || [];

  const pricePerSqFt =
    property && property.totalArea > 0 && Number.isFinite(property.price)
      ? Math.round(property.price / property.totalArea)
      : undefined;

  const badgeCount = property?.badges
    ? BADGE_CHECKS.filter(([key]) => property.badges?.[key] === true).length
    : undefined;

  const [activeNav, setActiveNav] = useState<string>(navItems[0]?.id || "sec-overview");
  const selectedSection = useRef("");
  const navIdsKey = useMemo(() => navItems.map(n => n.id).join(","), [navItems]);

  useEffect(() => {
    if (!property || !navItems.length) return;
    setActiveNav(navItems[0].id);
    let raf = 0;

    const updateActive = () => {
      raf = 0;
      const threshold = 160;
      let nearest = -Infinity;
      let current = navItems[0].id;
      for (const item of navItems) {
        const el = document.getElementById(item.id);
        if (!el) continue;
        const top = el.getBoundingClientRect().top;
        if (top <= threshold && (role !== "verifier" || top > nearest || (top === nearest && selectedSection.current === item.id))) {
          nearest = top;
          current = item.id;
        }
      }
      setActiveNav(current);
    };

    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(updateActive);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    updateActive();
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.cancelAnimationFrame(raf);
    };
  }, [property, navIdsKey, role]);

  const scrollToSection = (id: string) => {
    selectedSection.current = id;
    setActiveNav(id);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="vw-shell" data-role={role}>
      <AppHeader desktopMinWidth={role === "verifier" ? 1120 : undefined} showBack={false} showNavLinks showPostPropertyBtn />
      <main className="vw-page">
        <header className="vw-hero">
          <div className="vw-hero-ornament" aria-hidden="true" />
          <div className="vw-wrap">
            <div className="vw-toolbar">
              <div className="vw-toolbar-left">
                <Link
                  className="vw-back"
                  to={["user", "agent", "malikse"].includes(role) ? "/my-properties" : `/${role}/properties`}
                >
                  <MaterialIcons name="arrow-back" size={16} color="currentColor" />
                  <span>{["user", "agent", "malikse"].includes(role) ? "My properties" : "Verification queue"}</span>
                </Link>
                {role !== "verifier" && <span className="vw-role-chip">{roleWorkspaceLabel[role] || "Workspace"}</span>}
              </div>

              <div className="vw-toolbar-right">
                {property && property.status === "verified" && (
                  <Link className="vw-ghost-btn" to={`/property/${property._id}`}>
                    <span>View live listing</span>
                    <MaterialIcons name="open-in-new" size={15} color="currentColor" />
                  </Link>
                )}
                <button
                  type="button"
                  className={`vw-refresh ${loading || busy ? "is-busy" : ""}`}
                  disabled={loading || busy}
                  onClick={refresh}
                >
                  <MaterialIcons name="refresh" size={17} color="currentColor" />
                  <span>{loading ? "Refreshing…" : "Refresh"}</span>
                </button>
              </div>
            </div>

            <div className="vw-lead">
              <div className="vw-lead-copy">
                <div className="vw-eyebrow-row">
                  <p className="vw-eyebrow">Verification workspace</p>
                  {role !== "verifier" && formattedType && <span className="vw-type-pill">{formattedType}</span>}
                </div>

                <h1>{property ? title : loading ? "Loading property…" : "Property details"}</h1>

                {property && (
                  <>
                    <div className="vw-meta">
                      {property.status && (
                        <span className="vw-badge" data-status={property.status}>
                          <i className="vw-status-dot" aria-hidden="true" />
                          {statusLabels[property.status] || property.status}
                        </span>
                      )}
                      {fullWhere && (
                        <span className="vw-place">
                          <MaterialIcons name="location-on" size={16} color="currentColor" />
                          {fullWhere}
                        </span>
                      )}
                    </div>

                    <div className="vw-hero-strip">
                      {role !== "verifier" && <div className="vw-id-chip" title={property._id}>
                        <span className="vw-id-label">ID</span>
                        <code>{shortId(property._id)}</code>
                        <CopyPill value={property._id} label="Copy" />
                      </div>}

                      {formatDate(property.firstPublishedAt, false) && (
                        <span className="vw-strip-item">
                          <MaterialIcons name="event-available" size={15} color="currentColor" />
                          Published {formatDate(property.firstPublishedAt, false)}
                        </span>
                      )}

                      {!property.firstPublishedAt && formatDate(property.createdAt, false) && (
                        <span className="vw-strip-item">
                          <MaterialIcons name="schedule" size={15} color="currentColor" />
                          Listed {formatDate(property.createdAt, false)}
                        </span>
                      )}

                      <span className="vw-strip-item">
                        <MaterialIcons name="collections" size={15} color="currentColor" />
                        {photos.length} photo{photos.length === 1 ? "" : "s"} · {docsCount} doc
                        {docsCount === 1 ? "" : "s"}
                      </span>
                    </div>
                  </>
                )}
              </div>

              <HeroGallery key={property?._id || "empty"} photos={photos} title={title} galleryEdit={galleryEdit} />
            </div>
          </div>
        </header>

        <div className="vw-wrap vw-content">
          {property && (
            <section className="vw-kpis" aria-label="Key listing figures">
              <article className="vw-kpi vw-kpi--featured">
                <span className="vw-kpi-icon" aria-hidden="true">
                  <MaterialIcons name="currency-rupee" size={20} color="currentColor" />
                </span>
                <div className="vw-kpi-copy">
                  <span className="vw-kpi-label">Asking price</span>
                  <strong>{formatMoney(property.price)}</strong>
                  <span className="vw-kpi-sub">
                    {property.negotiable == null
                      ? "Pricing unspecified"
                      : property.negotiable
                        ? "Negotiable pricing"
                        : "Fixed price"}
                  </span>
                </div>
              </article>

              <article className="vw-kpi">
                <span className="vw-kpi-icon" aria-hidden="true">
                  <MaterialIcons name="trending-up" size={20} color="currentColor" />
                </span>
                <div className="vw-kpi-copy">
                  <span className="vw-kpi-label">Rate per sq ft</span>
                  <strong>{pricePerSqFt != null ? `${formatMoney(pricePerSqFt)}` : MISSING}</strong>
                  <span className="vw-kpi-sub">
                    {pricePerSqFt != null ? "Calculated on total area" : "Add area to calculate"}
                  </span>
                </div>
              </article>

              <article className="vw-kpi">
                <span className="vw-kpi-icon" aria-hidden="true">
                  <MaterialIcons name="square-foot" size={20} color="currentColor" />
                </span>
                <div className="vw-kpi-copy">
                  <span className="vw-kpi-label">Total area</span>
                  <strong>{formatMeasure(property.totalArea) || MISSING}</strong>
                  <span className="vw-kpi-sub">
                    Sellable: {formatMeasure(property.sellableArea) || MISSING}
                  </span>
                </div>
              </article>

              <article className="vw-kpi">
                <span className="vw-kpi-icon" aria-hidden="true">
                  <MaterialIcons name="verified-user" size={20} color="currentColor" />
                </span>
                <div className="vw-kpi-copy">
                  {inspection ? <>
                    <span className="vw-kpi-label">Inspection</span>
                    <strong>{inspection.checked} / {inspection.total} checks</strong>
                    <button type="button" className="vw-review-jump" onClick={() => scrollToSection("sec-inspection")}>Go to review →</button>
                  </> : <>
                  <span className="vw-kpi-label">Verification</span>
                  <strong>
                    {badgeCount != null
                      ? `${badgeCount} / ${BADGE_CHECKS.length} checks`
                      : capitalize(property.status.replace(/_/g, " ")) || MISSING}
                  </strong>
                  <span className="vw-kpi-sub">
                    {badgeCount != null
                      ? badgeCount === BADGE_CHECKS.length
                        ? "All trust badges earned"
                        : `${Math.round((badgeCount / BADGE_CHECKS.length) * 100)}% complete`
                      : statusLabels[property.status] || "In workflow"}
                  </span>
                  </>}
                </div>
              </article>
            </section>
          )}

          {property && navItems.length > 0 && (
            <nav className="vw-subnav" data-role={role} aria-label="Workspace sections">
              {navItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className={`vw-subnav-pill ${activeNav === item.id ? "is-active" : ""} ${item.highlight ? "is-highlight" : ""}`}
                  aria-current={activeNav === item.id ? "location" : undefined}
                  onClick={() => scrollToSection(item.id)}
                >
                  <span>{item.label}</span>
                  {item.count != null && <span className="vw-subnav-count">{item.count}</span>}
                </button>
              ))}
            </nav>
          )}

          {error && (
            <div className="vw-alert vw-alert--danger" role="alert">
              <span className="vw-alert-icon" aria-hidden="true">
                <MaterialIcons name="error-outline" size={20} color="currentColor" />
              </span>
              <div>
                <strong>Something went wrong</strong>
                <p>{error}</p>
              </div>
            </div>
          )}

          {loading && (
            <div className="vw-skeleton-grid" role="status" aria-busy="true">
              <div className="vw-card vw-skeleton-card">
                <div className="vw-skeleton-line is-short" />
                <div className="vw-skeleton-line is-wide" />
                <div className="vw-skeleton-line" />
              </div>
              <div className="vw-card vw-skeleton-card">
                <div className="vw-skeleton-line is-short" />
                <div className="vw-skeleton-line" />
                <div className="vw-skeleton-line is-wide" />
              </div>
            </div>
          )}

          {children}
        </div>
      </main>
      <WebFooter />
    </div>
  );
}

export function ListingOverview({
  verifier = false,
  property: p,
  documents,
  docsCount = 0,
  canReassign = false,
  leftExtras,
  rightExtras,
}: {
  verifier?: boolean;
  property: Listing;
  documents: ReactNode;
  docsCount?: number;
  canReassign?: boolean;
  leftExtras?: ReactNode;
  rightExtras?: ReactNode;
}) {
  const loc = p.location;
  const owner = typeof p.ownerId === "object" ? p.ownerId : undefined;
  const ownerDisplay = owner?.name || (typeof p.ownerId === "string" ? p.ownerId : "Unknown seller");
  const advisorName = personName(p.assignedAdvisorId);
  const verifierName = personName(p.assignedVerifierId);

  const featureHighlights = [
    p.bedrooms != null ? { icon: "bed", label: "Bedrooms", value: String(p.bedrooms) } : null,
    p.bathrooms != null ? { icon: "bathtub", label: "Bathrooms", value: String(p.bathrooms) } : null,
    p.furnishing ? { icon: "chair", label: "Furnishing", value: capitalize(p.furnishing)! } : null,
    p.roadWidth != null ? { icon: "add-road", label: "Road width", value: `${p.roadWidth} ft` } : null,
  ].filter((item): item is { icon: string; label: string; value: string } => Boolean(item));

  const disclosures = [
    {
      label: "Possession",
      value: p.disclosures?.possessionStatus || MISSING,
      tone: "neutral" as const,
      icon: "vpn-key",
    },
    {
      label: "Loan declared",
      value:
        p.disclosures?.hasLoan == null
          ? MISSING
          : p.disclosures.hasLoan
            ? "Yes · Loan active"
            : "No · Clear",
      tone:
        p.disclosures?.hasLoan == null
          ? ("neutral" as const)
          : p.disclosures.hasLoan
            ? ("warn" as const)
            : ("ok" as const),
      icon: p.disclosures?.hasLoan ? "account-balance" : "check-circle",
    },
    {
      label: "Dispute declared",
      value:
        p.disclosures?.hasDispute == null
          ? MISSING
          : p.disclosures.hasDispute
            ? "Yes · Dispute flagged"
            : "No · Clear",
      tone:
        p.disclosures?.hasDispute == null
          ? ("neutral" as const)
          : p.disclosures.hasDispute
            ? ("danger" as const)
            : ("ok" as const),
      icon: p.disclosures?.hasDispute ? "gavel" : "verified",
    },
  ];

  const dates: KeyValueRow[] = [
    ["Created", formatDate(p.createdAt)],
    ["First published", formatDate(p.firstPublishedAt)],
    ["Last updated", formatDate(p.updatedAt)],
    ...(p.soldAt ? ([["Marked sold", formatDate(p.soldAt)]] as KeyValueRow[]) : []),
  ];

  const allBoundaryText = p.parcelPoints?.map((pt, i) => `${i + 1}. ${pt.lat}, ${pt.lng}`).join("\n") || "";

  const overview = (
    <WorkspaceCard
      id="sec-overview"
      title="Listing details & disclosures"
      subtitle={verifier ? undefined : "Core specifications, record identifiers, and owner declarations"}
      icon="home"
    >
      {p.description && (
        <div className="vw-description-box">
          <span className="vw-section-label">Seller description</span>
          <p className="vw-description">{p.description}</p>
        </div>
      )}

      {featureHighlights.length > 0 && (
        <div className="vw-feature-chips">
          {featureHighlights.map(feat => (
            <div className="vw-feature-chip" key={feat.label}>
              <span className="vw-feature-chip-icon" aria-hidden="true">
                <MaterialIcons name={feat.icon} size={18} color="currentColor" />
              </span>
              <div>
                <strong>{feat.value}</strong>
                <span>{feat.label}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={verifier ? "vw-review-facts" : undefined}>
        <KeyValueList
          items={[
            ["Property type", capitalize(p.type)],
            ...(verifier ? [] : [[
              "Property ID",
              <span className="vw-inline-id">
                <code>{p._id}</code>
                <CopyPill value={p._id} label="Copy" />
              </span>,
            ]] as KeyValueRow[]),
            ["Sellable area", formatMeasure(p.sellableArea)],
            ["Total area", formatMeasure(p.totalArea)],
            [
              "Pricing terms",
              p.negotiable == null ? undefined : (
                <span className={`vw-chip ${p.negotiable ? "vw-chip--ok" : "vw-chip--muted"}`}>
                  {p.negotiable ? "Negotiable" : "Fixed price"}
                </span>
              ),
            ],
            ...(verifier ? [] : dates),
          ]}
        />
      </div>
      {verifier && (
        <div className="vw-review-dates">
          <span className="vw-section-label">Listing dates</span>
          <KeyValueList items={dates} columns={1} />
        </div>
      )}

      <div className="vw-disclosures-section">
        <span className="vw-section-label">Owner disclosures</span>
        <div className="vw-disclosure-grid">
          {disclosures.map(item => (
            <div key={item.label} className={`vw-disclosure-card is-${item.tone}`}>
              <span className="vw-disclosure-icon" aria-hidden="true">
                <MaterialIcons name={item.icon} size={18} color="currentColor" />
              </span>
              <div>
                <small>{item.label}</small>
                <strong>{item.value}</strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceCard>
  );
  const location = (
    <WorkspaceCard
      id="sec-location"
      title="Location, map & land records"
      subtitle={verifier ? undefined : "Verified coordinates, administrative address, and Bihar land identifiers"}
      icon="map"
    >
      <WorkspaceSatelliteMap property={p} />

      <div className="vw-subsection">
        <span className="vw-section-label">Address & jurisdiction</span>
        <KeyValueList
          items={[
            ["Street address", p.streetAddress],
            ["Block", loc?.block?.trim()],
            ["District", loc?.district?.trim()],
            ["State", loc?.state?.trim()],
            ["PIN code", loc?.pincode?.trim()],
            ["Mauza", loc?.mauza?.trim()],
            ["Police station", loc?.policeStation?.trim()],
          ]}
        />
      </div>

      <div className="vw-subsection">
        <span className="vw-section-label">Land registry & access</span>
        <KeyValueList
          items={[
            ["Khata number", p.khata?.trim()],
            ["Khesra number", p.khesra?.trim()],
            ["Holding number", p.holdingNumber?.trim()],
            ["Boundary / Chauhaddi", p.boundary?.trim()],
            ["Road width", formatMeasure(p.roadWidth, "ft")],
          ]}
        />
      </div>

      {!!p.parcelPoints?.length && (
        <details className="vw-boundary">
          <summary>
            <span className="vw-boundary-title">
              <MaterialIcons name="polyline" size={17} color="currentColor" />
              Recorded parcel boundary points ({p.parcelPoints.length})
            </span>
            <MaterialIcons name="expand-more" size={18} color="currentColor" />
          </summary>
          <div className="vw-boundary-body">
            <div className="vw-boundary-bar">
              <span>Polygon vertices in capture order</span>
              <CopyPill value={allBoundaryText} label="Copy coordinates" />
            </div>
            <ol className="vw-boundary-list">
              {p.parcelPoints.map((pt, i) => (
                <li key={i}>
                  <span>#{i + 1}</span>
                  <code>
                    {pt.lat.toFixed(6)}, {pt.lng.toFixed(6)}
                  </code>
                </li>
              ))}
            </ol>
          </div>
        </details>
      )}
    </WorkspaceCard>
  );
  const contactsAndFiles = (
    <>
    <WorkspaceCard
      id="sec-people"
      title="Seller & review team"
      subtitle={verifier ? undefined : "Listing owner and assigned verification staff"}
      icon="people"
      action={
        canReassign ? (
          <a className="vw-card-link" href="#assignment">
            Reassign ↓
          </a>
        ) : undefined
      }
    >
      <div className="vw-people-list">
        <div className="vw-person-card">
          <span className="vw-avatar vw-avatar--navy" aria-hidden="true">
            {initialsOf(ownerDisplay)}
          </span>
          <div className="vw-person-copy">
            <div className="vw-person-top">
              <span className="vw-person-role">Seller</span>
            </div>
            <strong>{ownerDisplay}</strong>
            {owner?.mobile ? (
              <a className="vw-person-meta vw-person-tel" href={`tel:${owner.mobile}`}>
                <MaterialIcons name="call" size={13} color="currentColor" />
                {owner.mobile}
              </a>
            ) : (
              <span className="vw-person-meta">Phone not provided</span>
            )}
          </div>
        </div>

        <div className="vw-person-card">
          <span
            className={`vw-avatar ${advisorName ? "vw-avatar--gold" : "vw-avatar--muted"}`}
            aria-hidden="true"
          >
            {advisorName ? (
              initialsOf(advisorName)
            ) : (
              <MaterialIcons name="person-outline" size={18} color="currentColor" />
            )}
          </span>
          <div className="vw-person-copy">
            <div className="vw-person-top">
              <span className="vw-person-role">Advisor</span>
              <span className={`vw-assign-pill ${advisorName ? "is-assigned" : "is-open"}`}>
                {advisorName ? "Assigned" : "Unassigned"}
              </span>
            </div>
            <strong>{advisorName || "Awaiting assignment"}</strong>
            <span className="vw-person-meta">Field & document advisor</span>
          </div>
        </div>

        <div className="vw-person-card">
          <span
            className={`vw-avatar ${verifierName ? "vw-avatar--ok" : "vw-avatar--muted"}`}
            aria-hidden="true"
          >
            {verifierName ? (
              initialsOf(verifierName)
            ) : (
              <MaterialIcons name="verified-user" size={18} color="currentColor" />
            )}
          </span>
          <div className="vw-person-copy">
            <div className="vw-person-top">
              <span className="vw-person-role">Verifier</span>
              <span className={`vw-assign-pill ${verifierName ? "is-assigned" : "is-open"}`}>
                {verifierName ? "Assigned" : "Unassigned"}
              </span>
            </div>
            <strong>{verifierName || "Awaiting assignment"}</strong>
            <span className="vw-person-meta">Final verification reviewer</span>
          </div>
        </div>
      </div>
    </WorkspaceCard>

    <WorkspaceCard
      id="sec-documents"
      title="Documents & media"
      subtitle={verifier ? undefined : "Uploaded registry papers, proofs, and video walkthroughs"}
      icon="folder-open"
      badge={
        <span className="vw-pill">
          {docsCount} file{docsCount === 1 ? "" : "s"}
        </span>
      }
    >
      {documents}

      {!!p.media?.videos?.length && (
        <div className="vw-video-section">
          <span className="vw-section-label">
            Property videos ({p.media.videos.length})
          </span>
          <div className="vw-video-list">
            {p.media.videos.map((url, i) => (
              <a
                className="vw-doc-item"
                key={url + i}
                href={url}
                target="_blank"
                rel="noreferrer"
              >
                <span className="vw-doc-icon vw-doc-icon--video" aria-hidden="true">
                  <MaterialIcons name="play-circle-outline" size={20} color="currentColor" />
                </span>
                <div className="vw-doc-meta">
                  <strong>Property video {i + 1}</strong>
                  <span>Opens external media player</span>
                </div>
                <span className="vw-doc-cta">
                  Watch <MaterialIcons name="open-in-new" size={13} color="currentColor" />
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </WorkspaceCard>
    </>
  );

  if (verifier) return (
    <div className="vw-stack vw-review-layout">
      <VerificationPipelineCard property={p} verifier />
      <div className="vw-columns">
        {overview}
        <aside className="vw-stack vw-stack--rail">{contactsAndFiles}</aside>
      </div>
      <div className="vw-columns">
        {location}
        <aside className="vw-stack vw-stack--rail">{rightExtras}</aside>
      </div>
      {leftExtras}
    </div>
  );

  return (
    <div className="vw-columns">
      <div className="vw-stack vw-stack--main">
        <VerificationPipelineCard property={p} />
        {overview}
        {location}
        {leftExtras}
      </div>
      <aside className="vw-stack vw-stack--rail">
        {contactsAndFiles}
        {rightExtras}
      </aside>
    </div>
  );
}
