import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MaterialIcons } from "@/web/icons";
import { Redirect, useFocusEffect, useRouter } from "@/web/navigation";
import { useAuthStore } from "../../src/store/authStore";
import { type Listing, workflowService } from "../../src/services/workflowService";
import { dashboardRoutes } from "../../src/utils/accountRoutes";
import AppHeader from "../AppHeader";
import WebFooter from "../WebFooter";
import {
  ADVISOR_PAGE_SIZE,
  buildPaginationRange,
  computeStatusCounts,
  filterAndSortListings,
  getAvailableTypeChips,
  loadLayoutPreference,
  saveLayoutPreference,
  type AdvisorLayout,
  type AdvisorSortKey,
  type AdvisorStatusKey,
} from "./advisorQueueUtils";
import PropertyCard from "./PropertyCard";
import PropertyRow from "./PropertyRow";
import PropertyTable from "./PropertyTable";
import QueueToolbar from "./QueueToolbar";
import ReviewDrawer from "./ReviewDrawer";
import StatusTiles from "./StatusTiles";
import "./AdvisorQueue.css";

function QueuePagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  const tokens = buildPaginationRange(page, totalPages);

  return (
    <nav className="aq-pager" aria-label="Advisor queue pages">
      <button
        type="button"
        className="aq-page-btn"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <MaterialIcons name="chevron-left" size={18} color="#14213d" />
      </button>

      {tokens.map((token, idx) =>
        token === "ellipsis" ? (
          <span key={`e-${idx}`} className="aq-page-ellipsis" aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={token}
            type="button"
            className="aq-page-btn"
            aria-current={token === page ? "page" : undefined}
            aria-label={`Page ${token}`}
            onClick={() => onPageChange(token)}
          >
            {token}
          </button>
        ),
      )}

      <button
        type="button"
        className="aq-page-btn"
        aria-label="Next page"
        disabled={page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        <MaterialIcons name="chevron-right" size={18} color="#14213d" />
      </button>
    </nav>
  );
}

export default function AdvisorQueuePage() {
  const router = useRouter();
  const { user, authState, hydrated } = useAuthStore();

  const [items, setItems] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [revision, setRevision] = useState(0);

  const [statusFilter, setStatusFilter] = useState<AdvisorStatusKey>("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<AdvisorSortKey>("newest");
  const [layout, setLayout] = useState<AdvisorLayout>(() => loadLayoutPreference());
  const [page, setPage] = useState(1);
  const [drawerItem, setDrawerItem] = useState<Listing | null>(null);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const hasLoadedOnceRef = useRef(false);
  const manualRefreshRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(""), 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleLayoutChange = (next: AdvisorLayout) => {
    setLayout(next);
    saveLayoutPreference(next);
  };

  useFocusEffect(
    useCallback(() => {
      if (!hydrated || authState !== "AUTHENTICATED" || user?.role !== "advisor") return;
      let active = true;
      const showSkeleton = !hasLoadedOnceRef.current;
      if (showSkeleton) setLoading(true);
      else setRefreshing(true);
      setError("");
      setForbidden(false);

      const loadAll = async () => {
        // /verification/my-tasks only supports cursor batches without totals, search, type, or custom sorts.
        const records = new Map<string, Listing>();
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        do {
          const batch = (await workflowService.queue("advisor", cursor)) as Listing[] & {
            nextCursor?: string;
          };
          if (!active) return;
          for (const row of batch) records.set(row._id, row);
          cursor = batch.nextCursor;
          if (cursor && seenCursors.has(cursor)) {
            throw new Error("Repeated queue cursor");
          }
          if (cursor) seenCursors.add(cursor);
        } while (cursor);
        if (!active) return;
        const list = Array.from(records.values());
        setItems(list);
        hasLoadedOnceRef.current = true;
        if (manualRefreshRef.current) {
          manualRefreshRef.current = false;
          showToast(`Queue refreshed · ${list.length.toLocaleString("en-IN")} properties`);
        }
      };

      void loadAll()
        .catch((err: any) => {
          if (!active) return;
          manualRefreshRef.current = false;
          const status = err?.response?.status;
          if (status === 403) {
            setForbidden(true);
            setItems([]);
          } else {
            setError(err?.response?.data?.message || "Could not load the advisor queue.");
          }
        })
        .finally(() => {
          if (!active) return;
          setLoading(false);
          setRefreshing(false);
        });

      return () => {
        active = false;
      };
    }, [hydrated, authState, user?.role, user?.id, revision, showToast]),
  );

  const counts = useMemo(() => computeStatusCounts(items), [items]);
  const statusAndSearchMatches = useMemo(
    () => filterAndSortListings(items, { status: statusFilter, type: "all", search, sort }),
    [items, statusFilter, search, sort],
  );
  const typeChips = useMemo(
    () => getAvailableTypeChips(statusAndSearchMatches, typeFilter),
    [statusAndSearchMatches, typeFilter],
  );

  // Silent real-time refresh every 30s and when tab regains focus (never resets page/filters/drawer).
  useEffect(() => {
    if (!hydrated || authState !== "AUTHENTICATED" || user?.role !== "advisor") return;
    const silentRefresh = () => {
      if (document.visibilityState === "hidden") return;
      setRevision((v) => v + 1);
    };
    const timer = setInterval(silentRefresh, 30_000);
    document.addEventListener("visibilitychange", silentRefresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", silentRefresh);
    };
  }, [hydrated, authState, user?.role]);

  const filtered = useMemo(
    () => filterAndSortListings(items, { status: statusFilter, type: typeFilter, search, sort }),
    [items, statusFilter, typeFilter, search, sort],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / ADVISOR_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * ADVISOR_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + ADVISOR_PAGE_SIZE);

  const handleStatusChange = (next: AdvisorStatusKey) => {
    setStatusFilter(next);
    setPage(1);
  };

  const handleTypeChange = (next: string) => {
    setTypeFilter(next);
    setPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearch(value);
    setPage(1);
  };

  const handleSortChange = (next: AdvisorSortKey) => {
    setSort(next);
    setPage(1);
  };

  const handleClearFilters = () => {
    setStatusFilter("all");
    setTypeFilter("all");
    setSearch("");
    setSort("newest");
    setPage(1);
  };

  const handleRefresh = () => {
    if (loading || refreshing) return;
    manualRefreshRef.current = true;
    setRevision((v) => v + 1);
  };

  const handlePageChange = (target: number) => {
    const clamped = Math.min(totalPages, Math.max(1, target));
    setPage(clamped);
    resultsTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleStartReview = (item: Listing) => {
    setDrawerItem(null);
    router.push({ pathname: "/verification/[id]", params: { id: item._id } });
  };

  if (!hydrated) {
    return (
      <div className="aq-page">
        <AppHeader showBack={false} showNavLinks showPostPropertyBtn />
        <main className="aq-page-body">
          <div className="aq-wrap" style={{ paddingTop: 40 }}>
            <div className="aq-skel aq-card-skel" />
          </div>
        </main>
        <WebFooter />
      </div>
    );
  }

  if (!user || authState !== "AUTHENTICATED") {
    return <Redirect href="/login" />;
  }

  const noAccess = user.role !== "advisor" || forbidden;
  const backTarget = dashboardRoutes[user.role] || "/";
  const hasFilters = statusFilter !== "all" || typeFilter !== "all" || search.trim().length > 0;

  return (
    <div className="aq-page">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />

      <main className="aq-page-body">
        {/* Single dark hero banner */}
        <section className="aq-hero">
          <div className="aq-hero-ring" aria-hidden="true" />
          <div className="aq-hero-in">
            <div className="aq-hero-left">
              <button
                type="button"
                className="aq-icon-btn"
                aria-label="Back to dashboard"
                onClick={() => router.replace(backTarget)}
              >
                <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
              </button>
              <div style={{ minWidth: 0 }}>
                <span className="aq-eyebrow">ADVISOR QUEUE</span>
                <h1>Pending reviews &amp; history</h1>
                <p className="aq-hero-sub">
                  Spot waiting properties quickly, inspect submitted details, and launch your review workspace.
                </p>
              </div>
            </div>

            {!noAccess && (
              <button
                type="button"
                className="aq-icon-btn is-refresh"
                aria-label="Refresh queue"
                title="Refresh queue"
                disabled={loading || refreshing}
                onClick={handleRefresh}
              >
                <span className={refreshing ? "aq-spin" : ""} style={{ display: "flex" }}>
                  <MaterialIcons name="refresh" size={21} color="#14213d" />
                </span>
              </button>
            )}
          </div>
        </section>

        <div className="aq-wrap">
          {noAccess ? (
            <div style={{ marginTop: 28 }}>
              <div className="aq-state-card" role="alert">
                <div className="aq-state-icon is-err">
                  <MaterialIcons name="lock-outline" size={30} color="#c0392b" />
                </div>
                <h2>No access to Advisor Queue</h2>
                <p>
                  This page is restricted to Advisor accounts.
                  {user.role === "admin"
                    ? " Use the Admin Verification Queue to manage platform-wide reviews."
                    : " Return to your dashboard to continue."}
                </p>
                <div className="aq-state-actions">
                  {user.role === "admin" && (
                    <button
                      type="button"
                      className="aq-open-btn"
                      onClick={() => router.replace("/admin/properties")}
                    >
                      Open Admin Queue
                    </button>
                  )}
                  <button
                    type="button"
                    className="aq-btn-outline"
                    onClick={() => router.replace(backTarget)}
                  >
                    Back to dashboard
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Overlapping Status Tiles */}
              <StatusTiles
                counts={counts}
                selectedStatus={statusFilter}
                onSelectStatus={handleStatusChange}
                loading={loading}
              />

              {/* Pale yellow filter & layout toolbar */}
              <div ref={resultsTopRef}>
                <QueueToolbar
                  search={search}
                  onSearchChange={handleSearchChange}
                  typeChips={typeChips}
                  selectedType={typeFilter}
                  onSelectType={handleTypeChange}
                  sort={sort}
                  onSortChange={handleSortChange}
                  layout={layout}
                  onLayoutChange={handleLayoutChange}
                  hasActiveFilters={hasFilters}
                  onClearFilters={handleClearFilters}
                />
              </div>

              {/* Count line */}
              {!loading && !error && (
                <div className="aq-count-line" aria-live="polite">
                  <span>
                    {filtered.length === 0 ? (
                      "Showing 0 Properties"
                    ) : (
                      <>
                        Showing{" "}
                        <strong>
                          {(startIdx + 1).toLocaleString("en-IN")}–
                          {Math.min(startIdx + ADVISOR_PAGE_SIZE, filtered.length).toLocaleString("en-IN")}
                        </strong>{" "}
                        of <strong>{filtered.length.toLocaleString("en-IN")}</strong>{" "}
                        {filtered.length === 1 ? "Property" : "Properties"}
                      </>
                    )}
                  </span>
                  {hasFilters && (
                    <button type="button" className="aq-btn-outline" style={{ minHeight: 36, padding: "0 14px", fontSize: 12.5 }} onClick={handleClearFilters}>
                      Clear filters
                    </button>
                  )}
                </div>
              )}

              {/* Loading skeleton */}
              {loading && (
                <div className="aq-cards-grid" aria-busy="true" aria-label="Loading properties">
                  {Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="aq-skel aq-card-skel" />
                  ))}
                </div>
              )}

              {/* Error state */}
              {!loading && Boolean(error) && (
                <div className="aq-state-card" role="alert">
                  <div className="aq-state-icon is-err">
                    <MaterialIcons name="error-outline" size={30} color="#c0392b" />
                  </div>
                  <h2>Could not load properties</h2>
                  <p>{error}</p>
                  <div className="aq-state-actions">
                    <button type="button" className="aq-open-btn" onClick={handleRefresh}>
                      Retry
                    </button>
                  </div>
                </div>
              )}

              {/* Empty state */}
              {!loading && !error && filtered.length === 0 && (
                <div className="aq-state-card">
                  <div className="aq-state-icon">
                    <MaterialIcons name="inventory-2" size={30} color="#14213d" />
                  </div>
                  <h2>{hasFilters ? "No matching properties" : "Your advisor queue is clear"}</h2>
                  <p>
                    {hasFilters
                      ? "Try adjusting your status tile, property type, or search terms to see more listings."
                      : "Newly assigned properties awaiting advisor review will appear right here."}
                  </p>
                  {hasFilters && (
                    <div className="aq-state-actions">
                      <button type="button" className="aq-open-btn" onClick={handleClearFilters}>
                        Clear filters
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Active Layout Results */}
              {!loading && !error && pageItems.length > 0 && (
                <>
                  {layout === "cards" && (
                    <section className="aq-cards-grid" aria-label="Advisor property cards">
                      {pageItems.map((item) => (
                        <PropertyCard key={item._id} item={item} onOpen={setDrawerItem} />
                      ))}
                    </section>
                  )}

                  {layout === "list" && (
                    <section className="aq-list" aria-label="Advisor property list">
                      {pageItems.map((item) => (
                        <PropertyRow key={item._id} item={item} onOpen={setDrawerItem} />
                      ))}
                    </section>
                  )}

                  {layout === "table" && (
                    <PropertyTable items={pageItems} onOpen={setDrawerItem} />
                  )}

                  <QueuePagination
                    page={safePage}
                    totalPages={totalPages}
                    onPageChange={handlePageChange}
                  />
                </>
              )}
            </>
          )}
        </div>
      </main>

      <WebFooter />

      <ReviewDrawer
        item={drawerItem}
        onClose={() => setDrawerItem(null)}
        onStartReview={handleStartReview}
      />

      <div className={`aq-toast${toast ? " is-show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
