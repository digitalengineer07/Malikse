const express = require("express");
const path = require("path");
const fs = require("fs");
const { execSync } = require("child_process");

const app = express();
app.disable("x-powered-by");

function resolveApiConnectOrigins() {
  const candidates = [
    process.env.VITE_API_BASE_URL,
    process.env.VITE_API_URL,
    process.env.EXPO_PUBLIC_API_BASE_URL,
    process.env.EXPO_PUBLIC_API_URL,
  ];
  const resolved = new Set(["https://server.malikse.com", "https://malikseserver.devoxa.in"]);
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const url = new URL(raw.trim().replace(/^["']|["']$/g, ""));
      if (url.protocol === "http:" || url.protocol === "https:") {
        resolved.add(url.origin);
      }
    } catch {
      // Ignore invalid optional env origin values.
    }
  }
  return Array.from(resolved).join(" ");
}

const connectSrc = `'self' ${resolveApiConnectOrigins()} https://accounts.google.com https://oauth2.googleapis.com https://maps.googleapis.com https://maps.gstatic.com https://places.googleapis.com https://api.postalpincode.in https://indianopenmaps.com https://photon.komoot.io https://nominatim.openstreetmap.org`;

app.use((req, res, next) => {
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim().toLowerCase();
  if ((host === "www.malikse.com" || host.startsWith("www.malikse.com:")) && (req.method === "GET" || req.method === "HEAD")) {
    return res.redirect(301, `https://malikse.com${req.originalUrl || "/"}`);
  }
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self)");
  res.setHeader("Strict-Transport-Security", "max-age=31536000");
  res.setHeader("Content-Security-Policy", `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://accounts.google.com https://maps.googleapis.com https://maps.gstatic.com; style-src 'self' 'unsafe-inline' https://accounts.google.com https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src ${connectSrc}; worker-src 'self' blob:; frame-src https://accounts.google.com https://www.google.com`);
  next();
});
const PORT = process.env.PORT || 8082;
const distDir = path.join(__dirname, "dist");
const indexPath = path.join(distDir, "index.html");

// Ensure web build exists
if (!fs.existsSync(indexPath)) {
  console.log("[MalikSe Website] dist/index.html not found. Building web bundle now...");
  try {
    execSync("npm run build", { stdio: "inherit", cwd: __dirname });
  } catch (err) {
    console.error("[MalikSe Website] Build step failed:", err.message);
  }
}

// Hash-named assets are immutable; entry HTML must pick up new deployments.
app.use(express.static(distDir, { maxAge: "1d", setHeaders(res, filePath) {
  if (filePath.endsWith(".html")) res.setHeader("Cache-Control", "no-cache");
} }));

// Never serve index.html for missing static assets (prevents stale JS/CSS chunk MIME crashes).
const STATIC_ASSET_EXT_RE = /\.(?:js|mjs|cjs|css|map|png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|json|txt|xml|webmanifest)$/i;
app.use((req, res, next) => {
  if (req.path.startsWith("/assets/") || STATIC_ASSET_EXT_RE.test(req.path)) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(404).type("text/plain").send("Asset not found");
  }
  next();
});

// Universal SPA fallback: use app.use() instead of app.get('*')
// This avoids Express 5 path-to-regexp v8 wildcard syntax error (TypeError: Missing parameter name at index 1: *)
app.use((req, res) => {
  if (fs.existsSync(indexPath)) {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(indexPath);
  } else {
    res.status(503).send("Website is building or dist/index.html is missing. Please refresh in a moment.");
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`[MalikSe Website] Live on http://0.0.0.0:${PORT}`);
});
