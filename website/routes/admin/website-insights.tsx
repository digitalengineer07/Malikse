import React, { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import axios from "axios";
import { MaterialIcons } from "@/web/icons";
import AppHeader from "../../components/AppHeader";
import WebFooter from "../../components/WebFooter";
import { useAuthStore } from "../../src/store/authStore";
import {
  getWebsiteInsights,
  publishWebsiteInsights,
  type CorridorInsight,
  type InsightArticle,
  type WebsiteInsights,
} from "../../src/services/websiteInsights";
import "./website-insights.css";

type TabKey = "market" | "guide" | "corridors";
type PreviewLang = "en" | "hi";

type ValidationIssue = {
  id: string;
  tab: TabKey;
  itemIndex?: number;
  section: string;
  message: string;
};

const CORRIDOR_CATEGORIES: readonly [CorridorInsight["category"], string][] = [
  ["bihta", "Bihta"],
  ["patna", "Patna core"],
  ["ringroad", "Ring road"],
  ["rajgir", "Rajgir / Nalanda"],
];

const corridorFields = [
  { key: "name", label: "Corridor name", limit: 140, multiline: false, placeholder: "e.g., Bihta Growth Corridor" },
  { key: "district", label: "Location subtitle", limit: 140, multiline: false, placeholder: "e.g., Patna District · Bihta Anchal" },
  { key: "catalyst", label: "Area overview", limit: 600, multiline: true, placeholder: "Summarize key infrastructure, connectivity, or demand drivers…" },
  { key: "officialCheckNote", label: "What buyers should check", limit: 600, multiline: true, placeholder: "Specify official land records, MVR rates, or municipal checks…" },
] as const;

function cloneInsights(data: WebsiteInsights): WebsiteInsights {
  return JSON.parse(JSON.stringify(data)) as WebsiteInsights;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = new Date(value);
  return Number.isFinite(+timestamp) && timestamp.toISOString().slice(0, 10) === value;
}

function formatDisplayDate(value: string, lang: "en" | "hi" = "en"): string {
  if (!isValidIsoDate(value)) return "Invalid date";
  return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(value));
}

function todayIsoUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

function inspectSourceUrl(raw: string, official: boolean) {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, hostname: "", message: "Source URL is required." };
  }
  if (trimmed.length > 700) {
    return { valid: false, hostname: "", message: "Source URL must be 700 characters or fewer." };
  }
  let url: URL | undefined;
  try {
    url = new URL(trimmed);
  } catch {
    return { valid: false, hostname: "", message: "Enter a complete https:// URL." };
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    return { valid: false, hostname: url.hostname, message: "Use a clean https:// link without credentials." };
  }
  if (official && !url.hostname.endsWith(".gov.in")) {
    return { valid: false, hostname: url.hostname, message: "Land checks must use an official https://*.gov.in link." };
  }
  return { valid: true, hostname: url.hostname, message: "" };
}

function validateArticle(
  article: InsightArticle,
  official: boolean,
  tab: TabKey,
  section: string,
  itemIndex?: number
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const push = (suffix: string, message: string) =>
    issues.push({ id: `${tab}-${itemIndex ?? "single"}-${suffix}`, tab, itemIndex, section, message });

  const titleLen = article.title.trim().length;
  if (titleLen === 0 || titleLen > 140) {
    push("title", "Title must be between 1 and 140 characters.");
  }
  const bodyLen = article.body.trim().length;
  if (bodyLen === 0 || bodyLen > 1200) {
    push("body", "Summary must be between 1 and 1200 characters.");
  }

  const sourceInfo = inspectSourceUrl(article.source, official);
  if (!sourceInfo.valid) {
    push("source", sourceInfo.message);
  }

  const hiTitle = article.titleHi.trim();
  const hiBody = article.bodyHi.trim();
  if (hiTitle.length > 140) {
    push("titleHi", "Hindi title must be 140 characters or fewer.");
  }
  if (hiBody.length > 1200) {
    push("bodyHi", "Hindi summary must be 1200 characters or fewer.");
  }
  if (Boolean(hiTitle) !== Boolean(hiBody)) {
    push("hindiPair", "Enter both Hindi title and Hindi summary, or leave both blank.");
  }
  return issues;
}

function validateDraft(draft: WebsiteInsights): ValidationIssue[] {
  const issues: ValidationIssue[] = [];

  if (!isValidIsoDate(draft.market.date)) {
    issues.push({
      id: "market-date",
      tab: "market",
      section: "Market brief",
      message: "Enter a valid reference date (YYYY-MM-DD).",
    });
  }
  issues.push(...validateArticle(draft.market, false, "market", "Market brief"));

  if (!Array.isArray(draft.guide) || draft.guide.length !== 4) {
    issues.push({
      id: "guide-count",
      tab: "guide",
      section: "Land checks",
      message: "All 4 land check steps are required.",
    });
  } else {
    draft.guide.forEach((item, index) => {
      const label = item.title.trim() ? `Land check ${index + 1}` : `Step ${index + 1}`;
      issues.push(...validateArticle(item, true, "guide", label, index));
    });
  }

  if (!Array.isArray(draft.corridors) || draft.corridors.length !== 5) {
    issues.push({
      id: "corridors-count",
      tab: "corridors",
      section: "Bihar corridors",
      message: "All 5 corridor entries are required.",
    });
  } else {
    draft.corridors.forEach((corridor, index) => {
      const section = corridor.name.en.trim() || `Corridor ${index + 1}`;
      const push = (suffix: string, message: string) =>
        issues.push({ id: `corridor-${index}-${suffix}`, tab: "corridors", itemIndex: index, section, message });

      if (!["bihta", "patna", "ringroad", "rajgir"].includes(corridor.category)) {
        push("category", "Choose a valid region filter.");
      }
      if (corridor.listingDistrict.trim().length > 80) {
        push("listingDistrict", "Listings district must be 80 characters or fewer.");
      }
      for (const f of corridorFields) {
        const enLen = corridor[f.key].en.trim().length;
        const hiLen = corridor[f.key].hi.trim().length;
        if (enLen === 0 || enLen > f.limit) {
          push(`${f.key}-en`, `${f.label} must be between 1 and ${f.limit} characters.`);
        }
        if (hiLen > f.limit) {
          push(`${f.key}-hi`, `${f.label} in Hindi must be ${f.limit} characters or fewer.`);
        }
      }
    });
  }

  return issues;
}

function NearLimitCount({ length, max }: { length: number; max: number }) {
  if (length < Math.floor(max * 0.85)) return null;
  return (
    <span className={`wi-char-count ${length > max ? "is-over" : ""}`}>
      {length} / {max}
    </span>
  );
}

function SimpleArticleFields({
  article,
  onChange,
  official,
  dateControl,
}: {
  article: InsightArticle;
  onChange: (next: InsightArticle) => void;
  official?: boolean;
  dateControl?: React.ReactNode;
}) {
  const sourceInputId = useId();
  const hiTitle = article.titleHi.trim();
  const hiBody = article.bodyHi.trim();
  const hindiPartial = Boolean(hiTitle) !== Boolean(hiBody);
  const hindiComplete = Boolean(hiTitle) && Boolean(hiBody);
  const [hindiOpen, setHindiOpen] = useState(false);
  const showHindi = hindiOpen || hindiPartial;

  const sourceStatus = inspectSourceUrl(article.source, Boolean(official));

  const sourceField = (
    <div className="wi-field">
      <div className="wi-field-meta">
        <label htmlFor={sourceInputId}>
          {official ? "Official .gov.in link" : "Source link"}
        </label>
        {sourceStatus.valid && (
          <a className="wi-inline-link" href={article.source.trim()} target="_blank" rel="noreferrer">
            Open ↗
          </a>
        )}
      </div>
      <div className="wi-control">
        <span className="wi-control-icon" aria-hidden="true">
          <MaterialIcons name="link" size={17} color="currentColor" />
        </span>
        <input
          id={sourceInputId}
          type="url"
          required
          maxLength={700}
          placeholder={official ? "https://land.bihar.gov.in/..." : "https://..."}
          value={article.source}
          onChange={e => onChange({ ...article, source: e.target.value })}
        />
      </div>
      {article.source.trim().length > 0 && !sourceStatus.valid ? (
        <span className="wi-field-error">{sourceStatus.message}</span>
      ) : official ? (
        <span className="wi-field-hint">Use an official https://...gov.in link</span>
      ) : null}
    </div>
  );

  return (
    <div className="wi-article-editor">
      {dateControl && (
        <div className="wi-meta-row">
          {dateControl}
          {sourceField}
        </div>
      )}

      <label className="wi-field">
        <span className="wi-field-meta">
          <span>Title</span>
          <NearLimitCount length={article.title.length} max={140} />
        </span>
        <span className="wi-control">
          <input
            type="text"
            required
            maxLength={140}
            placeholder="Clear, concise headline…"
            value={article.title}
            onChange={e => onChange({ ...article, title: e.target.value })}
          />
        </span>
      </label>

      <label className="wi-field">
        <span className="wi-field-meta">
          <span>Summary</span>
          <NearLimitCount length={article.body.length} max={1200} />
        </span>
        <span className="wi-control wi-control--area">
          <textarea
            rows={4}
            required
            maxLength={1200}
            placeholder="Write practical information buyers should know…"
            value={article.body}
            onChange={e => onChange({ ...article, body: e.target.value })}
          />
        </span>
      </label>

      {!dateControl && sourceField}

      <div className="wi-hindi-box">
        <button
          type="button"
          className="wi-hindi-toggle"
          aria-expanded={showHindi}
          onClick={() => setHindiOpen(v => !v)}
        >
          <span className="wi-hindi-left">
            <span className="wi-hindi-icon" aria-hidden="true">
              <MaterialIcons name="translate" size={16} color="currentColor" />
            </span>
            <span className="wi-hindi-copy">
              <strong>
                Hindi translation <em>(optional)</em>
              </strong>
              {!showHindi && hiTitle && (
                <small className="wi-hindi-preview">{hiTitle}</small>
              )}
            </span>
          </span>
          <span className={`wi-hindi-tag ${hindiComplete ? "is-ok" : hindiPartial ? "is-bad" : ""}`}>
            <span>{hindiComplete ? "✓ Added" : hindiPartial ? "Incomplete" : "+ Add Hindi"}</span>
            <MaterialIcons
              name={showHindi ? "keyboard-arrow-up" : "keyboard-arrow-down"}
              size={18}
              color="currentColor"
            />
          </span>
        </button>

        {showHindi && (
          <div className="wi-hindi-body">
            <label className="wi-field">
              <span className="wi-field-meta">
                <span>Hindi title</span>
                <NearLimitCount length={article.titleHi.length} max={140} />
              </span>
              <span className="wi-control">
                <input
                  type="text"
                  maxLength={140}
                  placeholder="हिंदी शीर्षक दर्ज करें…"
                  value={article.titleHi}
                  onChange={e => onChange({ ...article, titleHi: e.target.value })}
                />
              </span>
            </label>

            <label className="wi-field">
              <span className="wi-field-meta">
                <span>Hindi summary</span>
                <NearLimitCount length={article.bodyHi.length} max={1200} />
              </span>
              <span className="wi-control wi-control--area">
                <textarea
                  rows={3}
                  maxLength={1200}
                  placeholder="हिंदी विवरण दर्ज करें…"
                  value={article.bodyHi}
                  onChange={e => onChange({ ...article, bodyHi: e.target.value })}
                />
              </span>
            </label>

            {hindiPartial && (
              <div className="wi-hindi-warn">
                <span>Enter both Hindi title and Hindi summary, or leave both blank.</span>
                <button
                  type="button"
                  className="wi-mini-btn"
                  onClick={() => onChange({ ...article, titleHi: "", bodyHi: "" })}
                >
                  Clear Hindi
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CorridorHindiFields({
  corridor,
  onChange,
}: {
  corridor: CorridorInsight;
  onChange: (next: CorridorInsight) => void;
}) {
  const anyHindi = corridorFields.some(f => Boolean(corridor[f.key].hi.trim()));
  const allHindi = corridorFields.every(f => Boolean(corridor[f.key].hi.trim()));
  const [hindiOpen, setHindiOpen] = useState(false);
  const previewName = corridor.name.hi.trim();

  return (
    <div className="wi-hindi-box">
      <button
        type="button"
        className="wi-hindi-toggle"
        aria-expanded={hindiOpen}
        onClick={() => setHindiOpen(v => !v)}
      >
        <span className="wi-hindi-left">
          <span className="wi-hindi-icon" aria-hidden="true">
            <MaterialIcons name="translate" size={16} color="currentColor" />
          </span>
          <span className="wi-hindi-copy">
            <strong>
              Hindi translation <em>(optional)</em>
            </strong>
            {!hindiOpen && previewName && (
              <small className="wi-hindi-preview">{previewName}</small>
            )}
          </span>
        </span>
        <span className={`wi-hindi-tag ${allHindi ? "is-ok" : ""}`}>
          <span>{allHindi ? "✓ Added" : anyHindi ? "Partial" : "+ Add Hindi"}</span>
          <MaterialIcons
            name={hindiOpen ? "keyboard-arrow-up" : "keyboard-arrow-down"}
            size={18}
            color="currentColor"
          />
        </span>
      </button>

      {hindiOpen && (
        <div className="wi-hindi-body">
          {corridorFields.map(f => {
            const hiVal = corridor[f.key].hi;
            return (
              <label key={f.key} className="wi-field">
                <span className="wi-field-meta">
                  <span>{f.label} (Hindi)</span>
                  <NearLimitCount length={hiVal.length} max={f.limit} />
                </span>
                <span className={`wi-control ${f.multiline ? "wi-control--area" : ""}`}>
                  {f.multiline ? (
                    <textarea
                      rows={3}
                      maxLength={f.limit}
                      placeholder="हिंदी में लिखें…"
                      value={hiVal}
                      onChange={e =>
                        onChange({
                          ...corridor,
                          [f.key]: { ...corridor[f.key], hi: e.target.value },
                        })
                      }
                    />
                  ) : (
                    <input
                      type="text"
                      maxLength={f.limit}
                      placeholder="हिंदी में लिखें…"
                      value={hiVal}
                      onChange={e =>
                        onChange({
                          ...corridor,
                          [f.key]: { ...corridor[f.key], hi: e.target.value },
                        })
                      }
                    />
                  )}
                </span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PreviewAndPublishCard({
  draft,
  saved,
  activeTab,
  selectedGuideIdx,
  selectedCorridorIdx,
  previewLang,
  onPreviewLangChange,
  issues,
  dirtySections,
  isDirty,
  saving,
  error,
  isConflict,
  publishedAt,
  liveHref,
  onJumpToIssue,
  onReload,
  onDiscard,
}: {
  draft: WebsiteInsights;
  saved?: WebsiteInsights;
  activeTab: TabKey;
  selectedGuideIdx: number;
  selectedCorridorIdx: number;
  previewLang: PreviewLang;
  onPreviewLangChange: (lang: PreviewLang) => void;
  issues: ValidationIssue[];
  dirtySections: string[];
  isDirty: boolean;
  saving: boolean;
  error: string;
  isConflict: boolean;
  publishedAt: string | null;
  liveHref: string;
  onJumpToIssue: (issue: ValidationIssue) => void;
  onReload: () => void;
  onDiscard: () => void;
}) {
  const hi = previewLang === "hi";
  const marketTitle = hi && draft.market.titleHi.trim() ? draft.market.titleHi : draft.market.title;
  const marketBody = hi && draft.market.bodyHi.trim() ? draft.market.bodyHi : draft.market.body;
  const marketSourceOk = inspectSourceUrl(draft.market.source, false).valid;

  const step = draft.guide[selectedGuideIdx] ?? draft.guide[0];
  const stepSrc = step ? inspectSourceUrl(step.source, true) : { valid: false, hostname: "" };
  const corridor = draft.corridors[selectedCorridorIdx] ?? draft.corridors[0];

  const fallbackWarning =
    hi &&
    ((activeTab === "market" && !draft.market.titleHi.trim()) ||
      (activeTab === "guide" && !step?.titleHi.trim()) ||
      (activeTab === "corridors" && corridor && !corridor.name.hi.trim()));

  const previewCaption =
    activeTab === "market"
      ? "Market brief card"
      : activeTab === "guide"
        ? `Buyer check ${selectedGuideIdx + 1} of ${draft.guide.length}`
        : `Corridor card ${selectedCorridorIdx + 1} of ${draft.corridors.length}`;

  return (
    <section className="wi-card wi-side-card" aria-labelledby="wi-preview-heading">
      <header className="wi-card-head">
        <div className="wi-card-head-left">
          <span className="wi-card-icon" aria-hidden="true">
            <MaterialIcons name="visibility" size={20} color="currentColor" />
          </span>
          <div>
            <h2 id="wi-preview-heading">Live preview</h2>
            <p className="wi-card-sub">How buyers see this on the website</p>
          </div>
        </div>
        <div className="wi-preview-lang" role="group" aria-label="Preview language">
          <button
            type="button"
            className={previewLang === "en" ? "is-active" : ""}
            onClick={() => onPreviewLangChange("en")}
          >
            English
          </button>
          <button
            type="button"
            className={previewLang === "hi" ? "is-active" : ""}
            onClick={() => onPreviewLangChange("hi")}
          >
            हिंदी
          </button>
        </div>
      </header>

      {fallbackWarning && (
        <div className="wi-preview-note">
          <MaterialIcons name="info-outline" size={16} color="currentColor" />
          <span>No Hindi translation added yet — showing English.</span>
        </div>
      )}

      <div className="wi-preview-stage">
        <div className="wi-preview-caption">
          <span>{previewCaption}</span>
        </div>

        {activeTab === "market" && (
          <article className="wi-prev-market">
            <header>
              <strong>{hi ? "बाज़ार की जानकारी" : "Market brief"}</strong>
              <time dateTime={draft.market.date}>{formatDisplayDate(draft.market.date, previewLang)}</time>
            </header>
            <h3>{marketTitle || "Market brief headline"}</h3>
            <p>{marketBody || "Market brief summary will appear here."}</p>
            {marketSourceOk ? (
              <a href={draft.market.source} target="_blank" rel="noreferrer">
                {hi ? "स्रोत पढ़ें" : "Read the source"} ↗
              </a>
            ) : (
              <span className="wi-prev-broken-link">Add a valid HTTPS link to enable source link</span>
            )}
          </article>
        )}

        {activeTab === "guide" && step && (
          <div className="wi-prev-guide">
            <ol>
              <li className="is-focused">
                <span className="wi-prev-step-num">{selectedGuideIdx + 1}</span>
                <div>
                  <strong>
                    {(hi && step.titleHi.trim() ? step.titleHi : step.title) || `Step ${selectedGuideIdx + 1}`}
                  </strong>
                  <p>
                    {(hi && step.bodyHi.trim() ? step.bodyHi : step.body) || "Checklist guidance…"}
                  </p>
                  {stepSrc.valid ? (
                    <a
                      className="wi-prev-step-src"
                      href={step.source.trim()}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {hi ? "आधिकारिक स्रोत" : "Official source"} · {stepSrc.hostname} ↗
                    </a>
                  ) : (
                    <span className="wi-prev-step-src is-invalid">
                      {hi ? "आधिकारिक स्रोत" : "Official source"} · Invalid .gov.in URL
                    </span>
                  )}
                </div>
              </li>
            </ol>
          </div>
        )}

        {activeTab === "corridors" && corridor && (
          <article className="wi-prev-corridor">
            <p className="wi-prev-corridor-loc">
              {(hi && corridor.district.hi.trim() ? corridor.district.hi : corridor.district.en) || "Location"}
            </p>
            <h3>
              {(hi && corridor.name.hi.trim() ? corridor.name.hi : corridor.name.en) || "Corridor name"}
            </h3>
            <p className="wi-prev-corridor-body">
              {(hi && corridor.catalyst.hi.trim() ? corridor.catalyst.hi : corridor.catalyst.en) || "Area overview"}
            </p>
            <div className="wi-prev-corridor-check">
              <strong>{hi ? "क्या जाँचें" : "What to check"}</strong>
              <p>
                {(hi && corridor.officialCheckNote.hi.trim()
                  ? corridor.officialCheckNote.hi
                  : corridor.officialCheckNote.en) || "Buyer check note"}
              </p>
            </div>
            <footer>
              <span className="wi-prev-explore-pill">
                {hi ? "प्रॉपर्टी देखें" : "Explore listings"} →
                <small>
                  {corridor.listingDistrict.trim()
                    ? `(${corridor.listingDistrict.trim()})`
                    : "(All Bihar)"}
                </small>
              </span>
              <span className="wi-prev-mvr">{hi ? "आधिकारिक MVR" : "Official MVR"} ↗</span>
            </footer>
          </article>
        )}
      </div>

      <div className="wi-publish-footer">
        <div className="wi-sync-bar">
          <span className="wi-sync-status">
            <i className={`wi-sync-dot ${isDirty ? "is-dirty" : "is-live"}`} aria-hidden="true" />
            <span>
              {isDirty
                ? `Unsaved edits in ${dirtySections.join(", ")}`
                : "Up to date with live website"}
            </span>
          </span>
          {isDirty && saved ? (
            <button
              type="button"
              className="wi-inline-action"
              disabled={saving}
              onClick={onDiscard}
            >
              Discard
            </button>
          ) : (
            <Link className="wi-inline-link" to={liveHref} target="_blank" rel="noreferrer">
              View live ↗
            </Link>
          )}
        </div>

        {issues.length > 0 && (
          <div className="wi-simple-issue" role="alert">
            <span>
              <strong>{issues[0].section}:</strong> {issues[0].message}
            </span>
            <button type="button" onClick={() => onJumpToIssue(issues[0])}>
              Fix →
            </button>
          </div>
        )}

        {error && (
          <div className="wi-alert wi-alert--danger" role="alert">
            <MaterialIcons name="error-outline" size={19} color="currentColor" />
            <div className="wi-alert-body">
              <strong>{isConflict ? "Update conflict" : "Could not publish"}</strong>
              <p>{error}</p>
              {isConflict && (
                <button type="button" className="wi-mini-btn" onClick={onReload}>
                  Reload latest
                </button>
              )}
            </div>
          </div>
        )}

        {publishedAt && !isDirty && !error && (
          <div className="wi-alert wi-alert--ok" role="status">
            <MaterialIcons name="check-circle" size={19} color="currentColor" />
            <div className="wi-alert-body">
              <strong>Published on website at {publishedAt}</strong>
              <Link className="wi-inline-link" to={liveHref} target="_blank" rel="noreferrer">
                View live page ↗
              </Link>
            </div>
          </div>
        )}

        <button
          type="submit"
          className="wi-publish-btn"
          disabled={saving || issues.length > 0}
        >
          <MaterialIcons name="publish" size={19} color="currentColor" />
          <span>
            {saving ? "Publishing…" : isDirty ? "Publish changes" : "Publish to website"}
          </span>
        </button>
      </div>
    </section>
  );
}

function Editor() {
  const [saved, setSaved] = useState<WebsiteInsights>();
  const [draft, setDraft] = useState<WebsiteInsights>();
  const [activeTab, setActiveTab] = useState<TabKey>("market");
  const [selectedGuideIdx, setSelectedGuideIdx] = useState(0);
  const [selectedCorridorIdx, setSelectedCorridorIdx] = useState(0);
  const [previewLang, setPreviewLang] = useState<PreviewLang>("en");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [isConflict, setIsConflict] = useState(false);
  const [publishedAt, setPublishedAt] = useState<string | null>(null);

  const fetchInsights = useCallback((signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    setIsConflict(false);
    return getWebsiteInsights(signal)
      .then(data => {
        const clean = cloneInsights(data);
        setSaved(cloneInsights(clean));
        setDraft(clean);
      })
      .catch(() => {
        if (!signal?.aborted) {
          setError("Could not load insights from server. Refresh or retry below.");
        }
      })
      .finally(() => {
        if (!signal?.aborted) setLoading(false);
      });
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchInsights(controller.signal);
    return () => controller.abort();
  }, [fetchInsights]);

  const marketDirty = useMemo(
    () => (draft && saved ? JSON.stringify(draft.market) !== JSON.stringify(saved.market) : false),
    [draft, saved]
  );
  const guideDirty = useMemo(
    () => (draft && saved ? JSON.stringify(draft.guide) !== JSON.stringify(saved.guide) : false),
    [draft, saved]
  );
  const corridorsDirty = useMemo(
    () => (draft && saved ? JSON.stringify(draft.corridors) !== JSON.stringify(saved.corridors) : false),
    [draft, saved]
  );

  const dirtySections = useMemo(() => {
    const list: string[] = [];
    if (marketDirty) list.push("Market brief");
    if (guideDirty) list.push("Land checks");
    if (corridorsDirty) list.push("Bihar corridors");
    return list;
  }, [marketDirty, guideDirty, corridorsDirty]);

  const isDirty = dirtySections.length > 0;

  useEffect(() => {
    if (!isDirty || saving) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty, saving]);

  const issues = useMemo(() => (draft ? validateDraft(draft) : []), [draft]);
  const marketIssues = useMemo(() => issues.filter(i => i.tab === "market"), [issues]);
  const guideIssues = useMemo(() => issues.filter(i => i.tab === "guide"), [issues]);
  const corridorIssues = useMemo(() => issues.filter(i => i.tab === "corridors"), [issues]);

  async function publish(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!draft || saving || issues.length > 0) return;
    setSaving(true);
    setError("");
    setIsConflict(false);
    try {
      const updated = await publishWebsiteInsights(draft);
      const clean = cloneInsights(updated);
      setSaved(cloneInsights(clean));
      setDraft(clean);
      setPublishedAt(
        new Date().toLocaleTimeString("en-IN", {
          hour: "numeric",
          minute: "2-digit",
          timeZone: "Asia/Kolkata",
        })
      );
    } catch (failure) {
      if (axios.isAxiosError(failure)) {
        if (failure.response?.status === 409) setIsConflict(true);
        setError(failure.response?.data?.message || "Could not publish. Please retry.");
      } else {
        setError("Could not publish. Please retry.");
      }
    } finally {
      setSaving(false);
    }
  }

  function handleReload() {
    if (isDirty && !window.confirm("You have unsaved edits. Reloading will discard them — continue?")) {
      return;
    }
    setPublishedAt(null);
    void fetchInsights();
  }

  function revertSection(tab: TabKey) {
    if (!draft || !saved) return;
    if (tab === "market") setDraft({ ...draft, market: cloneInsights(saved).market });
    else if (tab === "guide") setDraft({ ...draft, guide: cloneInsights(saved).guide });
    else setDraft({ ...draft, corridors: cloneInsights(saved).corridors });
  }

  function jumpToIssue(issue: ValidationIssue) {
    setActiveTab(issue.tab);
    if (issue.tab === "guide" && issue.itemIndex != null) setSelectedGuideIdx(issue.itemIndex);
    if (issue.tab === "corridors" && issue.itemIndex != null) setSelectedCorridorIdx(issue.itemIndex);
    document.getElementById("wi-editor-top")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const liveHref = activeTab === "corridors" ? "/insights" : "/insights?tab=legal";
  const activeCorridor = draft?.corridors[selectedCorridorIdx];

  return (
    <div className="wi-shell">
      <AppHeader showBack={false} showNavLinks showPostPropertyBtn />
      <main className="wi-page">
        <header className="wi-hero">
          <div className="wi-hero-ornament" aria-hidden="true" />
          <div className="wi-wrap">
            <div className="wi-toolbar">
              <div className="wi-toolbar-left">
                <Link className="wi-back" to="/admin/dashboard">
                  <MaterialIcons name="arrow-back" size={16} color="currentColor" />
                  <span>Admin dashboard</span>
                </Link>
                <span className="wi-role-chip">Admin · Insights</span>
              </div>
              <div className="wi-toolbar-right">
                <Link className="wi-ghost-btn" to={liveHref} target="_blank" rel="noreferrer">
                  <span>View live /insights</span>
                  <MaterialIcons name="open-in-new" size={15} color="currentColor" />
                </Link>
                <button
                  type="button"
                  className={`wi-reload-btn ${loading ? "is-busy" : ""}`}
                  disabled={loading || saving}
                  onClick={handleReload}
                >
                  <MaterialIcons name="refresh" size={17} color="currentColor" />
                  <span>{loading ? "Loading…" : "Reload"}</span>
                </button>
              </div>
            </div>

            <div className="wi-hero-lead">
              <div className="wi-eyebrow-row">
                <span className="wi-eyebrow">Website content manager</span>
              </div>
              <h1>Land &amp; market insights</h1>
              <p>
                Update the featured market brief, the 4 buyer land checks, and the 5 Bihar growth
                corridors displayed on the public Insights page.
              </p>
            </div>
          </div>
        </header>

        <div className="wi-wrap wi-content">
          {draft && (
            <section
              id="wi-editor-top"
              className="wi-sections"
              role="tablist"
              aria-label="Choose Insights section to edit"
            >
              {([
                {
                  key: "market" as const,
                  icon: "campaign",
                  label: "Market brief",
                  value: formatDisplayDate(draft.market.date),
                  sub: "Featured dated notice",
                  dirty: marketDirty,
                  issueCount: marketIssues.length,
                },
                {
                  key: "guide" as const,
                  icon: "verified-user",
                  label: "Land checks",
                  value: `${draft.guide.length} buyer checks`,
                  sub: "Official .gov.in due-diligence steps",
                  dirty: guideDirty,
                  issueCount: guideIssues.length,
                },
                {
                  key: "corridors" as const,
                  icon: "explore",
                  label: "Bihar corridors",
                  value: `${draft.corridors.length} growth areas`,
                  sub: "Regional cards & listing links",
                  dirty: corridorsDirty,
                  issueCount: corridorIssues.length,
                },
              ]).map(item => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === item.key}
                  className={`wi-section-card ${activeTab === item.key ? "is-active" : ""}`}
                  onClick={() => setActiveTab(item.key)}
                >
                  <span className="wi-section-icon" aria-hidden="true">
                    <MaterialIcons name={item.icon} size={21} color="currentColor" />
                  </span>
                  <span className="wi-section-copy">
                    <span className="wi-section-label">{item.label}</span>
                    <strong>{item.value}</strong>
                    <span className="wi-section-sub">{item.sub}</span>
                  </span>
                  {item.issueCount > 0 ? (
                    <span className="wi-section-badge is-bad">{item.issueCount}!</span>
                  ) : item.dirty ? (
                    <span className="wi-section-badge is-edited">Edited</span>
                  ) : null}
                </button>
              ))}
            </section>
          )}

          {!draft && loading && (
            <div className="wi-skeleton" role="status" aria-busy="true">
              <div className="wi-card wi-skeleton-card">
                <div className="wi-skel-line is-short" />
                <div className="wi-skel-line is-tall" />
                <div className="wi-skel-line" />
              </div>
              <div className="wi-card wi-skeleton-card">
                <div className="wi-skel-line is-short" />
                <div className="wi-skel-line" />
              </div>
            </div>
          )}

          {!draft && !loading && error && (
            <div className="wi-alert wi-alert--danger" role="alert">
              <MaterialIcons name="error-outline" size={22} color="currentColor" />
              <div className="wi-alert-body">
                <strong>Unable to load insights</strong>
                <p>{error}</p>
              </div>
              <button type="button" className="wi-btn wi-btn--gold" onClick={() => void fetchInsights()}>
                Retry
              </button>
            </div>
          )}

          {draft && (
            <form className="wi-workbench" onSubmit={e => void publish(e)} noValidate>
              <div className="wi-editor-col">
                {activeTab === "market" && (
                  <section className="wi-card">
                    <header className="wi-card-head">
                      <div className="wi-card-head-left">
                        <span className="wi-card-icon" aria-hidden="true">
                          <MaterialIcons name="campaign" size={20} color="currentColor" />
                        </span>
                        <div>
                          <h2>Market brief</h2>
                          <p className="wi-card-sub">Post a dated update for buyers</p>
                        </div>
                      </div>
                      {marketDirty && (
                        <button
                          type="button"
                          className="wi-btn wi-btn--ghost"
                          disabled={saving}
                          onClick={() => revertSection("market")}
                        >
                          <MaterialIcons name="undo" size={15} color="currentColor" />
                          <span>Undo</span>
                        </button>
                      )}
                    </header>

                    <SimpleArticleFields
                      key="market"
                      article={draft.market}
                      onChange={article =>
                        setDraft({ ...draft, market: { ...article, date: draft.market.date } })
                      }
                      dateControl={
                        <div className="wi-field">
                          <div className="wi-field-meta">
                            <label htmlFor="wi-market-date">Date</label>
                            <button
                              type="button"
                              className="wi-inline-action"
                              disabled={saving}
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  market: { ...draft.market, date: todayIsoUtc() },
                                })
                              }
                            >
                              Set today
                            </button>
                          </div>
                          <div className="wi-control">
                            <input
                              id="wi-market-date"
                              type="date"
                              required
                              disabled={saving}
                              value={draft.market.date}
                              onChange={e =>
                                setDraft({
                                  ...draft,
                                  market: { ...draft.market, date: e.target.value },
                                })
                              }
                            />
                          </div>
                        </div>
                      }
                    />
                  </section>
                )}

                {activeTab === "guide" && (
                  <section className="wi-card">
                    <header className="wi-card-head">
                      <div className="wi-card-head-left">
                        <span className="wi-card-icon" aria-hidden="true">
                          <MaterialIcons name="verified-user" size={20} color="currentColor" />
                        </span>
                        <div>
                          <h2>Land checks</h2>
                          <p className="wi-card-sub">
                            Edit the 4 verification steps shown to buyers
                          </p>
                        </div>
                      </div>
                      {guideDirty && (
                        <button
                          type="button"
                          className="wi-btn wi-btn--ghost"
                          disabled={saving}
                          onClick={() => revertSection("guide")}
                        >
                          <MaterialIcons name="undo" size={15} color="currentColor" />
                          <span>Undo</span>
                        </button>
                      )}
                    </header>

                    <div className="wi-item-track">
                      <div className="wi-item-selector" role="tablist" aria-label="Select land check step">
                        {draft.guide.map((item, idx) => {
                          const dirty = saved ? JSON.stringify(item) !== JSON.stringify(saved.guide[idx]) : false;
                          const hasIssue = guideIssues.some(i => i.itemIndex === idx);
                          return (
                            <button
                              key={idx}
                              type="button"
                              role="tab"
                              aria-selected={selectedGuideIdx === idx}
                              className={`wi-item-pill ${selectedGuideIdx === idx ? "is-active" : ""} ${hasIssue ? "has-issue" : ""}`}
                              onClick={() => setSelectedGuideIdx(idx)}
                            >
                              <span className="wi-item-num">{idx + 1}</span>
                              <span className="wi-item-name">{item.title || `Step ${idx + 1}`}</span>
                              {dirty && <i className="wi-dirty-dot" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {draft.guide[selectedGuideIdx] && (
                      <SimpleArticleFields
                        key={`guide-${selectedGuideIdx}`}
                        official
                        article={draft.guide[selectedGuideIdx]}
                        onChange={next =>
                          setDraft({
                            ...draft,
                            guide: draft.guide.map((item, i) => (i === selectedGuideIdx ? next : item)),
                          })
                        }
                      />
                    )}

                    <div className="wi-step-pager">
                      <button
                        type="button"
                        className="wi-btn wi-btn--ghost"
                        disabled={selectedGuideIdx === 0}
                        onClick={() => setSelectedGuideIdx(i => Math.max(0, i - 1))}
                      >
                        <MaterialIcons name="chevron-left" size={18} color="currentColor" />
                        <span>Previous</span>
                      </button>
                      <span className="wi-step-label">
                        Step {selectedGuideIdx + 1} of {draft.guide.length}
                      </span>
                      <button
                        type="button"
                        className="wi-btn wi-btn--ghost"
                        disabled={selectedGuideIdx === draft.guide.length - 1}
                        onClick={() => setSelectedGuideIdx(i => Math.min(draft.guide.length - 1, i + 1))}
                      >
                        <span>Next</span>
                        <MaterialIcons name="chevron-right" size={18} color="currentColor" />
                      </button>
                    </div>
                  </section>
                )}

                {activeTab === "corridors" && (
                  <section className="wi-card">
                    <header className="wi-card-head">
                      <div className="wi-card-head-left">
                        <span className="wi-card-icon" aria-hidden="true">
                          <MaterialIcons name="explore" size={20} color="currentColor" />
                        </span>
                        <div>
                          <h2>Bihar corridors</h2>
                          <p className="wi-card-sub">Edit the 5 featured growth area cards</p>
                        </div>
                      </div>
                      {corridorsDirty && (
                        <button
                          type="button"
                          className="wi-btn wi-btn--ghost"
                          disabled={saving}
                          onClick={() => revertSection("corridors")}
                        >
                          <MaterialIcons name="undo" size={15} color="currentColor" />
                          <span>Undo</span>
                        </button>
                      )}
                    </header>

                    <div className="wi-item-track">
                      <div className="wi-item-selector" role="tablist" aria-label="Select corridor">
                        {draft.corridors.map((corridor, idx) => {
                          const dirty = saved
                            ? JSON.stringify(corridor) !== JSON.stringify(saved.corridors[idx])
                            : false;
                          const hasIssue = corridorIssues.some(i => i.itemIndex === idx);
                          return (
                            <button
                              key={corridor.id}
                              type="button"
                              role="tab"
                              aria-selected={selectedCorridorIdx === idx}
                              className={`wi-item-pill ${selectedCorridorIdx === idx ? "is-active" : ""} ${hasIssue ? "has-issue" : ""}`}
                              onClick={() => setSelectedCorridorIdx(idx)}
                            >
                              <span className="wi-item-num">{idx + 1}</span>
                              <span className="wi-item-name">{corridor.name.en || corridor.id}</span>
                              {dirty && <i className="wi-dirty-dot" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {activeCorridor && (
                      <div key={activeCorridor.id} className="wi-article-editor">
                        <div className="wi-two-col">
                          <label className="wi-field">
                            <span className="wi-field-meta">
                              <span>Region filter</span>
                            </span>
                            <span className="wi-control">
                              <select
                                value={activeCorridor.category}
                                onChange={e => {
                                  const nextCat = e.target.value as CorridorInsight["category"];
                                  setDraft({
                                    ...draft,
                                    corridors: draft.corridors.map(item =>
                                      item.id === activeCorridor.id
                                        ? { ...item, category: nextCat }
                                        : item
                                    ),
                                  });
                                }}
                              >
                                {CORRIDOR_CATEGORIES.map(([catKey, catLabel]) => (
                                  <option key={catKey} value={catKey}>
                                    {catLabel}
                                  </option>
                                ))}
                              </select>
                            </span>
                          </label>

                          <label className="wi-field">
                            <span className="wi-field-meta">
                              <span>Listings district (optional)</span>
                            </span>
                            <span className="wi-control">
                              <input
                                type="text"
                                maxLength={80}
                                placeholder="e.g. Patna (blank = all Bihar)"
                                value={activeCorridor.listingDistrict}
                                onChange={e =>
                                  setDraft({
                                    ...draft,
                                    corridors: draft.corridors.map(item =>
                                      item.id === activeCorridor.id
                                        ? { ...item, listingDistrict: e.target.value }
                                        : item
                                    ),
                                  })
                                }
                              />
                            </span>
                          </label>
                        </div>

                        {corridorFields.map(f => {
                          const enVal = activeCorridor[f.key].en;
                          const updateField = (value: string) =>
                            setDraft({
                              ...draft,
                              corridors: draft.corridors.map(item =>
                                item.id === activeCorridor.id
                                  ? { ...item, [f.key]: { ...item[f.key], en: value } }
                                  : item
                              ),
                            });
                          return (
                            <label key={f.key} className="wi-field">
                              <span className="wi-field-meta">
                                <span>{f.label}</span>
                                <NearLimitCount length={enVal.length} max={f.limit} />
                              </span>
                              <span className={`wi-control ${f.multiline ? "wi-control--area" : ""}`}>
                                {f.multiline ? (
                                  <textarea
                                    rows={3}
                                    required
                                    maxLength={f.limit}
                                    placeholder={f.placeholder}
                                    value={enVal}
                                    onChange={e => updateField(e.target.value)}
                                  />
                                ) : (
                                  <input
                                    type="text"
                                    required
                                    maxLength={f.limit}
                                    placeholder={f.placeholder}
                                    value={enVal}
                                    onChange={e => updateField(e.target.value)}
                                  />
                                )}
                              </span>
                            </label>
                          );
                        })}

                        <CorridorHindiFields
                          key={`corridor-hi-${activeCorridor.id}`}
                          corridor={activeCorridor}
                          onChange={next =>
                            setDraft({
                              ...draft,
                              corridors: draft.corridors.map(item =>
                                item.id === next.id ? next : item
                              ),
                            })
                          }
                        />
                      </div>
                    )}

                    <div className="wi-step-pager">
                      <button
                        type="button"
                        className="wi-btn wi-btn--ghost"
                        disabled={selectedCorridorIdx === 0}
                        onClick={() => setSelectedCorridorIdx(i => Math.max(0, i - 1))}
                      >
                        <MaterialIcons name="chevron-left" size={18} color="currentColor" />
                        <span>Previous</span>
                      </button>
                      <span className="wi-step-label">
                        Card {selectedCorridorIdx + 1} of {draft.corridors.length}
                      </span>
                      <button
                        type="button"
                        className="wi-btn wi-btn--ghost"
                        disabled={selectedCorridorIdx === draft.corridors.length - 1}
                        onClick={() => setSelectedCorridorIdx(i => Math.min(draft.corridors.length - 1, i + 1))}
                      >
                        <span>Next</span>
                        <MaterialIcons name="chevron-right" size={18} color="currentColor" />
                      </button>
                    </div>
                  </section>
                )}
              </div>

              <aside className="wi-rail">
                <PreviewAndPublishCard
                  draft={draft}
                  saved={saved}
                  activeTab={activeTab}
                  selectedGuideIdx={selectedGuideIdx}
                  selectedCorridorIdx={selectedCorridorIdx}
                  previewLang={previewLang}
                  onPreviewLangChange={setPreviewLang}
                  issues={issues}
                  dirtySections={dirtySections}
                  isDirty={isDirty}
                  saving={saving}
                  error={error}
                  isConflict={isConflict}
                  publishedAt={publishedAt}
                  liveHref={liveHref}
                  onJumpToIssue={jumpToIssue}
                  onReload={() => void fetchInsights()}
                  onDiscard={() => {
                    if (!saved) return;
                    setDraft(cloneInsights(saved));
                    setError("");
                  }}
                />
              </aside>
            </form>
          )}
        </div>
      </main>
      <WebFooter />
    </div>
  );
}

export default function WebsiteInsightsAdmin() {
  const user = useAuthStore((state) => state.user);
  const token = useAuthStore((state) => state.accessToken);
  if (!token) return <Navigate to="/login?returnTo=%2Fadmin%2Fwebsite-insights" replace />;
  if (!user) return <p className="page-status" role="status">Checking admin access…</p>;
  if (user.role !== "admin") return <Navigate to="/home" replace />;
  return <Editor />;
}
