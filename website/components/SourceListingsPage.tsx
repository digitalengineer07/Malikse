import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { StyleSheet } from "react-native";
import AppHeader from "./AppHeader";
import WebFooter from "./WebFooter";
import PropertyImage from "./PropertyImage";
import { MaterialIcons } from "@/web/icons";
import { useRouter } from "@/web/navigation";
import api from "../src/services/authService";
import { userService } from "../src/services/userService";
import { useAuthStore } from "../src/store/authStore";
import {
  getFallbackPropertyPhotoUrl,
  resolvePropertyPhotoUrl,
} from "../src/utils/propertyImages";
import "./SourceListingsPage.css";

export type ListingSourceKey = "owner" | "agent" | "malikse";

interface SourceMeta {
  eyebrow: string;
  title: string;
  subtitle: string;
  route: string;
  shortLabel: string;
  reviewTitle: string;
  reviewLabel: string;
  reviewBarClass: string;
  emptyTitle: string;
  emptyText: string;
}

const SOURCE_CONFIG: Record<ListingSourceKey, SourceMeta> = {
  owner: {
    eyebrow: "OWNER LISTINGS",
    title: "Posted by Owner",
    subtitle:
      "Property owner listings reviewed by MalikSe advisors and verifiers before publication.",
    route: "/owners",
    shortLabel: "Posted by Owner",
    reviewTitle: "MalikSe Reviewed",
    reviewLabel: "Review status",
    reviewBarClass: "is-green",
    emptyTitle: "No owner listings found",
    emptyText:
      "Verified property owner listings matching your filters will appear here.",
  },
  agent: {
    eyebrow: "AGENT LISTINGS",
    title: "Posted by Agents",
    subtitle:
      "Direct listings posted by independent property agents. Agent listings are not verified by MalikSe — please inspect the site and original documents yourself.",
    route: "/agents",
    shortLabel: "Posted by Agents",
    reviewTitle: "Please Verify",
    reviewLabel: "Not MalikSe verified",
    reviewBarClass: "is-amber",
    emptyTitle: "No agent listings found",
    emptyText:
      "Independent agent listings matching your filters will appear here.",
  },
  malikse: {
    eyebrow: "OFFICIAL TEAM",
    title: "Posted by MalikSe",
    subtitle:
      "Verified properties listed directly by the official MalikSe Team across Bihar.",
    route: "/malikse",
    shortLabel: "Posted by MalikSe",
    reviewTitle: "Verified by MalikSe Team",
    reviewLabel: "Verification status",
    reviewBarClass: "is-green",
    emptyTitle: "No MalikSe listings yet",
    emptyText:
      "Official listings published directly by the MalikSe team will appear here.",
  },
};

const SOURCE_ORDER: ListingSourceKey[] = ["owner", "agent", "malikse"];

const TYPE_OPTIONS = [
  { id: "all", label: "All Types" },
  { id: "land", label: "Plots / Land" },
  { id: "house", label: "Houses" },
  { id: "flat", label: "Flats" },
  { id: "shop", label: "Shops" },
  { id: "office", label: "Offices" },
] as const;

const TYPE_DISPLAY: Record<string, string> = {
  land: "Plot / Land",
  house: "House",
  flat: "Flat / Apartment",
  shop: "Shop / Commercial",
  office: "Office",
};

type SortKey = "newest" | "price_asc" | "price_desc" | "area_desc";

function formatShortInr(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "Price on request";
  if (price >= 10_000_000) return `₹${(price / 10_000_000).toFixed(2)} Cr`;
  if (price >= 100_000) return `₹${(price / 100_000).toFixed(1)} Lakh`;
  return `₹${Math.round(price).toLocaleString("en-IN")}`;
}

function formatDate(value?: string): string {
  if (!value) return "";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return "";
  return new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function locationLabel(p: any): string {
  return (
    [p?.location?.mauza, p?.location?.district, p?.location?.state || "Bihar"]
      .filter((part) => typeof part === "string" && part.trim())
      .join(", ") || "Bihar"
  );
}

export default function SourceListingsPage({
  source,
}: {
  source: ListingSourceKey;
}) {
  const meta = SOURCE_CONFIG[source];
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const authState = useAuthStore((s) => s.authState);

  const [items, setItems] = useState<any[]>([]);
  const [nextCursor, setNextCursor] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string>("");

  const [search, setSearch] = useState<string>("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [districtFilter, setDistrictFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [savingId, setSavingId] = useState<string | null>(null);

  const seqRef = useRef(0);

  const fetchListings = useCallback(
    async (opts?: { cursor?: string; silent?: boolean }) => {
      const seq = ++seqRef.current;
      if (opts?.cursor) {
        setLoadingMore(true);
      } else if (opts?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      try {
        const res = await api.get("/properties/search", {
          params: {
            listingSource: source,
            limit: 100,
            view: "cards",
            ...(opts?.cursor ? { cursor: opts.cursor } : {}),
          },
        });
        if (seq !== seqRef.current) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        const cursor =
          typeof res.headers?.["x-next-cursor"] === "string"
            ? res.headers["x-next-cursor"]
            : "";

        setItems((prev) => {
          if (!opts?.cursor) return rows;
          const seen = new Set(prev.map((row) => String(row._id)));
          return [...prev, ...rows.filter((row: any) => !seen.has(String(row._id)))];
        });
        setNextCursor(cursor);
      } catch (err: any) {
        if (seq !== seqRef.current) return;
        setError(
          err?.response?.data?.message ||
            "Could not load listings right now. Please try again."
        );
      } finally {
        if (seq === seqRef.current) {
          setLoading(false);
          setRefreshing(false);
          setLoadingMore(false);
        }
      }
    },
    [source]
  );

  useEffect(() => {
    setSearch("");
    setTypeFilter("all");
    setDistrictFilter("all");
    setSortBy("newest");
    setItems([]);
    setNextCursor("");
    void fetchListings();
  }, [fetchListings]);

  useEffect(() => {
    if (authState !== "AUTHENTICATED" || !user?.id) {
      setSavedIds(new Set());
      return;
    }
    let alive = true;
    (async () => {
      const ids = new Set<string>();
      let cursor: string | undefined;
      for (let page = 0; page < 10 && alive; page++) {
        const res = await api.get("/users/wishlist", { params: { cursor } });
        const list = Array.isArray(res.data) ? res.data : res.data?.properties || [];
        for (const p of list) {
          ids.add(String(p?._id || p?.id || p));
        }
        const next =
          typeof res.headers?.["x-next-cursor"] === "string"
            ? res.headers["x-next-cursor"]
            : "";
        if (!next) break;
        cursor = next;
      }
      if (alive) setSavedIds(ids);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [authState, user?.id]);

  const districts = useMemo(() => {
    const set = new Set<string>();
    for (const p of items) {
      const d = p?.location?.district;
      if (typeof d === "string" && d.trim()) set.add(d.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const typeCount = useMemo(() => {
    const set = new Set<string>();
    for (const p of items) {
      if (p?.type) set.add(String(p.type));
    }
    return set.size;
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((p) => {
      if (typeFilter !== "all" && String(p?.type || "").toLowerCase() !== typeFilter) {
        return false;
      }
      if (
        districtFilter !== "all" &&
        String(p?.location?.district || "").toLowerCase() !==
          districtFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        p?.title,
        p?.location?.mauza,
        p?.location?.block,
        p?.location?.district,
        p?.location?.state,
        p?.location?.pincode,
        p?.referenceCode,
        TYPE_DISPLAY[String(p?.type || "").toLowerCase()] || p?.type,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === "price_asc") return (Number(a?.price) || 0) - (Number(b?.price) || 0);
      if (sortBy === "price_desc") return (Number(b?.price) || 0) - (Number(a?.price) || 0);
      if (sortBy === "area_desc") {
        const areaA = Number(a?.sellableArea || a?.totalArea || 0);
        const areaB = Number(b?.sellableArea || b?.totalArea || 0);
        return areaB - areaA;
      }
      const timeA = Date.parse(a?.directPublishedAt || a?.firstPublishedAt || a?.createdAt || "");
      const timeB = Date.parse(b?.directPublishedAt || b?.firstPublishedAt || b?.createdAt || "");
      return (Number.isFinite(timeB) ? timeB : 0) - (Number.isFinite(timeA) ? timeA : 0);
    });
  }, [items, search, typeFilter, districtFilter, sortBy]);

  const hasFilters = Boolean(search.trim()) || typeFilter !== "all" || districtFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setTypeFilter("all");
    setDistrictFilter("all");
    setSortBy("newest");
  };

  const handleToggleSave = async (propertyId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (authState !== "AUTHENTICATED" || !user?.id) {
      router.push({ pathname: "/login", params: { returnTo: meta.route } });
      return;
    }
    if (savingId) return;
    setSavingId(propertyId);
    try {
      const result = await userService.toggleWishlist(propertyId);
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (result.isWishlisted) next.add(propertyId);
        else next.delete(propertyId);
        return next;
      });
    } catch {
      /* ignore transient wishlist error */
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div>
      <AppHeader showBack={false} fallbackRoute="/home" />
      <main className="slp">
        <div className="slp-wrap">
          {/* Hero Banner */}
          <section className="slp-hero" aria-labelledby="slp-title">
            <div className="slp-hero-top">
              <Link className="slp-back" to="/home">
                <MaterialIcons name="arrow-back" size={17} color="#FFFFFF" />
                Back to Home
              </Link>

              <span className="slp-spacer" />

              <nav className="slp-switcher" aria-label="Browse by listing source">
                {SOURCE_ORDER.map((key) => {
                  const active = key === source;
                  return (
                    <Link
                      key={key}
                      to={SOURCE_CONFIG[key].route}
                      className={`slp-switch-link${active ? " is-active" : ""}`}
                      aria-current={active ? "page" : undefined}
                    >
                      {SOURCE_CONFIG[key].shortLabel}
                    </Link>
                  );
                })}
              </nav>

              <button
                type="button"
                className="slp-refresh"
                aria-label={`Refresh ${meta.title}`}
                disabled={loading || refreshing}
                onClick={() => void fetchListings({ silent: true })}
              >
                <span className={refreshing ? "slp-spin" : undefined} style={{ display: "inline-flex" }}>
                  <MaterialIcons name="refresh" size={20} color="#14213d" />
                </span>
              </button>
            </div>

            <div className="slp-eyebrow">{meta.eyebrow}</div>
            <h1 id="slp-title">{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </section>

          {/* Overlapping Summary Tiles */}
          <div className="slp-stats" role="region" aria-label="Collection summary">
            <div className="slp-stat">
              <div className="slp-stat-top">
                <b>{loading ? "—" : `${items.length}${nextCursor ? "+" : ""}`}</b>
                <MaterialIcons name="home-work" size={20} color="#14213d" />
              </div>
              <span>Total listings</span>
              <div className="slp-stat-bar" />
            </div>
            <div className="slp-stat">
              <div className="slp-stat-top">
                <b>{loading ? "—" : typeCount}</b>
                <MaterialIcons name="category" size={20} color="#1f5fbf" />
              </div>
              <span>Property types</span>
              <div className="slp-stat-bar is-blue" />
            </div>
            <div className="slp-stat">
              <div className="slp-stat-top">
                <b>{loading ? "—" : districts.length}</b>
                <MaterialIcons name="location-on" size={20} color="#14213d" />
              </div>
              <span>Districts covered</span>
              <div className="slp-stat-bar is-navy" />
            </div>
            <div className="slp-stat">
              <div className="slp-stat-top">
                <b className="is-text">{meta.reviewTitle}</b>
                <MaterialIcons
                  name={
                    source === "agent"
                      ? "info-outline"
                      : source === "malikse"
                        ? "workspace-premium"
                        : "verified-user"
                  }
                  size={20}
                  color={
                    source === "agent"
                      ? "#8a5d00"
                      : source === "malikse"
                        ? "#1c7c4d"
                        : "#1c7c4d"
                  }
                />
              </div>
              <span>{meta.reviewLabel}</span>
              <div className={`slp-stat-bar ${meta.reviewBarClass}`} />
            </div>
          </div>

          {/* Dedicated Disclaimer for Agent Listings (Never verified by MalikSe) */}
          {source === "agent" && (
            <section className="slp-notice" aria-label="Agent listing disclaimer">
              <MaterialIcons name="info-outline" size={22} color="#8a5d00" style={{ flexShrink: 0, marginTop: 1 }} />
              <div className="slp-notice-body">
                <b>Agent Listing · Please Verify</b>
                <p>
                  Properties posted by independent agents are not verified by MalikSe.
                  MalikSe is not responsible for agent-listed properties. Please visit the
                  site and verify all property details and original documents yourself
                  before making any decision.
                </p>
              </div>
            </section>
          )}

          {/* Toolbar */}
          <section className="slp-toolbar" aria-label="Filter and sort listings">
            <div className="slp-toolbar-top">
              <div className="slp-search-wrap">
                <span className="slp-search-icon" aria-hidden="true">
                  <MaterialIcons name="search" size={19} color="#536174" />
                </span>
                <input
                  type="search"
                  className="slp-search"
                  aria-label="Search listings"
                  placeholder="Search title, area, district or PIN…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {search && (
                  <button
                    type="button"
                    className="slp-search-clear"
                    aria-label="Clear search"
                    onClick={() => setSearch("")}
                  >
                    <MaterialIcons name="close" size={16} color="#536174" />
                  </button>
                )}
              </div>

              <select
                className="slp-select"
                aria-label="Filter by district"
                value={districtFilter}
                onChange={(e) => setDistrictFilter(e.target.value)}
              >
                <option value="all">All Districts</option>
                {districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>

              <select
                className="slp-select"
                aria-label="Sort listings"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
              >
                <option value="newest">Newest first</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="area_desc">Area: High to Low</option>
              </select>

              <div className="slp-view-toggle" role="group" aria-label="Layout view">
                <button
                  type="button"
                  className={`slp-view-btn${viewMode === "grid" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "grid"}
                  onClick={() => setViewMode("grid")}
                >
                  <MaterialIcons name="grid-view" size={16} color={viewMode === "grid" ? "#ffffff" : "#536174"} />
                  Grid
                </button>
                <button
                  type="button"
                  className={`slp-view-btn${viewMode === "list" ? " is-active" : ""}`}
                  aria-pressed={viewMode === "list"}
                  onClick={() => setViewMode("list")}
                >
                  <MaterialIcons name="view-agenda" size={16} color={viewMode === "list" ? "#ffffff" : "#536174"} />
                  List
                </button>
              </div>
            </div>

            <div className="slp-chips" role="group" aria-label="Property type">
              {TYPE_OPTIONS.map((opt) => {
                const active = typeFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={`slp-chip${active ? " is-active" : ""}`}
                    aria-pressed={active}
                    onClick={() => setTypeFilter(opt.id)}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Count Line */}
          {!loading && !error && (
            <div className="slp-meta-bar">
              <span>
                Showing {filtered.length} of {items.length}
                {nextCursor ? "+" : ""}{" "}
                {filtered.length === 1 ? "property" : "properties"}
                {nextCursor && hasFilters ? " (filters apply to loaded items — click Load more for older listings)" : ""}
              </span>
              {hasFilters && (
                <button type="button" className="slp-clear-btn" onClick={clearFilters}>
                  <MaterialIcons name="close" size={15} color="#14213d" />
                  Clear filters
                </button>
              )}
            </div>
          )}

          {/* Content */}
          {loading ? (
            <div className="slp-grid" aria-busy="true">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="slp-skeleton">
                  <div className="slp-sk-media" />
                  <div className="slp-sk-line" style={{ width: "42%" }} />
                  <div className="slp-sk-line" style={{ width: "78%" }} />
                  <div className="slp-sk-line" style={{ width: "58%" }} />
                </div>
              ))}
            </div>
          ) : error && items.length === 0 ? (
            <div className="slp-state" role="alert">
              <div className="slp-state-icon">
                <MaterialIcons name="cloud-off" size={28} color="#c0392b" />
              </div>
              <h2>Unable to load listings</h2>
              <p>{error}</p>
              <div className="slp-state-actions">
                <button type="button" className="slp-btn-sun" onClick={() => void fetchListings()}>
                  <MaterialIcons name="refresh" size={18} color="#14213d" />
                  Retry
                </button>
              </div>
            </div>
          ) : filtered.length === 0 ? (
            <div className="slp-state">
              <div className="slp-state-icon">
                <MaterialIcons name="home-work" size={28} color="#14213d" />
              </div>
              <h2>{meta.emptyTitle}</h2>
              <p>
                {hasFilters
                  ? "No listings match your active search or filters. Try clearing them to see everything in this collection."
                  : meta.emptyText}
              </p>
              <div className="slp-state-actions">
                {hasFilters ? (
                  <button type="button" className="slp-btn-sun" onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : (
                  <Link className="slp-btn-sun" to="/search">
                    Explore all properties
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className={viewMode === "grid" ? "slp-grid" : "slp-list"}>
                {filtered.map((p, idx) => {
                  const id = String(p._id);
                  const area = Number(p?.sellableArea || p?.totalArea || 0);
                  const price = Number(p?.price || 0);
                  const rate = area > 0 && price > 0 ? Math.round(price / area) : 0;
                  const typeText = TYPE_DISPLAY[String(p?.type || "").toLowerCase()] || p?.type || "Property";
                  const saved = savedIds.has(id);
                  const publishedDate = formatDate(
                    p?.directPublishedAt || p?.firstPublishedAt || p?.createdAt
                  );

                  return (
                    <article
                      key={id}
                      className={`slp-card${viewMode === "list" ? " is-list" : ""}`}
                    >
                      <div
                        className="slp-media"
                        onClick={() => router.push(`/property/${id}`)}
                      >
                        <PropertyImage
                          source={{ uri: resolvePropertyPhotoUrl(p, idx) }}
                          fallbackUri={getFallbackPropertyPhotoUrl(p, idx)}
                          thumbnailWidth={viewMode === "list" ? 500 : 600}
                          isPublic
                          style={StyleSheet.absoluteFill}
                          resizeMode="cover"
                        />
                        <div className="slp-media-scrim" />

                        <span className={`slp-badge is-${source}`}>
                          <MaterialIcons
                            name={
                              source === "agent"
                                ? "badge"
                                : source === "malikse"
                                  ? "workspace-premium"
                                  : "verified-user"
                            }
                            size={13}
                            color={
                              source === "agent"
                                ? "#1f5fbf"
                                : source === "malikse"
                                  ? "#ffc21a"
                                  : "#1c7c4d"
                            }
                          />
                          {source === "agent"
                            ? "Posted by Agent"
                            : source === "malikse"
                              ? "Posted by MalikSe"
                              : "MalikSe Reviewed"}
                        </span>

                        <button
                          type="button"
                          className={`slp-heart${saved ? " is-saved" : ""}`}
                          aria-label={saved ? "Remove from saved" : "Save property"}
                          disabled={savingId === id}
                          onClick={(e) => void handleToggleSave(id, e)}
                        >
                          <MaterialIcons
                            name={saved ? "favorite" : "favorite-border"}
                            size={18}
                            color="#14213d"
                          />
                        </button>

                        <span className="slp-type-pill">{typeText}</span>
                      </div>

                      <div className="slp-body">
                        <div className="slp-price-row">
                          <span className="slp-price">{formatShortInr(price)}</span>
                          {rate > 0 && (
                            <span className="slp-rate">
                              ₹{rate.toLocaleString("en-IN")}/sq.ft
                            </span>
                          )}
                        </div>

                        <h2
                          className="slp-title"
                          onClick={() => router.push(`/property/${id}`)}
                        >
                          {p?.title || `${typeText} in ${p?.location?.district || "Bihar"}`}
                        </h2>

                        <div className="slp-loc">
                          <MaterialIcons name="location-on" size={15} color="#536174" />
                          <span>{locationLabel(p)}</span>
                        </div>

                        <div className="slp-tags">
                          {area > 0 && (
                            <span className="slp-mini-tag">
                              <MaterialIcons name="straighten" size={13} color="#536174" />
                              {area.toLocaleString("en-IN")} sq ft
                            </span>
                          )}
                          {p?.negotiable && (
                            <span className="slp-mini-tag is-sun">Negotiable</span>
                          )}
                        </div>

                        <div className="slp-footer">
                          <span className="slp-date">
                            {publishedDate ? `Listed ${publishedDate}` : ""}
                          </span>
                          <Link className="slp-cta" to={`/property/${id}`}>
                            View Details →
                          </Link>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {nextCursor && (
                <div className="slp-load-more">
                  <button
                    type="button"
                    className="slp-btn-sun"
                    disabled={loadingMore}
                    onClick={() => void fetchListings({ cursor: nextCursor })}
                  >
                    {loadingMore ? "Loading more…" : "Load more listings"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </main>
      <WebFooter />
    </div>
  );
}
