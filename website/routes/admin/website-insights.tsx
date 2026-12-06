import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import axios from "axios";
import AppHeader from "../../components/AppHeader";
import { useAuthStore } from "../../src/store/authStore";
import { getWebsiteInsights, publishWebsiteInsights, type InsightArticle, type WebsiteInsights } from "../../src/services/websiteInsights";
import "./website-insights.css";

function ArticleFields({ article, onChange, official }: {
  article: InsightArticle;
  onChange: (next: InsightArticle) => void;
  official?: boolean;
}) {
  return (
    <>
      <label>Title<input required maxLength={140} value={article.title} onChange={(e) => onChange({ ...article, title: e.target.value })} /></label>
      <label>Text<textarea required maxLength={1200} value={article.body} onChange={(e) => onChange({ ...article, body: e.target.value })} /></label>
      <label>{official ? "Official source URL" : "Source URL"}<input type="url" required maxLength={700} value={article.source} onChange={(e) => onChange({ ...article, source: e.target.value })} /></label>
      <label>Hindi title (optional)<input maxLength={140} value={article.titleHi} onChange={(e) => onChange({ ...article, titleHi: e.target.value })} /></label>
      <label>Hindi text (optional)<textarea maxLength={1200} value={article.bodyHi} onChange={(e) => onChange({ ...article, bodyHi: e.target.value })} /></label>
    </>
  );
}

const corridorFields = [
  ["name", "Corridor name", 140],
  ["district", "Location", 140],
  ["catalyst", "Area overview", 600],
  ["officialCheckNote", "What to check", 600],
] as const;

function Editor() {
  const [draft, setDraft] = useState<WebsiteInsights>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [published, setPublished] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getWebsiteInsights(controller.signal).then(setDraft).catch(() => {
      if (!controller.signal.aborted) setError("Could not load insights. Refresh to retry.");
    });
    return () => controller.abort();
  }, []);

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || saving) return;
    setSaving(true);
    setPublished(false);
    setError("");
    try {
      setDraft(await publishWebsiteInsights(draft));
      setPublished(true);
    } catch (failure) {
      setError(axios.isAxiosError(failure) ? failure.response?.data?.message || "Could not publish. Please retry." : "Could not publish. Please retry.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <AppHeader showBack fallbackRoute="/admin/dashboard" />
      <main className="website-insights-editor">
        <Link to="/admin/dashboard">Back to admin dashboard</Link>
        <h1>Land and market insights</h1>
        <p>Update the corridor cards and land checks, or publish a dated market brief on the website.</p>
        {!draft && !error && <p role="status">Loading insights…</p>}
        {draft && (
          <form
            onSubmit={(event) => void publish(event)}
            onInvalid={(event) => {
              const details = (event.target as HTMLElement).closest("details");
              if (details) details.open = true;
            }}
          >
            <fieldset disabled={saving}>
              <legend>Market brief</legend>
              <label>Reference date<input type="date" required value={draft.market.date} onChange={(e) => setDraft({ ...draft, market: { ...draft.market, date: e.target.value } })} /></label>
              <ArticleFields article={draft.market} onChange={(article) => setDraft({ ...draft, market: { ...article, date: draft.market.date } })} />
            </fieldset>
            <fieldset disabled={saving}>
              <legend>Land checks</legend>
              {draft.guide.map((article, index) => (
                <details key={index}>
                  <summary>{article.title || `Land check ${index + 1}`}</summary>
                  <ArticleFields official article={article} onChange={(next) => setDraft({ ...draft, guide: draft.guide.map((item, i) => i === index ? next : item) })} />
                </details>
              ))}
            </fieldset>
            <fieldset disabled={saving}>
              <legend>Bihar corridors</legend>
              {draft.corridors.map((corridor) => {
                const changeCorridor = (next: typeof corridor) => setDraft({
                  ...draft,
                  corridors: draft.corridors.map((item) => item.id === next.id ? next : item),
                });
                return (
                  <details key={corridor.id}>
                    <summary>{corridor.name.en || "Corridor"}</summary>
                    <label>
                      Explore district (optional)
                      <input maxLength={80} value={corridor.listingDistrict}
                        onChange={(event) => changeCorridor({ ...corridor, listingDistrict: event.target.value })} />
                    </label>
                    {corridorFields.map(([key, label, limit]) => (
                      <div key={key} className="website-insights-corridor-fields">
                        <label>{label}
                          <textarea required maxLength={limit} value={corridor[key].en}
                            onChange={(event) => changeCorridor({ ...corridor, [key]: { ...corridor[key], en: event.target.value } })} />
                        </label>
                        <label>{label} in Hindi (optional)
                          <textarea maxLength={limit} value={corridor[key].hi}
                            onChange={(event) => changeCorridor({ ...corridor, [key]: { ...corridor[key], hi: event.target.value } })} />
                        </label>
                      </div>
                    ))}
                  </details>
                );
              })}
            </fieldset>
            <button type="submit" disabled={saving}>{saving ? "Publishing…" : "Publish to website"}</button>
          </form>
        )}
        {error && <p role="alert">{error}</p>}
        {published && <p role="status">Published to the website.</p>}
      </main>
    </>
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
