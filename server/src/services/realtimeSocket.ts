import type { Server } from "http";
import jwt from "jsonwebtoken";
import { WebSocket, WebSocketServer } from "ws";
import { ACCESS_SECRET } from "./security";
import { subscribeLive } from "./realtime";
import { runtimeConfiguration } from "../middleware/runtime.middleware";

export function realtimeTicket(userId: string) {
  return jwt.sign({ id: userId }, ACCESS_SECRET, { algorithm: "HS256", audience: "malikse-live", expiresIn: 30 });
}
export async function startRealtimeSocket(server: Server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2048, perMessageDeflate: false });
  const users = new Map<string, Set<WebSocket>>();
  const alive = new WeakSet<WebSocket>();
  let busAvailable = false;
  const stopBus = await subscribeLive(event => {
    if (event.type === "transport.reset") {
      for (const socket of wss.clients) socket.close(1012, "Resynchronize");
      return;
    }
    const sockets = users.get(event.userId);
    if (!sockets) return;
    const { userId: _userId, ...payload } = event;
    for (const socket of sockets) {
      if (event.type === "session.revoked") socket.close(4001, "Reauthenticate");
      else if (socket.bufferedAmount > 128 * 1024) socket.close(4008, "Resynchronize");
      else if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
    }
  }, () => {
    busAvailable = false;
    for (const socket of wss.clients) socket.close(1012, "Live transport reconnecting");
  }, () => { busAvailable = true; });
  // A separate subscriber reconnect restores delivery. Clients always synchronize after reconnect.
  const upgrade = (req: any, socket: any, head: Buffer) => {
    if ((req.url || "").split("?")[0] !== "/live") { socket.destroy(); return; }
    const { production, origins } = runtimeConfiguration();
    if (req.headers.origin && !origins.includes(req.headers.origin) && (production || origins.length)) {
      socket.destroy(); return;
    }
    if (!busAvailable) { socket.destroy(); return; }
    if (wss.clients.size >= Number(process.env.REALTIME_MAX_CONNECTIONS || 10000)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit("connection", ws));
  };
  server.on("upgrade", upgrade);
  wss.on("connection", socket => {
    let userId: string | undefined;
    let lifetime: NodeJS.Timeout | undefined;
    const deadline = setTimeout(() => socket.close(4001, "Authentication required"), 5000);
    alive.add(socket);
    socket.on("error", () => {});
    socket.on("pong", () => alive.add(socket));
    socket.on("message", raw => {
      if (userId) { socket.close(1008, "Receive-only connection"); return; }
      try {
        const { ticket } = JSON.parse(raw.toString());
        const claims = jwt.verify(ticket, ACCESS_SECRET, { algorithms: ["HS256"], audience: "malikse-live" }) as jwt.JwtPayload;
        if (typeof claims.id !== "string" || !/^[a-f0-9]{24}$/i.test(claims.id)) throw Error();
        const group = users.get(claims.id) || new Set<WebSocket>();
        if (group.size >= 5) { socket.close(4008, "Device limit"); return; }
        userId = claims.id;
        group.add(socket); users.set(userId, group);
        clearTimeout(deadline);
        lifetime = setTimeout(() => socket.close(4001, "Renew session"), 10 * 60_000 + Math.random() * 60000);
        socket.send(JSON.stringify({ type: "sync" }));
      } catch { socket.close(4001, "Invalid ticket"); }
    });
    socket.on("close", () => {
      clearTimeout(deadline); clearTimeout(lifetime);
      if (userId) { const group = users.get(userId); group?.delete(socket); if (!group?.size) users.delete(userId); }
    });
  });
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!alive.has(socket)) { socket.terminate(); continue; }
      alive.delete(socket); socket.ping();
    }
  }, 30000);
  heartbeat.unref();
  return async () => {
    clearInterval(heartbeat); stopBus(); server.off("upgrade", upgrade);
    for (const socket of wss.clients) socket.terminate();
    await new Promise<void>(resolve => wss.close(() => resolve()));
  };
}
