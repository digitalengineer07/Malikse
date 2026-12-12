# Event-driven chat and notifications

The app shares one receive-only WebSocket while foregrounded. Chat transcript and
inbox requests run on initial load, relevant events, reconnect/resume, manual
refresh, or failed-request retries. Successful idle sessions do not poll. The
single/double message ticks are removed. Private unread watermarks remain.

## Services and storage

- MongoDB remains authoritative. Message writes and their notification outbox
  entries commit in one transaction. Read-watermark updates and notification
  clearing also commit together. Existing deal transactions create their outbox
  entries before commit; sold-property events also notify the listing owner.
- A separate notification worker watches committed notification inserts/read
  changes. It dispatches BullMQ jobs, publishes user events, and sends push.
- Redis for queues must be independent of the disposable cache/live Redis.
  Queue Redis requires AOF, `noeviction`, backups, and appropriate failover in
  production. The included Compose file is for local development, not HA.
- Notifications are their own durable outbox; there is no additional event
  collection. A bounded, centrally leased recovery scan runs every minute to
  recover missed change-stream events and Redis job loss. Each scan processes up
  to 500 rows per category and persists its cursor. Recovery time grows with a
  large outage backlog; monitor the oldest pending age.
- Queue jobs carry IDs only. Stable job IDs plus persisted realtime/push state
  make retries safe. External push can still duplicate after an ambiguous
  provider timeout; notification IDs and Android notification tags are stable.
- Unread totals use indexed counts cached under a per-user generation, with
  in-process concurrent-request coalescing and a 30-second cache TTL. They are
  **not** permanent Redis counters. Inbox pages use indexed cursor pagination
  without inquiry joins or per-row message reads. Chat previews are generic to
  avoid exposing content after reassignment. New inbox items are inserted locally
  from socket events; read-state changes/reconnection refresh the bounded page.
- WebSocket pings do not query MongoDB. Connections use short-lived, authenticated
  tickets sent in a frame (never URLs), server-assigned user routing, bounded
  buffering, a connection cap, and periodic session renewal. Redis interruptions
  disconnect clients so they reauthenticate and synchronize.

## Configuration and rollout

1. Use a MongoDB replica set (required for transactions and change streams).
   Back up the database and run `npm run build` and `npm run db:indexes:prod`
   before starting the new release. Index creation is additive.
2. Provision queue and live Redis. Locally:
   `docker compose -f compose.notifications.yml up -d`.
3. Configure the API and worker:

   ```dotenv
   REALTIME_ENABLED=true
   REALTIME_REDIS_URL=redis://127.0.0.1:6381
   QUEUE_REDIS_URL=redis://127.0.0.1:6380
   REALTIME_MAX_CONNECTIONS=10000
   DEVICE_ALERTS_ENABLED=true
   FIREBASE_PROJECT_ID=your-project-id
   GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/firebase-service-account.json
   ```

   Use private TLS endpoints and authentication for remote Redis. The queue URL
   is a standalone/HA primary endpoint, not the existing six-node cache-cluster
   configuration. Give every process the same JWT signing configuration. Firebase
   credentials belong only on the worker; the Android config is not a server key.

4. Deploy the API and start `npm run worker:notifications` as a separate supervised
   process with automatic restart. Start at one worker process: dispatch concurrency
   4, push concurrency 4 with a global 20-jobs/second limiter, broadcast concurrency
   1. Each push job handles at most 100 device tokens. Budget MongoDB pools across
   **all** API and worker processes; `MONGO_MAX_POOL_SIZE` is per process.
5. Configure the load balancer for HTTP/1.1 WebSocket upgrades at `/live`, with an
   idle timeout greater than the 30-second heartbeat (for example 90 seconds).
   Sticky sessions are unnecessary. HTTP and WebSocket routes must reach the same
   deployment/signing configuration. `CORS_ORIGINS` controls browser origins.
6. Add the Android Firebase app to the Firebase project and supply
   `GOOGLE_SERVICES_JSON` during the Expo native build. Enable Firebase Cloud
   Messaging API and the service account's send permission. Build and install a
   new Android app; Expo Go is not supported for push. If the socket uses a
   separate host, set `EXPO_PUBLIC_REALTIME_URL=wss://host/live` at build time.
7. Roll out the backend/worker before the new client. Old Expo tokens remain
   supported; the client replaces its previous token when registering native FCM.
   Keep the existing Expo receipt checker during the transition. The existing
   legacy long-poll endpoint remains for older installed apps; the new client
   never sends a watch request.
8. Enable for a small cohort first and test a real device in foreground,
   background, terminated, permission-denied, and notification-tap scenarios.
   Confirm chat, property sold, and deal updates, including multiple devices and
   account switching. iOS and browser push are not added by this Android change.

## Operations

Run `npm run notifications:status` to inspect queue depths and oldest pending live
event age. The admin notification-failure view includes both push and dispatch
failures. After fixing a provider/configuration error, retry a particular record
with `npm run notifications:status -- <notification-id>`.

Alert on sustained dispatch lag, waiting/failed jobs, worker restarts, Redis memory,
Mongo pool wait time, and FCM errors. Finished jobs are removed; failed jobs are
retained for up to seven days/10,000 jobs per queue, with durable failure state in
MongoDB. Disabled device alerts leave push records pending so enabling delivery
can recover them; expired messages are skipped by the delivery TTL.

Redis failure does not roll back committed messages or make the HTTP API depend
on Redis startup. It delays live events/push until recovery. MongoDB failure
rejects writes rather than acknowledging unsaved messages. A killed notification
worker must be restarted by the process supervisor.

## Verification and capacity

- `npm run test:notifications`: real local WebSocket tests and queue-handler tests
  with mocked Redis/provider boundaries; no external credentials required.
- `npm run test:notification-transactions`: isolated MongoDB replica-set tests for
  atomic rollback, duplicate/concurrent sends, private read state and bounded read
  watermarks. Requires a MongoDB test binary; set `MONGOMS_SYSTEM_BINARY` to an
  installed `mongod`, or allow mongodb-memory-server-core to download it.
- In `../app`: `npx tsc --noEmit` and
  `node scripts/test-chat-recovery.cjs`.

The transaction suite was prepared but could not finish in this workspace: no
local MongoDB binary was available and the Windows binary download was too slow.
Live Redis failover, FCM device delivery, and 10,000-connection load tests still
require a configured staging environment. A 10,000-socket cap is not a verified
capacity claim. Run burst, reconnect-storm, worker-kill and Redis-failover tests
before increasing production traffic.

Messages still use the existing embedded inquiry storage and 1,000-message limit.
Moving messages into a separate collection, permanent materialized unread totals,
and caching historical inbox pages are separate schema/scale upgrades. No existing
message history was migrated by this change.
