import { Router } from "express";
import { model, Schema } from "mongoose";
import { authGuard, roleGuard } from "../middleware/auth.middleware";

const article = {
  title: String,
  body: String,
  titleHi: String,
  bodyHi: String,
  source: String,
};
const articleSchema = new Schema(article, { _id: false });
const bilingual = new Schema({ en: String, hi: String }, { _id: false });
const corridorSchema = new Schema({
  id: String,
  category: String,
  listingDistrict: String,
  name: bilingual,
  district: bilingual,
  catalyst: bilingual,
  officialCheckNote: bilingual,
}, { _id: false });
const WebsiteInsights = model("WebsiteInsights", new Schema({
  _id: String,
  revision: { type: Number, required: true },
  guide: [articleSchema],
  corridors: { type: [corridorSchema], default: undefined },
  market: new Schema({ ...article, date: String }, { _id: false }),
}, { timestamps: true }));

function field(value: unknown, name: string, max: number, optional = false): string {
  if (optional && (value === undefined || value === "")) return "";
  if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
    throw new Error(`${name} must be between 1 and ${max} characters.`);
  }
  return value.trim();
}

function parseArticle(input: any, official: boolean) {
  const source = field(input?.source, "Source URL", 700);
  let url: URL | undefined;
  try { url = new URL(source); } catch { /* Validation below reports the invalid source. */ }
  if (url?.protocol !== "https:" || url.username || url.password || (official && !url.hostname.endsWith(".gov.in"))) {
    throw new Error(official ? "Guide sources must use official .gov.in HTTPS links." : "Enter a valid HTTPS source URL.");
  }
  const titleHi = field(input?.titleHi, "Hindi title", 140, true);
  const bodyHi = field(input?.bodyHi, "Hindi text", 1200, true);
  if (Boolean(titleHi) !== Boolean(bodyHi)) throw new Error("Enter both Hindi fields or leave both empty.");
  return { title: field(input?.title, "Title", 140), body: field(input?.body, "Text", 1200), titleHi, bodyHi, source: url.href };
}

function parseCorridors(value: unknown) {
  if (!Array.isArray(value) || value.length !== 5) throw new Error("Provide all five corridor entries.");
  const ids = new Set<string>();
  return value.map((item) => {
    const id = field(item?.id, "Corridor ID", 24);
    const category = field(item?.category, "Corridor category", 16);
    if (!["bihta", "bailey", "ringroad", "khagaul", "rajgir"].includes(id) || ids.has(id)) {
      throw new Error("Corridor IDs must be valid and unique.");
    }
    if (!["patna", "bihta", "ringroad", "rajgir"].includes(category)) throw new Error("Choose a corridor category.");
    ids.add(id);
    const bilingualText = (text: any, label: string, max: number) => ({
      en: field(text?.en, label, max),
      hi: field(text?.hi, `${label} in Hindi`, max, true),
    });
    return {
      id,
      category,
      listingDistrict: field(item.listingDistrict, "Explore district", 80, true),
      name: bilingualText(item.name, "Corridor name", 140),
      district: bilingualText(item.district, "Location", 140),
      catalyst: bilingualText(item.catalyst, "Area overview", 600),
      officialCheckNote: bilingualText(item.officialCheckNote, "What to check", 600),
    };
  });
}

const router = Router();
router.get("/", async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const content = await WebsiteInsights.findById("public").select("-_id revision guide market corridors").lean();
    res.json(content);
  } catch {
    res.status(503).json({ message: "Insights are temporarily unavailable." });
  }
});

router.put("/", authGuard, roleGuard("admin"), async (req, res) => {
  let content;
  try {
    const { guide, market, corridors, revision } = req.body ?? {};
    if (!Number.isSafeInteger(revision) || revision < 0) throw new Error("Invalid revision.");
    if (!Array.isArray(guide) || guide.length !== 4) throw new Error("Provide four guide items.");
    const date = field(market?.date, "Market update date", 10);
    const timestamp = new Date(date);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+timestamp) || timestamp.toISOString().slice(0, 10) !== date) {
      throw new Error("Enter a valid market update date.");
    }
    const corridorUpdates = corridors === undefined ? {} : { corridors: parseCorridors(corridors) };
    content = { ...corridorUpdates, revision, guide: guide.map((item) => parseArticle(item, true)), market: { ...parseArticle(market, false), date } };
  } catch (error) {
    res.status(400).json({ message: (error as Error).message });
    return;
  }

  try {
    const { revision, ...updates } = content;
    const saved = await WebsiteInsights.findOneAndUpdate(
      { _id: "public", revision },
      { $set: { ...updates, revision: revision + 1 } },
      { new: true, upsert: revision === 0 },
    ).select("-_id revision guide market corridors").lean();
    if (saved) { res.json(saved); return; }
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) {
      res.status(503).json({ message: "Insights could not be published. Please retry." });
      return;
    }
  }
  res.status(409).json({ message: "Another admin published an update. Reload the editor before publishing again." });
});

export default router;
