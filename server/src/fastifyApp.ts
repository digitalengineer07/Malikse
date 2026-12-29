import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import accepts from "accepts";
import { randomUUID } from "crypto";
import Fastify, { FastifyReply, FastifyRequest } from "fastify";
import { isValidObjectId } from "mongoose";
import qs from "qs";
import { createApp } from "./app";
import { authenticateRequest, optionalAuthActor } from "./middleware/auth.middleware";
import { runtimeConfiguration } from "./middleware/runtime.middleware";
import { Property } from "./models/Property.model";
import { User } from "./models/User.model";
import { googleSignInConfig } from "./routes/auth.routes";
import { isTrustedCookieOrigin } from "./services/browserSession";
import { readDeal } from "./routes/deal.routes";
import { inquiryAssignment, inquiryReadStore, readInbox, readInquiry, syncInquiryStaff } from "./routes/inquiry.routes";
import { OfferError, publishedFilter } from "./services/marketplace";
import { cursorFor, listFields, pageInput } from "./services/pagination";
import { performanceMetrics } from "./services/performanceMetrics";
import { locationSuggestions } from "./services/propertyLocationSuggestions";
import { regionCounts } from "./services/propertyRegions";
import { getPublicSearchResponse } from "./services/propertySearch";
import { canReadProperty, maskPropertyLocationsForAdvisor, publicFields } from "./services/propertyWorkflow";
import { assertPublicGeneration } from "./services/publicCacheGeneration";
import { PublicResponse, publicResponse } from "./services/publicResponseCache";
import { replicaReadPreference } from "./services/readReplica";
import { getRecommendationsResponse } from "./services/recommendationService";
import { workspaceResponse } from "./services/workspaceResponse";

function sendPublicResponse(request: FastifyRequest, reply: FastifyReply, value: PublicResponse) {
  assertPublicGeneration(value.generation);
  const { entry } = value;
  const choices = [...(entry.br ? ["br"] : []), ...(entry.gzip ? ["gzip"] : []), "identity"];
  const encoding = request.headers["accept-encoding"] ? accepts(request.raw).encodings(choices) : "identity";
  const vary = reply.getHeader("Vary");
  reply.header("Vary", vary ? `${vary}, Accept-Encoding` : "Accept-Encoding");
  if (!encoding) return reply.code(406).send();
  const body = encoding === "br" ? entry.br! : encoding === "gzip" ? entry.gzip! : entry.body;
  reply.header("X-Next-Cursor", entry.nextCursor);
  reply.header("X-Search-Cache", value.cacheHit ? "HIT" : "MISS");
  if (encoding !== "identity") reply.header("Content-Encoding", encoding);
  return reply.code(entry.status).type("application/json; charset=utf-8").header("Content-Length", body.length).send(body);
}

/** All property GET routes are native; other APIs remain on Express. */
export function createFastifyApp(isReady?: () => boolean, waitForStartup?: () => Promise<void>) {
  const { production, origins, trustProxy } = runtimeConfiguration();
  const app = Fastify({
    bodyLimit: 100 * 1024,
    requestTimeout: 60_000,
    trustProxy,
    genReqId: () => randomUUID(),
    routerOptions: {
      ignoreTrailingSlash: true,
      caseSensitive: false,
      querystringParser: value => qs.parse(value),
    },
  });
  (app.server as any).headersTimeout = 15_000;
  const legacy = createApp(isReady);
  let waitingForStartup = 0;

  // Handoff happens before body parsing so Express JSON and multipart middleware
  // receive the original, unread request stream.
  app.addHook("onRequest", async (request, reply) => {
    const path = (request.raw.url || "").split("?")[0].replace(/\/$/, "").toLowerCase();
    const requiresReadiness = request.method !== "OPTIONS" && path !== "/health" && path !== "/ready";
    if (requiresReadiness && isReady && !isReady() && waitForStartup && waitingForStartup < 64) {
      waitingForStartup++;
      try { await waitForStartup(); }
      finally { waitingForStartup--; }
      if (reply.raw.destroyed) {
        reply.hijack();
        return;
      }
    }
    if (requiresReadiness && isReady && !isReady()) {
      const origin = request.headers.origin;
      if (origin && (origins.includes(origin) || (!production && !origins.length))) {
        reply.header("Access-Control-Allow-Origin", origin);
        reply.header("Access-Control-Allow-Credentials", "true");
      }
      performanceMetrics.requests++;
      performanceMetrics.completed++;
      performanceMetrics.serverErrors++;
      if (process.env.REQUEST_LOGS === "true" || (production && process.env.REQUEST_LOGS !== "false")) {
        console.warn(JSON.stringify({ event: "api_not_ready", requestId: request.id, method: request.method, status: 503 }));
      }
      reply.code(503).header("Retry-After", "2").header("Cache-Control", "no-store")
        .header("Vary", "Origin").header("Access-Control-Expose-Headers", "X-Request-Id, Retry-After")
        .header("X-Request-Id", request.id).send({ message: "Service is temporarily unavailable. Please try again shortly." });
      return;
    }
    if (!(request.routeOptions.config as { nativePropertyRead?: boolean }).nativePropertyRead) {
      reply.hijack();
      legacy(request.raw as any, reply.raw as any);
    }
  });

  app.register(async native => {
    native.addHook("onRequest", async (request, reply) => {
      performanceMetrics.requests++;
      const start = process.hrtime.bigint();
      reply.header("X-Request-Id", request.id).header("Cache-Control", "no-store");
      reply.raw.once("finish", () => {
        performanceMetrics.completed++;
        if (reply.raw.statusCode >= 500) performanceMetrics.serverErrors++;
        if (process.env.REQUEST_LOGS === "true" || (production && process.env.REQUEST_LOGS !== "false")) {
          console.log(JSON.stringify({
            event: "http_request", requestId: request.id, method: request.method,
            route: request.routeOptions.url, status: reply.raw.statusCode,
            durationMs: Number(process.hrtime.bigint() - start) / 1e6
          }));
        }
      });
      reply.raw.once("close", () => { if (!reply.raw.writableFinished) performanceMetrics.aborted++; });
    });
    await native.register(helmet);
    await native.register(cors, {
      credentials: true,
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (origins.includes(origin)) return callback(null, true);
        if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return callback(null, true);
        return callback(null, !production && !origins.length);
      },
      exposedHeaders: ["X-Request-Id", "X-Search-Cache", "X-Next-Cursor", "RateLimit", "Retry-After"],
      preflight: false, // OPTIONS is handled by the existing Express CORS middleware.
    });
    native.addHook("preValidation", async (request, reply) => {
      if (request.method !== "GET") return;
      const query = request.query as Record<string, unknown>;
      try {
        pageInput(query);
        for (const key of Object.keys(query)) if (key.endsWith("Cursor")) pageInput({ ...query, cursor: query[key] });
      } catch (error: any) { return reply.code(400).send({ message: error.message }); }
    });
    native.setErrorHandler((error: any, request, reply) => {
      const status = error.statusCode === 413 ? 413 : error.statusCode === 400 ? 400 : 500;
      reply.code(status).send({ message: status === 413 ? "Request exceeds the size limit" : status === 400 ? "Invalid request body" : "An unexpected server error occurred", requestId: request.id });
    });
    const nativeRead = { config: { nativePropertyRead: true } };

    // These routes share the existing per-account budget with chat message reads.
    async function readActor(request: FastifyRequest, reply: FastifyReply, chat: boolean) {
      const auth = await authenticateRequest(request.headers.authorization, request.id);
      if (!auth.user) {
        if (auth.status === 503) reply.header("Retry-After", "2");
        reply.code(auth.status || 401).send({ message: auth.message });
        return;
      }
      if (chat && request.method === "GET") {
        const { totalHits, resetTime } = await inquiryReadStore.increment(auth.user.id);
        const seconds = Math.max(1, Math.ceil(((resetTime?.getTime() ?? Date.now() + 60_000) - Date.now()) / 1000));
        reply.header("RateLimit", `"180-in-1min"; r=${Math.max(0, 180 - totalHits)}; t=${seconds}`);
        if (totalHits > 180) {
          reply.header("Retry-After", seconds).code(429).send({ message: "Chat refresh limit reached" });
          return;
        }
      }
      return { user: auth.user, account: auth.account };
    }

    const authReads = {
      ...nativeRead,
      preHandler: async (request: FastifyRequest, reply: FastifyReply) => {
        if (request.headers["x-session-mode"] === "cookie" && !isTrustedCookieOrigin(request.headers.origin)) {
          return reply.code(403).send({ message: "Browser session origin denied" });
        }
      },
    };
    native.get("/auth/google/config", authReads, async () => googleSignInConfig());
    native.get("/auth/me", authReads, async (request, reply) => {
      const actor = await readActor(request, reply, false);
      if (!actor) return reply;
      return reply.send(actor.account);
    });

    // Register the static inbox paths explicitly so they take precedence over :id.
    for (const [suffix, party] of [["", "both"], ["/sent", "buyerId"], ["/received", "staffId"]]) {
      native.get<{ Querystring: Record<string, unknown> }>(`/inquiries${suffix}`, nativeRead, async (request, reply) => {
        const actor = await readActor(request, reply, true);
        if (!actor) return reply;
        try {
          const page = await readInbox({ ...actor, query: request.query }, suffix || "/", party);
          return reply.header("X-Next-Cursor", page.nextCursor).send(page.items);
        } catch {
          return reply.code(500).send({ error: "Could not load conversations" });
        }
      });
    }

    native.get<{ Params: { id: string } }>("/inquiries/:id", nativeRead, async (request, reply) => {
      const actor = await readActor(request, reply, true);
      if (!actor) return reply;
      const { id } = request.params;
      if (!isValidObjectId(id)) return reply.code(400).send({ error: "Invalid inquiry ID" });
      try {
        const { inquiry, staff } = await inquiryAssignment(id, actor.user.id);
        await syncInquiryStaff(inquiry, staff);
        const peer = String(inquiry.buyerId) === actor.user.id ? staff._id : inquiry.buyerId;
        const value = await readInquiry(actor, id, String(peer));
        if (!value) return reply.code(404).send({ error: "Inquiry not found" });
        return reply.send(value);
      } catch (error) {
        if (error instanceof OfferError) return reply.code(error.status).send({ error: error.message });
        return reply.code(500).send({ error: "Could not load inquiry" });
      }
    });

    native.get<{ Params: { id: string } }>("/deals/:id", nativeRead, async (request, reply) => {
      const actor = await readActor(request, reply, false);
      if (!actor) return reply;
      const { id } = request.params;
      if (!isValidObjectId(id)) return reply.code(400).send({ message: "Invalid deal ID" });
      try {
        return reply.send(await readDeal(id, actor.user));
      } catch (error) {
        if (error instanceof OfferError) return reply.code(error.status).send({ message: error.message });
        return reply.code(500).send({ message: "Could not update the deal. Please retry" });
      }
    });

    for (const route of [
      { path: "/properties/search", read: getPublicSearchResponse, busy: "Search is busy. Please try again shortly.", mongo: /Mongo|MongooseServerSelection/ },
      { path: "/properties/regions", read: regionCounts, busy: "Area counts are busy. Please try again shortly.", mongo: /Mongo|Mongoose/ },
      { path: "/properties/regions/suggest", read: locationSuggestions, busy: "Address search is busy. Please try again shortly.", mongo: /Mongo|Mongoose/ },
    ]) {
      native.get(route.path, { config: { nativePropertyRead: true } }, async (request, reply) => {
        try {
          const [response, actor] = await Promise.all([
            route.read(request.query as Record<string, unknown>),
            route.path === "/properties/search"
              ? optionalAuthActor(request.headers.authorization, request.id)
              : Promise.resolve(null),
          ]);
          if (actor?.role === "advisor" && response.entry.status === 200) {
            const rows = JSON.parse(response.entry.body.toString());
            const masked = Array.isArray(rows) ? await maskPropertyLocationsForAdvisor(rows, actor) : rows;
            reply.header("Cache-Control", "private, no-store");
            if (response.entry.nextCursor) reply.header("X-Next-Cursor", response.entry.nextCursor);
            return reply.code(200).send(masked);
          }
          return sendPublicResponse(request, reply, response);
        } catch (error: any) {
          const unavailable = error.status === 503 || error.code === 50 || route.mongo.test(error.name || "");
          if (unavailable) reply.header("Retry-After", "1");
          return reply.code(unavailable ? 503 : 400).send({ message: unavailable ? route.busy : error.message });
        }
      });
    }
    native.get("/recommendations", { config: { nativePropertyRead: true } }, async (request, reply) => {
      try {
        const [response, actor] = await Promise.all([
          getRecommendationsResponse(request.query as Record<string, unknown>, request.headers.authorization),
          optionalAuthActor(request.headers.authorization, request.id),
        ]);
        if (actor?.role === "advisor" && response.entry.status === 200) {
          const rows = JSON.parse(response.entry.body.toString());
          const masked = Array.isArray(rows) ? await maskPropertyLocationsForAdvisor(rows, actor) : rows;
          reply.header("Cache-Control", "private, no-store");
          if (response.entry.nextCursor) reply.header("X-Next-Cursor", response.entry.nextCursor);
          return reply.code(200).send(masked);
        }
        return sendPublicResponse(request, reply, response);
      } catch (error: any) {
        const unavailable = error.status === 503 || error.code === 50 || /Mongo|Mongoose/.test(error.name || "");
        if (unavailable) reply.header("Retry-After", "1");
        return reply.code(unavailable ? 503 : (error.status || 400)).send({ message: error.message || "Recommendations unavailable. Please retry" });
      }
    });
    native.get("/properties/mine", { config: { nativePropertyRead: true } }, async (request, reply) => {
      const auth = await authenticateRequest(request.headers.authorization);
      if (auth.status) return reply.code(auth.status).send({ message: auth.message });
      if (!["user", "agent", "malikse"].includes(auth.user!.role)) return reply.code(403).send({ message: "Forbidden: insufficient role" });
      try {
        const { limit, filter } = pageInput(request.query);
        // Always read seller-owned listings from primary so newly posted/submitted
        // listings appear immediately without read-replica lag.
        const rows = await Property.find({ ownerId: auth.user!.id }).select(listFields).and([filter])
          .sort({ createdAt: -1, _id: -1 }).limit(limit + 1).read("primary").maxTimeMS(5000).lean();
        reply.header("X-Next-Cursor", rows.length > limit ? cursorFor(rows[limit - 1]) : "");
        return reply.send(rows.slice(0, limit));
      } catch (error: any) {
        const invalid = /limit|cursor/i.test(error?.message || "");
        return reply.code(invalid ? 400 : 500).send({ message: invalid ? error.message : "An unexpected server error occurred" });
      }
    });
    native.get<{ Params: { id: string } }>("/properties/:id/workspace", { config: { nativePropertyRead: true } }, async (request, reply) => {
      if (!isValidObjectId(request.params.id)) return reply.code(400).send({ message: "Invalid property ID" });
      const auth = await authenticateRequest(request.headers.authorization);
      if (auth.status) return reply.code(auth.status).send({ message: auth.message });
      try {
        const property = await Property.findById(request.params.id);
        if (!property) return reply.code(404).send({ message: "Property not found" });
        if (!canReadProperty(property, auth.user!)) return reply.code(403).send({ message: "This property is not assigned to you" });
        await property.populate([{ path: "ownerId", select: "name mobile" }, { path: "assignedAdvisorId", select: "name" }, { path: "assignedVerifierId", select: "name" }]);
        const dto = workspaceResponse(property);
        if (auth.user!.role === "advisor") {
          const [masked] = await maskPropertyLocationsForAdvisor([dto], auth.user!);
          return reply.send(masked);
        }
        return reply.send(dto);
      } catch (error: any) { return reply.code(400).send({ message: error.message }); }
    });
    native.get<{ Params: { id: string } }>("/properties/:id", { config: { nativePropertyRead: true } }, async (request, reply) => {
      if (!isValidObjectId(request.params.id)) return reply.code(400).send({ message: "Invalid property ID" });
      try {
        const [response, actor] = await Promise.all([
          publicResponse({ db: Property.db.name, kind: "detail", id: request.params.id }, async () => {
            const property = await Property.findOne({ ...publishedFilter, _id: request.params.id }).select(publicFields + " ownerId").read(replicaReadPreference()).maxTimeMS(1500).lean();
            const owner = property && await User.exists({ _id: property.ownerId, isSuspended: { $ne: true }, isActive: { $ne: false } }).read(replicaReadPreference()).maxTimeMS(1000);
            if (!property || !owner) return { data: { message: "Published property not found" }, status: 404 };
            const { ownerId: _owner, ...dto } = property;
            return { data: dto };
          }),
          optionalAuthActor(request.headers.authorization, request.id),
        ]);
        if (actor?.role === "advisor" && response.entry.status === 200) {
          const dto = JSON.parse(response.entry.body.toString());
          const [masked] = await maskPropertyLocationsForAdvisor([dto], actor);
          reply.header("Cache-Control", "private, no-store");
          return reply.code(200).send(masked);
        }
        return sendPublicResponse(request, reply, response);
      } catch { return reply.header("Retry-After", "1").code(503).send({ message: "Search is busy. Please try again shortly." }); }
    });
  });
  return app;
}


