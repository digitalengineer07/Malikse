import { randomUUID } from "crypto";
import type { ErrorRequestHandler, Express, RequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { performanceMetrics } from "../services/performanceMetrics";

export function positiveInteger(name: string, fallback: number, maximum = 100000) {
  const value = process.env[name] === undefined ? fallback : Number(process.env[name]);
  if (!Number.isInteger(value) || value < 1 || value > maximum) throw new Error(`Invalid ${name}`);
  return value;
}

export function runtimeConfiguration() {
  const production = process.env.NODE_ENV === "production";
  const origins = (process.env.CORS_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean);
  if (production && !origins.length) throw new Error("Configure CORS_ORIGINS in production");
  for (const origin of origins) {
    const url = new URL(origin);
    const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    if (url.origin !== origin || !["http:", "https:"].includes(url.protocol) || (production && url.protocol !== "https:" && !isLocalhost)) throw new Error("CORS_ORIGINS must contain exact HTTP(S) origins (HTTPS in production)");
  }
  const proxies = (process.env.TRUSTED_PROXIES || "").split(",").map(value => value.trim()).filter(Boolean);
  const hops = process.env.TRUST_PROXY_HOPS?.trim();
  if (proxies.length && hops) throw new Error("Configure only one of TRUSTED_PROXIES or TRUST_PROXY_HOPS");
  const hopCount = hops ? positiveInteger("TRUST_PROXY_HOPS", 1, 32) : 1;
  const envTrust = process.env.TRUST_PROXY?.trim();
  const trustProxy: boolean | string[] | ((address: string, hop: number) => boolean) = proxies.length
    ? proxies
      : envTrust === "false"
        ? false
    : (_address: string, hop: number) => hop < hopCount;
  return { production, origins, proxies, trustProxy };
}

export function installRuntimeMiddleware(app: Express) {
  const { production, origins, trustProxy } = runtimeConfiguration();
  app.set("trust proxy", trustProxy);
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    performanceMetrics.requests++;
    res.once("finish", () => { performanceMetrics.completed++; if (res.statusCode >= 500) performanceMetrics.serverErrors++; });
    res.once("close", () => { if (!res.writableFinished) performanceMetrics.aborted++; });
    const requestId = randomUUID();
    const start = process.hrtime.bigint();
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("Cache-Control", "no-store");
    res.locals.requestId = requestId;
    res.once("finish", () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      console.log(`[SERVER HTTP] ${req.method} ${/\/kyc(?:\/|\?|$)/i.test(req.originalUrl || req.url) ? "/kyc/[redacted]" : req.originalUrl || req.url} | Status: ${res.statusCode} | ${durationMs.toFixed(1)}ms | ReqId: ${requestId}`);
    });
    next();
  });
  app.use(helmet());
  app.use(cors({
    credentials: true,
    maxAge: 86400,
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (origins.includes(origin)) return callback(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
      return callback(null, !production && !origins.length);
    },
    exposedHeaders: ["X-Request-Id", "X-Search-Cache", "X-Next-Cursor", "RateLimit", "Retry-After", "ETag"],
  }));
  for (const [path, name, limit] of [
    ["/auth/login", "AUTH_LOGIN_LIMIT", 20],
    ["/auth/google", "AUTH_LOGIN_LIMIT", 20],
    ["/auth/register", "AUTH_REGISTER_LIMIT", 10],
    ["/auth/refresh", "AUTH_REFRESH_LIMIT", 120],
  ] as const) {
    app.use(path, rateLimit({
      windowMs: 60_000, limit: positiveInteger(name, limit),
      standardHeaders: "draft-8", legacyHeaders: false,
      validate: { xForwardedForHeader: false, trustProxy: false, default: true },
      skip: req => req.method !== "POST",
      message: { message: "Too many authentication requests. Please try again shortly." },
    }));
  }
}

export const notFound: RequestHandler = (_req, res) => { res.status(404).json({ message: "Endpoint not found" }); };

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error?.type === "entity.too.large" || error?.code === "LIMIT_FILE_SIZE" ? 413
    : error instanceof SyntaxError || error?.name === "MulterError" ? 400 : 500;
  res.status(status).json({ message: status === 413 ? "Request exceeds the size limit" : status === 400 ? "Invalid request body" : "An unexpected server error occurred", requestId: res.locals.requestId });
};
