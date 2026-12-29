import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MaterialIcons } from "@/web/icons";
import { useFocusEffect, useRouter } from "@/web/navigation";
import AppHeader from "../../components/AppHeader";
import WebFooter from "../../components/WebFooter";
import { buildPaginationRange } from "../../components/advisor/advisorQueueUtils";
import "../../components/advisor/AdvisorQueue.css";
import "../../components/visits/SiteVisitsPage.css";
import {
  VISITS_PAGE_SIZE,
  computeVisitBucketCounts,
  filterAndSortVisits,
  getVisitTypeChips,
  loadVisitsLayoutPreference,
  saveVisitsLayoutPreference,
  type VisitsLayout,
  type VisitsSortKey,
  type VisitStatusBucket,
} from "../../components/visits/siteVisitsQueueUtils";
import VisitCard from "../../components/visits/VisitCard";
import VisitRow from "../../components/visits/VisitRow";
import VisitStatusTiles from "../../components/visits/VisitStatusTiles";
import VisitsToolbar from "../../components/visits/VisitsToolbar";
import VisitTable from "../../components/visits/VisitTable";
import {
  IST_DEFAULT_HOURS,
  extractSiteVisitError,
  siteVisitService,
} from "../../src/services/siteVisitService";
import { useAuthStore } from "../../src/store/authStore";
import { useLanguageStore } from "../../src/store/languageStore";
import type { SiteVisit } from "../../src/types/siteVisit.types";
import { dashboardRoutes } from "../../src/utils/accountRoutes";

function VisitsPagination({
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
    <nav className="aq-pager" aria-label="Site visits pages">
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

export default function SiteVisitsListScreen() {
  const router = useRouter();
  const language = useLanguageStore((s) => s.language);
  const tx = useCallback(
    (en: string, hi: string) => (language === "hi" ? hi : en),
    [language],
  );
  const { user, authState, hydrated } = useAuthStore();
  const authenticated = authState === "AUTHENTICATED" && Boolean(user);
  const canAssignAdvisor = user?.role === "verifier" || user?.role === "admin";

  const [items, setItems] = useState<SiteVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const [bucketFilter, setBucketFilter] = useState<VisitStatusBucket>("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<VisitsSortKey>("newest");
  const [layout, setLayout] = useState<VisitsLayout>(() => loadVisitsLayoutPreference());
  const [page, setPage] = useState(1);
  const [toast, setToast] = useState("");

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const hasLoadedOnceRef = useRef(false);
  const manualRefreshRef = useRef(false);
  const lastUserIdRef = useRef<string | undefined>(undefined);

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

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      hasLoadedOnceRef.current = false;
      setItems([]);
      setPage(1);
    }
  }, [user?.id]);

  const handleLayoutChange = (next: VisitsLayout) => {
    setLayout(next);
    saveVisitsLayoutPreference(next);
  };

  useFocusEffect(
    useCallback(() => {
      if (!hydrated) return;
      if (!authenticated) {
        setItems([]);
        setError("");
        setLoading(false);
        setRefreshing(false);
        hasLoadedOnceRef.current = false;
        return;
      }

      let active = true;
      const showSkeleton = !hasLoadedOnceRef.current;
      if (showSkeleton) setLoading(true);
      else setRefreshing(true);
      setError("");

      const loadAll = async () => {
        // Load all cursor pages so stat tile counts, live type chips, search, sort & pagination stay exact.
        const records = new Map<string, SiteVisit>();
        const seenCursors = new Set<string>();
        let cursor: string | undefined;
        do {
          const res = await siteVisitService.listVisits({
            limit: 100,
            ...(cursor ? { cursor } : {}),
          });
          if (!active) return;
          for (const row of res.items) records.set(row._id, row);
          cursor = res.nextCursor || undefined;
          if (cursor && seenCursors.has(cursor)) {
            throw new Error("Repeated visits cursor");
          }
          if (cursor) seenCursors.add(cursor);
        } while (cursor);

        if (!active) return;
        const list = Array.from(records.values());
        setItems(list);
        hasLoadedOnceRef.current = true;
        if (manualRefreshRef.current) {
          manualRefreshRef.current = false;
          showToast(
            tx(
              `Visits refreshed · ${list.length.toLocaleString("en-IN")} ${list.length === 1 ? "visit" : "visits"}`,
              `विज़िट रीफ्रेश · ${list.length.toLocaleString("en-IN")}`,
            ),
          );
        }
      };

      void loadAll()
        .catch((e: any) => {
          if (!active) return;
          manualRefreshRef.current = false;
          setError(
            extractSiteVisitError(
              e,
              tx("Unable to load site visits.", "साइट विज़िट लोड नहीं हो सकीं।"),
            ).message,
          );
        })
        .finally(() => {
          if (!active) return;
          setLoading(false);
          setRefreshing(false);
        });

      return () => {
        active = false;
      };
    }, [hydrated, authenticated, user?.id, user?.role, revision, showToast, tx]),
  );

  // Silent real-time refresh every 30s and when tab regains focus.
  useEffect(() => {
    if (!hydrated || !authenticated) return;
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
  }, [hydrated, authenticated]);

  const counts = useMemo(() => computeVisitBucketCounts(items), [items]);
  const bucketAndSearchMatches = useMemo(
    () =>
      filterAndSortVisits(items, {
        bucket: bucketFilter,
        type: "all",
        search,
        sort,
      }),
    [items, bucketFilter, search, sort],
  );
  const typeChips = useMemo(
    () => getVisitTypeChips(bucketAndSearchMatches, typeFilter, tx),
    [bucketAndSearchMatches, typeFilter, tx],
  );
  const filtered = useMemo(
    () =>
      filterAndSortVisits(items, {
        bucket: bucketFilter,
        type: typeFilter,
        search,
        sort,
      }),
    [items, bucketFilter, typeFilter, search, sort],
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / VISITS_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * VISITS_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + VISITS_PAGE_SIZE);

  const hasFilters = bucketFilter !== "all" || typeFilter !== "all" || search.trim().length > 0;
  const backTarget = user?.role ? dashboardRoutes[user.role] : "/";

  const eyebrow = canAssignAdvisor
    ? tx("STAFF VISITS", "स्टाफ विज़िट")
    : user?.role === "advisor"
      ? tx("ADVISOR VISITS", "एडवाइज़र विज़िट")
      : tx("SITE VISITS", "साइट विज़िट");

  const subtitle = canAssignAdvisor
    ? tx(
        "Review pending site visits, track meetup progress, and assign available field advisors.",
        "लंबित साइट विज़िट देखें, प्रगति ट्रैक करें और उपलब्ध एडवाइज़र असाइन करें।",
      )
    : user?.role === "advisor"
      ? tx(
          "Chat with buyers, verify their 4-digit meetup code, unlock property maps & complete inspections.",
          "खरीदारों से चैट करें, 4-अंकीय कोड सत्यापित करें, प्रॉपर्टी मैप खोलें और विज़िट पूरी करें।",
        )
      : tx(
          `Track your requested site visits, 4-digit meetup passcodes, and advisor updates (${IST_DEFAULT_HOURS}).`,
          `अपनी बुक की गई साइट विज़िट, 4-अंकीय कोड और एडवाइज़र अपडेट देखें (${IST_DEFAULT_HOURS})।`,
        );

  const handleBucketChange = (next: VisitStatusBucket) => {
    setBucketFilter(next);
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

  const handleSortChange = (next: VisitsSortKey) => {
    setSort(next);
    setPage(1);
  };

  const handleClearFilters = () => {
    setBucketFilter("all");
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

  const handleOpenVisit = (visit: SiteVisit) => {
    router.push(`/visits/${visit._id}` as any);
  };

  return (
    <div className="aq-page">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />

      <main className="aq-page-body">
        {/* Single dark hero banner */}
        <section className="aq-hero">
          <div className="aq-hero-ring" aria-hidden="true" />
          <div className="aq-hero-in">
            <div className="aq-hero-left">
              {authenticated && user && (
                <button
                  type="button"
                  className="aq-icon-btn"
                  aria-label={tx("Back to dashboard", "डैशबोर्ड पर वापस जाएं")}
                  onClick={() => router.replace(backTarget)}
                >
                  <MaterialIcons name="arrow-back" size={20} color="#ffffff" />
                </button>
              )}
              <div style={{ minWidth: 0 }}>
                <span className="aq-eyebrow">{eyebrow}</span>
                <h1>{tx("Property site visits", "प्रॉपर्टी साइट विज़िट")}</h1>
                <p className="aq-hero-sub">{subtitle}</p>
              </div>
            </div>

            {authenticated && (
              <button
                type="button"
                data-testid="visits-refresh"
                className="aq-icon-btn is-refresh"
                aria-label={tx("Refresh visits", "विज़िट रीफ्रेश करें")}
                title={tx("Refresh visits", "विज़िट रीफ्रेश करें")}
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
          {!hydrated ? (
            <div style={{ marginTop: 28 }}>
              <div className="aq-skel aq-card-skel" />
            </div>
          ) : !authenticated ? (
            <div style={{ marginTop: 28 }}>
              <div className="aq-state-card">
                <div className="aq-state-icon">
                  <MaterialIcons name="lock-outline" size={30} color="#14213d" />
                </div>
                <h2>
                  {tx("Sign in to view your site visits", "साइट विज़िट देखने के लिए साइन इन करें")}
                </h2>
                <p>
                  {tx(
                    "Log in to check scheduled slots, meetup passcodes, and advisor updates.",
                    "निर्धारित स्लॉट, मीटअप कोड और एडवाइज़र अपडेट देखने के लिए लॉग इन करें।",
                  )}
                </p>
                <div className="aq-state-actions">
                  <button
                    type="button"
                    className="aq-open-btn"
                    onClick={() =>
                      router.push({ pathname: "/login", params: { returnTo: "/visits" } } as any)
                    }
                  >
                    {tx("Go to sign in", "साइन इन करें")}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Overlapping clean white status tiles (no colored bottom bars) */}
              <VisitStatusTiles
                counts={counts}
                selectedBucket={bucketFilter}
                onSelectBucket={handleBucketChange}
                loading={loading}
                tx={tx}
              />

              {/* Optional KYC reminder for unverified buyers */}
              {(user?.role === "user" || user?.role === "agent") && !user?.isVerifiedIdentity && (
                <button
                  type="button"
                  className="sv-kyc"
                  onClick={() => router.push("/kyc")}
                >
                  <span className="sv-kyc-icon" aria-hidden="true">
                    <MaterialIcons name="verified-user" size={22} color="#14213d" />
                  </span>
                  <span className="sv-kyc-body">
                    <strong>
                      {tx(
                        "Complete KYC to book new site visits",
                        "नई साइट विज़िट बुक करने के लिए KYC पूरा करें",
                      )}
                    </strong>
                    <span>
                      {tx(
                        "Only KYC-verified users are allowed to schedule physical property visits.",
                        "केवल KYC-सत्यापित यूज़र ही प्रॉपर्टी विज़िट शेड्यूल कर सकते हैं।",
                      )}
                    </span>
                  </span>
                  <MaterialIcons name="chevron-right" size={22} color="#14213d" />
                </button>
              )}

              {/* Pale yellow filter & layout toolbar */}
              <div ref={resultsTopRef}>
                <VisitsToolbar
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
                  tx={tx}
                />
              </div>

              {Boolean(error) && items.length > 0 && (
                <div className="sv-error-inline" role="alert">
                  <MaterialIcons name="error-outline" size={18} color="#c0392b" />
                  <span>{error}</span>
                </div>
              )}

              {/* Count line */}
              {!loading && !(error && items.length === 0) && (
                <div className="aq-count-line" aria-live="polite">
                  <span>
                    {filtered.length === 0 ? (
                      tx("Showing 0 Site Visits", "0 साइट विज़िट दिख रही हैं")
                    ) : (
                      <>
                        {tx("Showing", "दिखा रहे हैं")}{" "}
                        <strong>
                          {(startIdx + 1).toLocaleString("en-IN")}–
                          {Math.min(startIdx + VISITS_PAGE_SIZE, filtered.length).toLocaleString(
                            "en-IN",
                          )}
                        </strong>{" "}
                        {tx("of", "में से")}{" "}
                        <strong>{filtered.length.toLocaleString("en-IN")}</strong>{" "}
                        {filtered.length === 1
                          ? tx("Site Visit", "साइट विज़िट")
                          : tx("Site Visits", "साइट विज़िट")}
                      </>
                    )}
                  </span>
                  {hasFilters && (
                    <button
                      type="button"
                      className="aq-btn-outline"
                      style={{ minHeight: 36, padding: "0 14px", fontSize: 12.5 }}
                      onClick={handleClearFilters}
                    >
                      {tx("Clear filters", "फ़िल्टर साफ़ करें")}
                    </button>
                  )}
                </div>
              )}

              {/* Loading skeleton */}
              {loading && (
                <div className="aq-cards-grid" aria-busy="true" aria-label="Loading site visits">
                  {Array.from({ length: 4 }, (_, i) => (
                    <div key={i} className="aq-skel aq-card-skel" />
                  ))}
                </div>
              )}

              {/* Error state */}
              {!loading && Boolean(error) && items.length === 0 && (
                <div className="aq-state-card" role="alert">
                  <div className="aq-state-icon is-err">
                    <MaterialIcons name="error-outline" size={30} color="#c0392b" />
                  </div>
                  <h2>{tx("Could not load site visits", "साइट विज़िट लोड नहीं हो सकीं")}</h2>
                  <p>{error}</p>
                  <div className="aq-state-actions">
                    <button type="button" className="aq-open-btn" onClick={handleRefresh}>
                      {tx("Retry", "फिर प्रयास करें")}
                    </button>
                  </div>
                </div>
              )}

              {/* Empty state */}
              {!loading && !(error && items.length === 0) && filtered.length === 0 && (
                <div className="aq-state-card">
                  <div className="aq-state-icon">
                    <MaterialIcons name="event-available" size={30} color="#14213d" />
                  </div>
                  <h2>
                    {hasFilters
                      ? tx("No matching site visits", "कोई मिलती-जुलती साइट विज़िट नहीं")
                      : tx("No site visits found", "कोई साइट विज़िट नहीं मिली")}
                  </h2>
                  <p>
                    {hasFilters
                      ? tx(
                          "Try adjusting your status tile, property type, or search text.",
                          "अधिक विज़िट देखने के लिए स्थिति, प्रकार या खोज शब्द बदलें।",
                        )
                      : user?.role === "user" || user?.role === "agent"
                        ? tx(
                            "Open any verified listing and click Book Property Site Visit to schedule an on-site visit.",
                            "किसी भी सत्यापित प्रॉपर्टी पर जाएं और 'प्रॉपर्टी साइट विज़िट बुक करें' पर क्लिक करें।",
                          )
                        : tx(
                            "Requested and assigned property site visits will appear here.",
                            "अनुरोधित और असाइन की गई साइट विज़िट यहाँ दिखेंगी।",
                          )}
                  </p>
                  <div className="aq-state-actions">
                    {hasFilters ? (
                      <button type="button" className="aq-open-btn" onClick={handleClearFilters}>
                        {tx("Clear filters", "फ़िल्टर साफ़ करें")}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="aq-open-btn"
                        onClick={() => router.push("/search")}
                      >
                        {tx("Explore Properties", "प्रॉपर्टी देखें")}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Active Layout Results */}
              {!loading && !(error && items.length === 0) && pageItems.length > 0 && (
                <>
                  {layout === "cards" && (
                    <section
                      className="aq-cards-grid"
                      aria-label={tx("Site visits cards", "साइट विज़िट कार्ड")}
                    >
                      {pageItems.map((visit) => (
                        <VisitCard
                          key={visit._id}
                          visit={visit}
                          currentUserId={user?.id}
                          showBuyerName={canAssignAdvisor}
                          onOpen={handleOpenVisit}
                          tx={tx}
                        />
                      ))}
                    </section>
                  )}

                  {layout === "list" && (
                    <section
                      className="aq-list"
                      aria-label={tx("Site visits list", "साइट विज़िट सूची")}
                    >
                      {pageItems.map((visit) => (
                        <VisitRow
                          key={visit._id}
                          visit={visit}
                          currentUserId={user?.id}
                          showBuyerName={canAssignAdvisor}
                          onOpen={handleOpenVisit}
                          tx={tx}
                        />
                      ))}
                    </section>
                  )}

                  {layout === "table" && (
                    <VisitTable
                      items={pageItems}
                      currentUserId={user?.id}
                      showBuyerName={canAssignAdvisor}
                      onOpen={handleOpenVisit}
                      tx={tx}
                    />
                  )}

                  <VisitsPagination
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

      <div className={`aq-toast${toast ? " is-show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
