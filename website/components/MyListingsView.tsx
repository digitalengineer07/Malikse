import React, { useMemo, useState } from "react";
import { MaterialIcons } from "@/web/icons";
import { FONT_DISPLAY, FONT_MONO } from "../constants/typography";
import PropertyImage from "./PropertyImage";
import { getFallbackPropertyPhotoUrl, resolvePropertyPhotoUrl } from "../src/utils/propertyImages";
import "./MyListings.css";

export interface MyListingsViewProps {
  listings: any[] | null;
  loading: boolean;
  error: string;
  nextCursor: string;
  onRefresh: () => void;
  onLoadMore: () => void;
  onPostNew: () => void;
  onEdit: (id: string) => void;
  onTrack: (id: string) => void;
  onViewLive: (id: string) => void;
}

type StatusGroup = "all" | "in_review" | "verified" | "action" | "sold";
type SortOrder = "newest" | "oldest" | "price_high" | "price_low";

const TYPE_LABELS: Record<string, { label: string; icon: string }> = {
  land: { label: "Plot", icon: "landscape" },
  flat: { label: "Flat", icon: "apartment" },
  house: { label: "House", icon: "home" },
  shop: { label: "Shop", icon: "storefront" },
  office: { label: "Office", icon: "business" },
};

function titleCase(value: string): string {
  return value
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ""))
    .join(" ");
}

function formatPrice(amount: number): string {
  const value = Number(amount || 0);
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(2)} Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)} Lakh`;
  return `₹${value.toLocaleString("en-IN")}`;
}

function formatPostedDate(iso?: string): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return "";
  return new Date(time).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function propertyTitle(item: any): string {
  if (item.title && String(item.title).trim()) return String(item.title).trim();
  const typeInfo = TYPE_LABELS[item.type]?.label || titleCase(item.type || "Property");
  const district = item.location?.district ? titleCase(String(item.location.district)) : "";
  return district ? `${typeInfo} in ${district}` : typeInfo;
}

function propertyLocation(item: any): string {
  const parts = [
    item.location?.mauza,
    item.location?.block,
    item.location?.district,
    item.location?.state,
  ]
    .filter((v) => typeof v === "string" && v.trim())
    .map((v) => titleCase(String(v)));
  const unique = parts.filter((part, idx) => parts.findIndex((p) => p.toLowerCase() === part.toLowerCase()) === idx);
  return unique.join(", ") || "Location details pending";
}

function statusMeta(status: string): {
  label: string;
  bg: string;
  border: string;
  color: string;
  icon: string;
  hint: string;
} {
  switch (status) {
    case "verified":
      return {
        label: "Verified & live",
        bg: "rgba(236, 253, 245, 0.96)",
        border: "#a7f3d0",
        color: "#0b7a38",
        icon: "verified",
        hint: "Live on MalikSe",
      };
    case "advisor_verified":
      return {
        label: "In verifier review",
        bg: "rgba(239, 246, 255, 0.96)",
        border: "#bfdbfe",
        color: "#1d4ed8",
        icon: "fact-check",
        hint: "Stage 2 of 2",
      };
    case "pending":
      return {
        label: "Pending advisor review",
        bg: "rgba(255, 246, 214, 0.96)",
        border: "#f2d26e",
        color: "#805400",
        icon: "hourglass-top",
        hint: "Stage 1 of 2",
      };
    case "queued":
      return {
        label: "Processing submission",
        bg: "rgba(255, 246, 214, 0.96)",
        border: "#f2d26e",
        color: "#805400",
        icon: "autorenew",
        hint: "Assigning review team…",
      };
    case "correction_required":
      return {
        label: "Correction required",
        bg: "rgba(255, 241, 242, 0.96)",
        border: "#fecdd3",
        color: "#be123c",
        icon: "error-outline",
        hint: "Update details and resubmit",
      };
    case "rejected":
      return {
        label: "Rejected",
        bg: "rgba(254, 242, 242, 0.96)",
        border: "#fecaca",
        color: "#b91c1c",
        icon: "cancel",
        hint: "Review feedback from verification team",
      };
    case "sold":
      return {
        label: "Sold",
        bg: "rgba(238, 242, 247, 0.96)",
        border: "#cbd5e1",
        color: "#14263e",
        icon: "check-circle",
        hint: "Deal marked completed",
      };
    default:
      return {
        label: "Draft",
        bg: "rgba(241, 245, 249, 0.96)",
        border: "#cbd5e1",
        color: "#475569",
        icon: "edit-note",
        hint: "Not submitted yet",
      };
  }
}

type StepState = "done" | "active" | "warn" | "idle";

function getPipelineSteps(status: string): Array<{ label: string; state: StepState }> {
  switch (status) {
    case "verified":
    case "sold":
      return [
        { label: "Submitted", state: "done" },
        { label: "Advisor", state: "done" },
        { label: "Verifier", state: "done" },
        { label: status === "sold" ? "Sold" : "Live", state: "done" },
      ];
    case "advisor_verified":
      return [
        { label: "Submitted", state: "done" },
        { label: "Advisor", state: "done" },
        { label: "Verifier", state: "active" },
        { label: "Live", state: "idle" },
      ];
    case "pending":
      return [
        { label: "Submitted", state: "done" },
        { label: "Advisor", state: "active" },
        { label: "Verifier", state: "idle" },
        { label: "Live", state: "idle" },
      ];
    case "queued":
      return [
        { label: "Submitted", state: "active" },
        { label: "Advisor", state: "idle" },
        { label: "Verifier", state: "idle" },
        { label: "Live", state: "idle" },
      ];
    case "correction_required":
      return [
        { label: "Submitted", state: "done" },
        { label: "Action", state: "warn" },
        { label: "Verifier", state: "idle" },
        { label: "Live", state: "idle" },
      ];
    case "rejected":
      return [
        { label: "Submitted", state: "done" },
        { label: "Declined", state: "warn" },
        { label: "Verifier", state: "idle" },
        { label: "Live", state: "idle" },
      ];
    default:
      return [
        { label: "Draft", state: "active" },
        { label: "Advisor", state: "idle" },
        { label: "Verifier", state: "idle" },
        { label: "Live", state: "idle" },
      ];
  }
}

function matchesGroup(status: string, group: StatusGroup): boolean {
  if (group === "all") return true;
  if (group === "in_review") return ["queued", "pending", "advisor_verified"].includes(status);
  if (group === "verified") return status === "verified";
  if (group === "action") return ["draft", "correction_required", "rejected"].includes(status);
  if (group === "sold") return status === "sold";
  return true;
}

export default function MyListingsView({
  listings,
  loading,
  error,
  nextCursor,
  onRefresh,
  onLoadMore,
  onPostNew,
  onEdit,
  onTrack,
  onViewLive,
}: MyListingsViewProps) {
  const [group, setGroup] = useState<StatusGroup>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortOrder>("newest");

  const items = Array.isArray(listings) ? listings : [];

  const counts = useMemo(() => {
    return {
      all: items.length,
      in_review: items.filter((p) => matchesGroup(p.status, "in_review")).length,
      verified: items.filter((p) => matchesGroup(p.status, "verified")).length,
      action: items.filter((p) => matchesGroup(p.status, "action")).length,
      sold: items.filter((p) => matchesGroup(p.status, "sold")).length,
    };
  }, [items]);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = items.filter((p) => {
      if (!matchesGroup(p.status, group)) return false;
      if (!term) return true;
      return [
        p.title,
        p.type,
        p.referenceCode,
        p._id,
        p.location?.district,
        p.location?.block,
        p.location?.mauza,
        p.location?.state,
      ].some((value) => String(value ?? "").toLowerCase().includes(term));
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sort === "price_high") return Number(b.price || 0) - Number(a.price || 0);
      if (sort === "price_low") return Number(a.price || 0) - Number(b.price || 0);
      const timeA = Date.parse(a.createdAt || "") || 0;
      const timeB = Date.parse(b.createdAt || "") || 0;
      return sort === "oldest" ? timeA - timeB : timeB - timeA;
    });
    return sorted;
  }, [items, group, query, sort]);

  const tabs: Array<{ id: StatusGroup; label: string; count: number; dot: string }> = [
    { id: "all", label: "All listings", count: counts.all, dot: "#14263e" },
    { id: "in_review", label: "In review", count: counts.in_review, dot: "#e8ae00" },
    { id: "verified", label: "Verified & live", count: counts.verified, dot: "#0b8a3e" },
    { id: "action", label: "Draft & action", count: counts.action, dot: "#dc2626" },
    ...(counts.sold > 0 ? [{ id: "sold" as StatusGroup, label: "Sold", count: counts.sold, dot: "#64748b" }] : []),
  ];

  const isInitialLoading = loading && listings === null;
  const hasFilters = group !== "all" || Boolean(query.trim());

  return (
    <section className="ml-page" aria-labelledby="ml-page-title">
      {/* Header */}
      <header className="ml-header">
        <div className="ml-header-copy">
          <h1 id="ml-page-title" className="ml-title" style={{ fontFamily: FONT_DISPLAY }}>
            Your Listings
          </h1>
          <p className="ml-subtitle">
            Track review progress, edit drafts, and manage every property in your portfolio.
          </p>
        </div>
        <div className="ml-header-actions">
          <button
            type="button"
            className="ml-btn-icon"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh listings"
          >
            <MaterialIcons
              name="refresh"
              size={18}
              color="#14263E"
              style={loading ? { opacity: 0.7 } : undefined}
            />
            <span>Refresh</span>
          </button>
          <button type="button" className="ml-btn-sun" onClick={onPostNew}>
            <MaterialIcons name="add" size={19} color="#14263E" />
            <span>Post new property</span>
          </button>
        </div>
      </header>

      {/* Error */}
      {error && (
        <div className="ml-error-banner" role="alert">
          <span>We could not load your listings: {error}</span>
          <button type="button" className="ml-btn-icon" onClick={onRefresh} disabled={loading}>
            Try again
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {isInitialLoading && (
        <div className="ml-grid" aria-busy="true" aria-label="Loading your listings">
          {[0, 1, 2].map((i) => (
            <div key={i} className="ml-skeleton-card">
              <div className="ml-skel ml-skel-media" />
              <div style={{ padding: 16, display: "grid", gap: 10 }}>
                <div className="ml-skel" style={{ height: 12, width: "42%" }} />
                <div className="ml-skel" style={{ height: 22, width: "78%" }} />
                <div className="ml-skel" style={{ height: 14, width: "58%" }} />
                <div className="ml-skel" style={{ height: 24, width: "38%", marginTop: 4 }} />
                <div className="ml-skel" style={{ height: 48, width: "100%", marginTop: 6 }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Loaded content */}
      {!isInitialLoading && items.length > 0 && (
        <>
          {/* Status summary filter tabs */}
          <div className="ml-stats-row" role="tablist" aria-label="Filter listings by status">
            {tabs.map((tab) => {
              const active = group === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`ml-stat-tab${active ? " is-active" : ""}`}
                  onClick={() => setGroup(tab.id)}
                >
                  <div className="ml-stat-top">
                    <span className="ml-stat-label">{tab.label}</span>
                    <span
                      className="ml-stat-dot"
                      style={{ backgroundColor: active ? "#fcc61c" : tab.dot }}
                      aria-hidden="true"
                    />
                  </div>
                  <span className="ml-stat-value">
                    {tab.count}
                    {nextCursor ? "+" : ""}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Sort Toolbar */}
          <div className="ml-toolbar">
            <div className="ml-search-wrap">
              <span className="ml-search-icon" aria-hidden="true">
                <MaterialIcons name="search" size={18} color="#64748B" />
              </span>
              <input
                type="search"
                className="ml-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by title, MS code, or district…"
                aria-label="Search your listings"
              />
              {query && (
                <button
                  type="button"
                  className="ml-search-clear"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                >
                  <MaterialIcons name="close" size={14} color="#14263E" />
                </button>
              )}
            </div>

            <div className="ml-toolbar-right">
              <span className="ml-result-count">
                Showing {visible.length} of {items.length}
                {nextCursor ? "+" : ""}
              </span>
              <select
                className="ml-sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as SortOrder)}
                aria-label="Sort listings"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="price_high">Price: High to Low</option>
                <option value="price_low">Price: Low to High</option>
              </select>
            </div>
          </div>

          {/* Property Grid */}
          {visible.length > 0 ? (
            <div className="ml-grid">
              {visible.map((p: any) => {
                const status = statusMeta(p.status);
                const typeInfo = TYPE_LABELS[p.type] || { label: titleCase(p.type || "Property"), icon: "home-work" };
                const photoUrl = resolvePropertyPhotoUrl(p);
                const fallbackUri = getFallbackPropertyPhotoUrl(p);
                const photoCount = Array.isArray(p.media?.photos) ? p.media.photos.length : 0;
                const refLabel = p.referenceCode ? String(p.referenceCode) : `#${String(p._id || "").slice(-6).toUpperCase()}`;
                const areaSqft = Number(p.totalArea || 0);
                const priceNum = Number(p.price || 0);
                const ratePerSqft = areaSqft > 0 && priceNum > 0 ? Math.round(priceNum / areaSqft) : 0;
                const kattha = p.type === "land" && areaSqft > 0 ? (areaSqft / 1361.25).toFixed(2) : null;
                const posted = formatPostedDate(p.createdAt);
                const steps = getPipelineSteps(p.status);
                const canEdit = ["draft", "correction_required"].includes(p.status);
                const isLive = p.status === "verified";

                return (
                  <article key={p._id} className="ml-card">
                    {/* Media */}
                    <div className="ml-media">
                      <PropertyImage
                        source={{ uri: photoUrl }}
                        fallbackUri={fallbackUri}
                        thumbnailWidth={640}
                        resizeMode="cover"
                        style={{ width: "100%", height: "100%" }}
                      />
                      <div className="ml-media-scrim" aria-hidden="true" />

                      <span
                        className="ml-status-badge"
                        style={{
                          backgroundColor: status.bg,
                          borderColor: status.border,
                          color: status.color,
                        }}
                      >
                        <MaterialIcons
                          name={status.icon as any}
                          size={14}
                          color={status.color}
                        />
                        {status.label}
                      </span>

                      <span className="ml-type-badge">
                        <MaterialIcons name={typeInfo.icon as any} size={13} color="#FCC61C" />
                        {typeInfo.label}
                      </span>

                      <span className="ml-ref-chip" style={{ fontFamily: FONT_MONO }}>
                        {refLabel}
                      </span>

                      {photoCount > 1 && (
                        <span className="ml-photo-count">
                          <MaterialIcons name="photo-library" size={12} color="#FFFFFF" />
                          {photoCount}
                        </span>
                      )}
                    </div>

                    {/* Body */}
                    <div className="ml-card-body">
                      {posted && (
                        <div className="ml-card-meta-row">
                          <span>Posted {posted}</span>
                          {p.negotiable ? (
                            <span style={{ color: "#0b7a38", fontWeight: 700 }}>Negotiable</span>
                          ) : null}
                        </div>
                      )}

                      <h2 className="ml-card-title" style={{ fontFamily: FONT_DISPLAY }}>
                        {propertyTitle(p)}
                      </h2>

                      <div className="ml-card-location" title={propertyLocation(p)}>
                        <MaterialIcons name="place" size={15} color="#64748B" />
                        <span>{propertyLocation(p)}</span>
                      </div>

                      <div className="ml-price-row">
                        <span className="ml-price">{formatPrice(priceNum)}</span>
                        {ratePerSqft > 0 && (
                          <span className="ml-rate">₹{ratePerSqft.toLocaleString("en-IN")} / sq ft</span>
                        )}
                      </div>

                      <div className="ml-specs-row">
                        {areaSqft > 0 && (
                          <span className="ml-spec-pill">
                            <MaterialIcons name="square-foot" size={13} color="#526174" />
                            {areaSqft.toLocaleString("en-IN")} sq ft
                          </span>
                        )}
                        {kattha && (
                          <span className="ml-spec-pill">
                            ≈ {kattha} Kattha
                          </span>
                        )}
                      </div>

                      {/* Verification Pipeline */}
                      <div className="ml-pipeline" aria-label={`Status: ${status.hint}`}>
                        <div className="ml-pipeline-head">
                          <span>Progress</span>
                          <span className="ml-pipeline-hint">{status.hint}</span>
                        </div>
                        <div className="ml-pipeline-steps">
                          {steps.map((step) => (
                            <div key={step.label} className={`ml-pipe-step is-${step.state}`}>
                              <div className={`ml-pipe-bar is-${step.state}`} />
                              <span className="ml-pipe-label">{step.label}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {!!p.rejectionReason && (
                        <div className="ml-alert-note" role="note">
                          <MaterialIcons name="info-outline" size={15} color="#B91C1C" />
                          <span>{p.rejectionReason}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="ml-card-actions">
                      {canEdit ? (
                        <>
                          <button
                            type="button"
                            className="ml-action-primary is-sun"
                            onClick={() => onEdit(p._id)}
                          >
                            <MaterialIcons name="edit" size={15} color="#14263E" />
                            <span>{p.status === "correction_required" ? "Fix & resubmit" : "Continue editing"}</span>
                          </button>
                          <button
                            type="button"
                            className="ml-action-secondary"
                            onClick={() => onTrack(p._id)}
                          >
                            <span>Track</span>
                          </button>
                        </>
                      ) : isLive ? (
                        <>
                          <button
                            type="button"
                            className="ml-action-primary"
                            onClick={() => onViewLive(p._id)}
                          >
                            <MaterialIcons name="visibility" size={15} color="#FCC61C" />
                            <span>View live</span>
                          </button>
                          <button
                            type="button"
                            className="ml-action-secondary"
                            onClick={() => onTrack(p._id)}
                          >
                            <span>Track</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="ml-action-primary"
                          onClick={() => onTrack(p._id)}
                        >
                          <MaterialIcons name="timeline" size={15} color="#FCC61C" />
                          <span>Track verification</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="ml-state-card">
              <div className="ml-state-icon" aria-hidden="true">
                <MaterialIcons name="filter-alt-off" size={26} color="#14263E" />
              </div>
              <h2 style={{ fontFamily: FONT_DISPLAY }}>No matching listings</h2>
              <p>
                {query.trim()
                  ? `No properties match "${query.trim()}" in the selected status filter.`
                  : "You don't have any listings in this status yet."}
              </p>
              {hasFilters && (
                <button
                  type="button"
                  className="ml-btn-sun"
                  onClick={() => {
                    setGroup("all");
                    setQuery("");
                  }}
                >
                  Clear filters
                </button>
              )}
            </div>
          )}

          {Boolean(nextCursor) && (
            <div className="ml-load-more">
              <button
                type="button"
                className="ml-btn-icon"
                onClick={onLoadMore}
                disabled={loading}
              >
                {loading ? "Loading more…" : "Load more properties"}
              </button>
            </div>
          )}
        </>
      )}

      {/* True Empty State */}
      {!isInitialLoading && !error && items.length === 0 && (
        <div className="ml-state-card">
          <div className="ml-state-icon" aria-hidden="true">
            <MaterialIcons name="home-work" size={28} color="#14263E" />
          </div>
          <h2 style={{ fontFamily: FONT_DISPLAY }}>Your first listing starts here</h2>
          <p>
            Post a plot, house, flat, or commercial space with photos and map boundaries. Even while
            under review, every listing stays visible here so you can track progress live.
          </p>
          <button type="button" className="ml-btn-sun" onClick={onPostNew}>
            <MaterialIcons name="add" size={19} color="#14263E" />
            <span>Post your first property</span>
          </button>
        </div>
      )}
    </section>
  );
}
