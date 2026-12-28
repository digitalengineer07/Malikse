import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Platform, StyleSheet } from "react-native";
import { MaterialIcons } from "@/web/icons";
import PropertyImage from "./PropertyImage";
import "./PropertyLightbox.css";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3.5;
const ZOOM_STEP = 0.5;
const SWIPE_THRESHOLD_PX = 50;

export interface PropertyLightboxProps {
  open: boolean;
  title: string;
  photos: string[];
  selectedIndex: number;
  getFallbackUrl: (index: number) => string;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export default function PropertyLightbox({
  open,
  title,
  photos,
  selectedIndex,
  getFallbackUrl,
  onSelectIndex,
  onClose,
}: PropertyLightboxProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const thumbsRef = useRef<HTMLDivElement | null>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const dragStartRef = useRef<{ x: number; y: number; originX: number; originY: number } | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const prevFocusedRef = useRef<HTMLElement | null>(null);

  const total = photos.length;
  const safeIndex = total > 0 ? clamp(selectedIndex, 0, total - 1) : 0;
  const activeUrl = photos[safeIndex] || "";

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setDragging(false);
    dragStartRef.current = null;
  }, []);

  const clampPan = useCallback((nextX: number, nextY: number, nextZoom: number) => {
    if (nextZoom <= 1) return { x: 0, y: 0 };
    const stage = stageRef.current;
    const width = stage?.clientWidth || 800;
    const height = stage?.clientHeight || 600;
    const maxX = Math.max(80, ((nextZoom - 1) * width) / 2);
    const maxY = Math.max(80, ((nextZoom - 1) * height) / 2);
    return { x: clamp(nextX, -maxX, maxX), y: clamp(nextY, -maxY, maxY) };
  }, []);

  const applyZoom = useCallback(
    (target: number) => {
      const next = Math.round(clamp(target, MIN_ZOOM, MAX_ZOOM) * 100) / 100;
      setZoom(next);
      setPan((prev) => clampPan(prev.x, prev.y, next));
    },
    [clampPan]
  );

  const goPrev = useCallback(() => {
    if (total <= 1) return;
    resetView();
    onSelectIndex((safeIndex + total - 1) % total);
  }, [total, safeIndex, onSelectIndex, resetView]);

  const goNext = useCallback(() => {
    if (total <= 1) return;
    resetView();
    onSelectIndex((safeIndex + 1) % total);
  }, [total, safeIndex, onSelectIndex, resetView]);

  // Reset zoom/pan whenever active photo changes or viewer opens.
  useEffect(() => {
    resetView();
  }, [safeIndex, open, resetView]);

  // Keep active thumbnail visible by scrolling ONLY the filmstrip container (never the page or modal).
  useEffect(() => {
    if (!open) return;
    const container = thumbsRef.current;
    const activeThumb = thumbRefs.current[safeIndex];
    if (!container || !activeThumb) return;
    if (container.scrollWidth <= container.clientWidth) return;
    const targetLeft =
      activeThumb.offsetLeft - container.clientWidth / 2 + activeThumb.offsetWidth / 2;
    container.scrollTo({
      left: Math.max(0, Math.min(targetLeft, container.scrollWidth - container.clientWidth)),
      behavior: "smooth",
    });
  }, [open, safeIndex]);

  // Lock background scroll & manage focus return without triggering browser scroll jumps.
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    prevFocusedRef.current = document.activeElement as HTMLElement | null;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    const raf = requestAnimationFrame(() =>
      closeBtnRef.current?.focus({ preventScroll: true })
    );

    return () => {
      cancelAnimationFrame(raf);
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      prevFocusedRef.current?.focus?.({ preventScroll: true });
    };
  }, [open]);

  // Keyboard shortcuts: Esc close, ←/→ navigate, +/− zoom, 0 reset.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        applyZoom(zoom + ZOOM_STEP);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        applyZoom(zoom - ZOOM_STEP);
      } else if (e.key === "0") {
        e.preventDefault();
        resetView();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, zoom, onClose, goPrev, goNext, applyZoom, resetView]);

  if (!open || !activeUrl) return null;

  const isZoomed = zoom > 1.01;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    applyZoom(zoom + (e.deltaY < 0 ? 0.25 : -0.25));
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (isZoomed) resetView();
    else applyZoom(2);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (isZoomed) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      setDragging(true);
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } else {
      swipeStartRef.current = { x: e.clientX, y: e.clientY };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current || !isZoomed) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan(clampPan(dragStartRef.current.originX + dx, dragStartRef.current.originY + dy, zoom));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStartRef.current) {
      dragStartRef.current = null;
      setDragging(false);
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      return;
    }
    if (swipeStartRef.current && total > 1) {
      const dx = e.clientX - swipeStartRef.current.x;
      const dy = e.clientY - swipeStartRef.current.y;
      if (Math.abs(dx) >= SWIPE_THRESHOLD_PX && Math.abs(dx) > Math.abs(dy) * 1.4) {
        if (dx < 0) goNext();
        else goPrev();
      }
    }
    swipeStartRef.current = null;
  };

  const fallback = getFallbackUrl(safeIndex);

  const content = (
    <div
      className="ms-lb"
      role="dialog"
      aria-modal="true"
      aria-label={`Photo gallery viewer for ${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {/* Ambient blurred halo derived from the active photo */}
      <div className="ms-lb-ambient" aria-hidden="true">
        <PropertyImage
          source={{ uri: activeUrl }}
          fallbackUri={fallback}
          thumbnailWidth={320}
          isPublic
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      </div>
      <div className="ms-lb-scrim" aria-hidden="true" />

      {/* Header bar */}
      <header className="ms-lb-header">
        <div className="ms-lb-title-group">
          <span className="ms-lb-counter" aria-live="polite">
            {safeIndex + 1} / {total}
          </span>
          <span className="ms-lb-title" title={title}>
            {title}
          </span>
        </div>

        <div className="ms-lb-actions" role="toolbar" aria-label="Image controls">
          <div className="ms-lb-zoom-group">
            <button
              type="button"
              className="ms-lb-icon-btn"
              aria-label="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => applyZoom(zoom - ZOOM_STEP)}
            >
              <MaterialIcons name="zoom-out" size={19} color="#ffffff" />
            </button>
            <button
              type="button"
              className="ms-lb-zoom-readout"
              aria-label="Reset zoom to 100%"
              onClick={resetView}
              title="Reset zoom (0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              className="ms-lb-icon-btn"
              aria-label="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => applyZoom(zoom + ZOOM_STEP)}
            >
              <MaterialIcons name="zoom-in" size={19} color="#ffffff" />
            </button>
          </div>

          <a
            className="ms-lb-icon-btn ms-lb-open-link"
            href={activeUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open original photo in new tab"
            title="Open original"
          >
            <MaterialIcons name="open-in-new" size={18} color="#ffffff" />
          </a>

          <button
            ref={closeBtnRef}
            type="button"
            className="ms-lb-close"
            aria-label="Close fullscreen gallery"
            onClick={onClose}
            title="Close (Esc)"
          >
            <MaterialIcons name="close" size={22} color="#ffffff" />
          </button>
        </div>
      </header>

      {/* Main stage + side navigation */}
      <div
        className="ms-lb-body"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {total > 1 && (
          <button
            type="button"
            className="ms-lb-nav is-prev"
            aria-label="Previous photo"
            onClick={goPrev}
          >
            <MaterialIcons name="chevron-left" size={28} color="#ffffff" />
          </button>
        )}

        <div
          ref={stageRef}
          className={`ms-lb-stage${isZoomed ? " is-zoomed" : ""}${dragging ? " is-dragging" : ""}`}
          onWheel={handleWheel}
          onDoubleClick={handleDoubleClick}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          title={isZoomed ? "Drag to pan · Double-click to reset" : "Double-click or scroll to zoom"}
        >
          {/* Soft ambient fill inside the uniform stage so portrait & square images fill the frame cohesively */}
          <div className="ms-lb-stage-bg" aria-hidden="true">
            <PropertyImage
              source={{ uri: activeUrl }}
              fallbackUri={fallback}
              thumbnailWidth={320}
              isPublic
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          </div>
          <div className="ms-lb-stage-tint" aria-hidden="true" />
          <div
            className={`ms-lb-canvas${dragging ? " is-dragging" : ""}`}
            style={{
              transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            }}
          >
            <PropertyImage
              source={{ uri: activeUrl }}
              fallbackUri={fallback}
              thumbnailWidth={1600}
              isPublic
              style={StyleSheet.absoluteFill}
              resizeMode="contain"
            />
          </div>
        </div>

        {total > 1 && (
          <button
            type="button"
            className="ms-lb-nav is-next"
            aria-label="Next photo"
            onClick={goNext}
          >
            <MaterialIcons name="chevron-right" size={28} color="#ffffff" />
          </button>
        )}
      </div>

      {/* Bottom thumbnail filmstrip + shortcut hints */}
      <footer
        className="ms-lb-footer"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {total > 1 && (
          <div ref={thumbsRef} className="ms-lb-thumbs" role="tablist" aria-label="Property photo thumbnails">
            {photos.map((url, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={`${url}-${idx}`}
                  ref={(el) => {
                    thumbRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`View photo ${idx + 1} of ${total}`}
                  className={`ms-lb-thumb${active ? " is-active" : ""}`}
                  onClick={() => {
                    resetView();
                    onSelectIndex(idx);
                  }}
                >
                  <PropertyImage
                    source={{ uri: url }}
                    fallbackUri={getFallbackUrl(idx)}
                    thumbnailWidth={200}
                    isPublic
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                  />
                </button>
              );
            })}
          </div>
        )}
        <p className="ms-lb-hints" aria-hidden="true">
          {total > 1 ? "← / → Navigate  ·  " : ""}
          Scroll or double-click to zoom · 0 Reset · Esc Close
        </p>
      </footer>
    </div>
  );

  if (Platform.OS === "web" && typeof document !== "undefined") {
    return createPortal(content, document.body);
  }
  return content;
}
