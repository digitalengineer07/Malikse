import { Router, type Response } from "express";
import rateLimit from "express-rate-limit";
import { authGuard } from "../middleware/auth.middleware";

const router = Router();
const googlePlacesBase = "https://places.googleapis.com/v1";
const validToken = (token: unknown): token is string =>
  typeof token === "string" && /^[a-zA-Z0-9_-]{1,36}$/.test(token);

router.use(authGuard, rateLimit({
  windowMs: 60_000,
  limit: 90,
  keyGenerator: req => (req as typeof req & { user: { id: string } }).user.id,
  standardHeaders: "draft-8",
  legacyHeaders: false,
}));

function getPlacesKey(res: Response) {
  res.setHeader("Cache-Control", "no-store");
  const key =
    process.env.GOOGLE_PLACES_SERVER_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  if (!key) res.status(503).json({ code: "PLACES_NOT_CONFIGURED", message: "Google address search is unavailable." });
  return key;
}

router.post("/autocomplete", async (req, res) => {
  const rawInput = typeof req.body?.input === "string" ? req.body.input : req.body?.query;
  const input = typeof rawInput === "string" ? rawInput.trim() : "";
  const sessionToken = req.body?.sessionToken;
  if (input.length < 2 || input.length > 200 || (sessionToken !== undefined && !validToken(sessionToken))) {
    return res.status(400).json({ message: "Enter an address to search." });
  }
  const key = getPlacesKey(res);
  if (!key) return;
  try {
    const body: Record<string, unknown> = { input, includedRegionCodes: ["in"] };
    if (validToken(sessionToken)) body.sessionToken = sessionToken;
    const response = await fetch(`${googlePlacesBase}/places:autocomplete`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "suggestions.placePrediction.placeId,suggestions.placePrediction.text.text,suggestions.placePrediction.structuredFormat",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error("Autocomplete unavailable");
    const data = await response.json() as {
      suggestions?: {
        placePrediction?: {
          placeId?: string;
          text?: { text?: string };
          structuredFormat?: { mainText?: { text?: string }; secondaryText?: { text?: string } };
        };
      }[];
    };
    res.json((data.suggestions ?? []).flatMap(({ placePrediction }) => {
      const label = placePrediction?.text?.text;
      if (!placePrediction?.placeId || !label) return [];
      const mainText = placePrediction.structuredFormat?.mainText?.text || label.split(",")[0] || label;
      const secondaryText = placePrediction.structuredFormat?.secondaryText?.text || label.slice(mainText.length).replace(/^,\s*/, "");
      return [{ placeId: placePrediction.placeId, label, mainText, secondaryText }];
    }).slice(0, 8));
  } catch {
    res.status(502).json({ message: "Google address search is unavailable. Try again shortly." });
  }
});

router.post("/resolve", async (req, res) => {
  const { placeId, sessionToken } = req.body ?? {};
  if (typeof placeId !== "string" || !/^[A-Za-z0-9_-]{1,500}$/.test(placeId) || (sessionToken !== undefined && !validToken(sessionToken))) {
    return res.status(400).json({ message: "Choose an address from the suggestions." });
  }
  const key = getPlacesKey(res);
  if (!key) return;
  try {
    const query = validToken(sessionToken) ? `?${new URLSearchParams({ sessionToken })}` : "";
    const response = await fetch(`${googlePlacesBase}/places/${encodeURIComponent(placeId)}${query}`, {
      headers: { "X-Goog-Api-Key": key, "X-Goog-FieldMask": "location,formattedAddress" },
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) return res.status(404).json({ message: "This address is no longer available. Search again." });
    if (!response.ok) throw new Error("Place details unavailable");
    const data = await response.json() as { location?: { latitude?: number; longitude?: number }; formattedAddress?: string };
    const lat = data.location?.latitude;
    const lng = data.location?.longitude;
    if (
      typeof lat !== "number" ||
      typeof lng !== "number" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180 ||
      (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001)
    ) {
      return res.status(404).json({ message: "Google Maps did not return coordinates for this address." });
    }
    res.json({ lat, lng, ...(data.formattedAddress ? { formattedAddress: data.formattedAddress } : {}) });
  } catch {
    res.status(502).json({ message: "Could not load this address. Search again to retry." });
  }
});

export default router;
