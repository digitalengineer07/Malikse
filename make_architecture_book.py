from pathlib import Path
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, PageBreak, Table, TableStyle, KeepTogether
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.units import inch
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from xml.sax.saxutils import escape

ROOT=Path(__file__).parent
OUT=ROOT/'output/pdf/MalikSe_Server_Architecture_Case_Study.pdf'
OUT.parent.mkdir(parents=True,exist_ok=True)
font=Path('C:/Windows/Fonts/arial.ttf')
if font.exists(): pdfmetrics.registerFont(TTFont('Body',str(font)))
else: font='Helvetica'
F='Body' if font!='Helvetica' else 'Helvetica'
styles=getSampleStyleSheet()
styles.add(ParagraphStyle(name='TitleX',fontName=F,fontSize=26,leading=32,spaceAfter=20,textColor=colors.HexColor('#17324d'),alignment=TA_CENTER))
styles.add(ParagraphStyle(name='H1X',fontName=F,fontSize=17,leading=22,spaceBefore=14,spaceAfter=10,textColor=colors.HexColor('#17324d')))
styles.add(ParagraphStyle(name='H2X',fontName=F,fontSize=12,leading=16,spaceBefore=12,spaceAfter=5,textColor=colors.HexColor('#23627c')))
styles.add(ParagraphStyle(name='BodyX',fontName=F,fontSize=9.5,leading=14,spaceAfter=7))
styles.add(ParagraphStyle(name='CodeX',fontName='Courier',fontSize=8,leading=11,backColor=colors.HexColor('#f0f4f7'),leftIndent=8,spaceAfter=7))
story=[]
def p(t): story.append(Paragraph(escape(t),styles['BodyX']))
def h(t): story.append(Paragraph(escape(t),styles['H1X']))
def sub(t): story.append(Paragraph(escape(t),styles['H2X']))
def code(t): story.append(Paragraph(escape(t).replace('\n','<br/>'),styles['CodeX']))
def page(): story.append(PageBreak())
def bullets(items):
 for x in items:p('• '+x)
def chapter(n,title,paras):
 page();h(f'{n}. {title}')
 for x in paras:p(x)

story += [Spacer(1,1.4*inch),Paragraph('MalikSe<br/>Server Architecture',styles['TitleX']),Paragraph('A technical case study and operations handbook',styles['TitleX']),Spacer(1,.3*inch)]
p('Edition: 8 December 2026. Based on the repository and available MalikSe project chats. This describes code and deployment configuration; actual VPS state must be rechecked operationally.')
p('Audience: engineers, operators, reviewers, and case-study readers. Credentials, private keys, and connection strings are intentionally excluded.')
page();h('Index / Table of Contents')
chapters=['Scope and evidence','System overview and request journey','VPS and edge configuration','Application runtime and process model','MongoDB data architecture','Redis architecture','Messaging, notifications and push','Functional component catalogue','Security and privacy boundaries','Build, release and rollback','Monitoring command handbook','Failure modes and recovery','Capacity, limitations and future work','Source register']
for i,c in enumerate(chapters,1):p(f'{i:02d}  {c}  ................................  {i+2}')
p('Chapter page numbers are listed above and printed in the footer.')
chapter(1,'Scope and evidence',[
'MalikSe is a verified owner-to-buyer property marketplace. The backend repository is a Node.js and TypeScript application with Fastify as the current listener and an Express fallback. MongoDB via Mongoose is the authoritative data store. PM2 supervises the production API and notification worker. A reverse proxy terminates HTTPS and forwards traffic to the API on port 5000.',
'Evidence was reconciled from the current repository, deployment documentation and selected project chats about Bluehost hosting, replica reads, realtime notifications and the newer request to avoid persisting notifications. Code represents implemented behavior; .env.example and Compose files contain options and local examples, not proof that every service is enabled on the VPS.',
'A November 30 chat recorded two PM2 daemons competing for port 5000: root served the API from an older checkout while the restricted deployment account restarted on EADDRINUSE. The deployment script now refuses root execution and targets the restricted account. The present live owner of port 5000 was not directly verified for this book.',
'The December 8 notification change introduces transient Redis-backed alerts. The older notification deployment guide still describes a durable MongoDB notification outbox. Treat the guide as historical where it conflicts with current source. Validate the release currently running before assuming the new path is live.' ])
chapter(2,'System overview and request journey',[
'A client (Expo mobile app or web site) sends HTTPS requests to server.malikse.com. DNS reaches the VPS. Nginx and Certbot provide routing and TLS, then forward to the Node listener on port 5000. The API checks trust-proxy rules, authentication, authorization, input limits and rate limits before calling route services. Services use MongoDB for durable state, GridFS or shared uploads for files, and optional Redis for response caching and realtime work.',
'For a public listing read, the property route calls search services, admission control and caches, then MongoDB. If replica mode is enabled and healthy, eligible reads use the secondary. Mutations and authorization checks remain on the primary. The response is compressed according to configuration and returned through the reverse proxy.',
'For a chat send, the API validates the session and conversation, persists the message in MongoDB, and dispatches a live event. A worker and queue may send device push via Firebase. The client reconnects and reloads authoritative state if a realtime event is missed. New transient alerts are intended to avoid permanent notification rows.' ])
sub('Architecture at a glance')
code('Mobile app / Web site\n        | HTTPS / WSS\nDNS -> Nginx + TLS on VPS\n        | HTTP :5000 / WS :5000/live\nPM2 -> Node API (Fastify / Express fallback)\n        |-- MongoDB Atlas replica set: primary + optional secondary\n        |-- GridFS / shared uploads\n        |-- Redis: public cache, live pub/sub, durable queue\nPM2 -> notification worker -> Redis/BullMQ -> FCM / Expo push')
chapter(3,'VPS and edge configuration',[
'The deployment target documented in the repository is a Bluehost root VPS, administered through a restricted Linux account named malikse-deploy for application releases. The deployment address in the workflow is 129.121.184.197; the public API hostname is server.malikse.com. A separate root account is needed for system-level changes, but the release script explicitly refuses to run as root.',
'Nginx and Certbot are existing VPS components. They should serve HTTPS and proxy HTTP and WebSocket traffic to port 5000. The repo does not contain a complete live Nginx configuration, firewall policy, certificate details, OS version, CPU/RAM allocation, or provider console settings. These are unknown, rather than assumed.',
'The API has /health for liveness and /ready for readiness. The listener opens before database and region-count initialization; /ready and API routes return 503 until initialization completes. Proxy trust must be configured using actual ingress IP/CIDR values in TRUSTED_PROXIES, or a verified fixed hop count in TRUST_PROXY_HOPS. Incorrect proxy trust can spoof client IP and undermine rate limits.',
'WebSocket /live requires HTTP/1.1 upgrade forwarding and a proxy idle timeout longer than the 30-second heartbeat. The notification deployment notes give 90 seconds as an example. Direct access to port 5000 should be blocked if a proxy-hop trust rule is used. Confirm this against the live Nginx and firewall configuration.' ])
chapter(4,'Application runtime and process model',[
'The server is compiled from TypeScript to dist with npm run build, then node dist/index.js starts the API. The package includes Fastify, Express fallback, Mongoose, BullMQ, Redis clients, ws, Firebase Admin, Twilio/SMTP integrations, Multer, Sharp, JWT and security middleware. Build and runtime versions must be checked on the VPS; GitHub Actions uses Node 24.',
'PM2 manages malikse-api and malikse-notifications in fork mode. The API process may also run a MongoDB-backed submission worker when SUBMISSION_WORKER_ENABLED=true. A separate submission worker can be deployed with that flag false. MongoDB connection pool settings are per process, so the aggregate budget includes all API and worker processes.',
'The current release script starts the API first, waits up to 45 readiness checks, starts the notification worker, checks that it stays online, saves PM2 state and records the release. This is a brief-interruption deployment rather than a zero-downtime cluster swap. A PM2 restart of an old script path does not move it to a newly unpacked release.' ])
chapter(5,'MongoDB data architecture',[
'MongoDB is authoritative for users, properties, deals, inquiries and chat, document metadata and GridFS files, region counts, search state, account deletion, support, registrations and related workflow records. Mongoose models encode schema behavior. Transactions require a replica set; change streams used by the earlier notification design also require one. The production Atlas topology and exact tier were not verified for this edition.',
'The model catalogue includes User, Property, Deal, Inquiry, Document, DocumentDownload, Engagement, RegionCount, SearchCache, SearchPreference, Registration, PasswordReset, ContactChange, AccountDeletion, FileCleanup, AssignmentCursor, SupportTicket, PushDevice, PushReceipt and Notification. The Notification model exists, while recent work changes whether new alerts are saved there. Do not infer retention from model presence.',
'With MONGO_READ_REPLICA=true, startup verifies a secondary. Public property search, details, locations, region counts, saved properties and owner listing pages use the secondary; writes and authorization use the primary. Conversations use the primary for newest six and secondary for older content. Older messages page in batches up to 50. Replica lag may yield 503 with Retry-After instead of moving the pagination cursor.',
'Production indexes are prepared with npm run db:indexes:prod before deployment. The app verifies required indexes before readiness. Search uses text and filter indexes, polling has its own index, and region counts are materialized. GridFS is the new document storage path; old local uploads may still exist, so migration must run before removing a shared upload volume.' ])
chapter(6,'Redis architecture',[
'Redis has separate purposes. PUBLIC response caching can use REDIS_URL or REDIS_CLUSTER_NODES; if Redis is unavailable, a bounded 32 MiB local cache can remain. Production caching depends on PUBLIC_CACHE_SINGLE_WRITER and invalidation assumptions. Cached candidate IDs are never an authority for private state or final visibility checks.',
'REALTIME_REDIS_URL supports live cross-process event delivery. QUEUE_REDIS_URL is for BullMQ jobs and must be independent of disposable cache/live Redis. The local notification Compose file binds queue Redis to 127.0.0.1:6380 with AOF, noeviction and a volume; live Redis is 127.0.0.1:6381 with allkeys-lru. The six-port local cache cluster is a separate development configuration on 7000-7005. These Compose files do not prove production Redis is installed or highly available.',
'The recent transient notification change uses Redis-backed queueing and session memory in the app instead of saving every new alert in MongoDB. This improves database write load but changes recovery and retention semantics. Check the deployed commit, worker health, queue persistence and push retry behavior before treating it as production behavior.',
'Queue Redis should have persistence, noeviction, backups and failover when used for important delivery. Live/cache Redis may evict or be rebuilt. Credentials and TLS are required for remote endpoints. Inspect each endpoint and its policy independently.' ])
chapter(7,'Messaging, notifications and push',[
'The app uses a single receive-only WebSocket while foregrounded. Chat and inbox refresh on initial load, relevant events, reconnect/resume and manual refresh, rather than successful idle polling. Socket tickets are short-lived and authenticated; they are sent in a frame rather than a URL. Per-user routing is assigned by the server, with connection and buffer limits.',
'BullMQ dispatches notification and push work. Firebase Admin sends Android FCM when configured; legacy Expo token support remains during migration. Device credentials belong on the worker, and the Android google-services file is a client build input rather than a server key. iOS and browser push were not part of the documented Android rollout.',
'The prior durable design stored Notification rows as an outbox and used change streams plus a recovery scan. The latest chat changed this toward transient Redis events and in-memory client alerts. The repository still includes legacy models and status tools. A case-study reader should treat notification durability as version-dependent and verify the active release and tests.' ])
chapter(8,'Functional component catalogue',[
'Route modules: auth handles registration, login and token flows; user handles profiles; property, photo, recommendation and parcelPlaces handle listing lifecycle, media, discovery and location suggestions; inquiry and messaging handle conversations; deal handles sale workflow; document handles uploads and access; advisor, admin, kyc and kycVerification handle review and operations; push handles device registration; support handles tickets; accountDeletion and contactChange handle privacy and account changes.',
'Service modules split responsibilities: propertySearch and marketplace implement discovery; propertyWorkflow and submissionQueue manage review/queue transitions; regionCountStore and regionCountHooks maintain location counts; readReplica and mongoPool manage database routing and pools; publicResponseCache, publicCacheGeneration, searchMemory and redis implement caches; realtime, realtimeSocket, notificationQueue, notificationJobs, transientNotifications and transientNotificationWorker implement live alerts; firebasePush and deviceAlerts send push; documentScanner and fileCleanup protect and clean files; security, passwords, browserSession and mailer handle trust, credentials and messaging.',
'Supporting scripts create and verify indexes, rebuild region counts, migrate documents, run submission/notification workers, check notifications and perform isolated load or integration tests. Local benchmark results must not be interpreted as production capacity. The web and Expo app are clients; their build and deployment are separate from this server pipeline.' ])
chapter(9,'Security and privacy boundaries',[
'JWT access and refresh secrets are server-only. Passwords are hashed. Login, registration and refresh have separate rate limits. CORS_ORIGINS controls browser origins. Proxy trust determines which client IP is used for those controls. File upload limits, document scanning and KYC feature flags are explicit configuration concerns.',
'The GitHub deployment workflow stores only restricted SSH private key and verified known-host entry as Actions secrets. It does not embed the database URI, .env or server credentials in the archive. The VPS shared .env has mode 600; releases link to it. Firebase service-account JSON stays server-side. Never publish rollback.json because it can contain process environment values.',
'Production document uploads fail closed without a configured malware scan service. Real KYC is disabled by default in the example; demo KYC is a separate explicit mode and must not be confused with verified identity. Validate actual production flags and data handling against current policy before making compliance claims.' ])
chapter(10,'Build, release and rollback',[
'A push to the testing branch affecting server or deployment files, or a manual workflow dispatch, triggers GitHub Actions. The workflow checks out the exact commit, installs dependencies, archives the server, verifies the deploy shell tests, configures SSH with host-key checking, uploads the archive and runs deploy/bluehost.sh as malikse-deploy. It then checks public HTTPS /ready.',
'The VPS creates /srv/malikse/deploy/releases/<commit>-<run>-<attempt>, installs and builds, links /srv/malikse/server/.env and uploads, captures a private rollback PM2 configuration, switches PM2 processes, checks local readiness, saves process state and records current-release. On local deployment failure the script attempts to restore the prior API. External HTTPS failure after a healthy local switch requires edge investigation.',
'PM2 startup is configured through systemd for malikse-deploy. Keep the active and previous release. Check disk space before pruning old archives or releases; never remove a release until confirming it is neither current nor rollback target. Environment-only changes require an --update-env restart of the correct PM2 owner.' ])
chapter(11,'Monitoring command handbook',[
'Run these on the VPS. First establish which PM2 daemon owns port 5000; the November incident showed that root and malikse-deploy can each have independent PM2 process lists. Avoid copying log lines containing secrets into tickets or reports.' ])
for title,cmds in [
 ('API and PM2',"runuser -l malikse-deploy -c 'pm2 status'\nrunuser -l malikse-deploy -c 'pm2 describe malikse-api'\nrunuser -l malikse-deploy -c 'pm2 logs malikse-api --lines 100 --nostream'\nrunuser -l malikse-deploy -c 'pm2 logs malikse-notifications --lines 100 --nostream'\npm2 status  # root daemon, only to diagnose duplicate ownership"),
 ('Readiness, listener and edge',"curl -fsS http://127.0.0.1:5000/health\ncurl -fsS http://127.0.0.1:5000/ready\ncurl -fsS https://server.malikse.com/ready\nss -ltnp 'sport = :5000'\nps -eo user:20,pid,ppid,args | grep -E '[P]M2|[n]ode.*dist/index'"),
 ('Host and proxy',"uptime; free -h; df -h\nsystemctl status nginx --no-pager\nnginx -t\nsystemctl status pm2-malikse-deploy --no-pager\nsystemctl list-timers | grep -i certbot"),
 ('MongoDB and Redis',"cd /srv/malikse/deploy/releases/<active-release>\nnpm run db:verify-replica\nnpm run notifications:status\nredis-cli -p 6380 INFO persistence\nredis-cli -p 6380 INFO memory\nredis-cli -p 6381 INFO memory"),
 ('Release and incident checks',"cat /srv/malikse/deploy/current-release\nrunuser -l malikse-deploy -c 'pm2 jlist'\njournalctl -u nginx -n 100 --no-pager\njournalctl -u pm2-malikse-deploy -n 100 --no-pager")]:
 sub(title);code(cmds)
chapter(12,'Failure modes and recovery',[
'Port 5000 collision: compare ss, ps and both PM2 homes before stopping anything. A PM2 online state can appear briefly during a restart loop; local /ready and the actual listener PID establish which process serves traffic. The documented November incident involved root serving an older checkout while malikse-deploy repeatedly failed to bind.',
'MongoDB outage or missing indexes: /ready should fail. Check Atlas health, URI reachability, replica-set role and pool exhaustion. Do not acknowledge writes that were not committed. Run index creation as a planned maintenance step, not blindly during an incident.',
'Secondary lag: recent content may not appear on secondary. The API should keep primary writes and authorization authoritative. For chat pagination, honor 503 and Retry-After; do not skip a cursor.',
'Redis queue failure: live/push work is delayed. Inspect queue persistence, memory policy, worker logs and job backlog. A cache outage is less severe because cache reads fall back to database or local cache. Distinguish the queue endpoint from cache/live endpoints.',
'Worker failure: inspect malikse-notifications process, logs and restart count. Validate the actual notification version; older durable outbox recovery and newer transient dispatch have different recovery guarantees.',
'Edge failure: if local /ready succeeds but HTTPS /ready fails, investigate Nginx, firewall, DNS and certificate renewal. Do not roll back a healthy API solely because the public edge is failing.' ])
chapter(13,'Capacity, limitations and future work',[
'The repository contains load plans and local reports, including 10,000-user and PM2 sweeps. These are qualification work, not proof that the single VPS sustains 10,000 requests per second or 10,000 WebSockets. The realtime configuration cap is a ceiling, not a measured capacity guarantee. Staging tests should include burst load, reconnect storms, Redis failover, worker termination, Atlas lag and external push delivery.',
'A single VPS is a failure domain for the API, proxy and any Redis running there. MongoDB Atlas reduces database host coupling, but network and cluster availability remain dependencies. The current deployment swaps a single API process with a short interruption. Scaling to multiple API processes requires shared rate-limit state, cache invalidation strategy, pool budgeting, websocket fanout and deployment orchestration.',
'The immediate documentation gap is live-state inventory: OS and host resources, Nginx site file, firewall, TLS renewal, Redis topology, Atlas tier, backups and current PM2 owner. Record these from authenticated VPS and Atlas consoles without putting secrets into this case-study PDF.' ])
chapter(14,'Source register',[
'Primary repository sources: README.md; server/HOSTING.md; server/NOTIFICATION_DEPLOYMENT.md; server/ACCOUNT_DELETION.md; server/.env.example; server/package.json; server/compose.notifications.yml; server/compose.redis.yml; deploy/BLUEHOST.md; deploy/bluehost.sh; .github/workflows/bluehost-deploy.yml; server/src/routes, models and services.',
'Project chat evidence: “Choose Bluehost hosting software” (VPS and PM2 port-owner incident); “Route property reads to replica” (read routing and Atlas work); “right now in chat there is feature which show sinle tick fo…” (realtime and push); “Stop saving notifications” (new transient notification behavior). Chat claims were cross-checked against current source where possible.',
'Interpretation rule: source code and deployment script describe intended current behavior, docs describe documented operations, chat logs describe observations at their dates. None alone proves the exact state of the live VPS on 8 December 2026.' ])

def footer(c,d):
 c.saveState();c.setStrokeColor(colors.HexColor('#c9d5dd'));c.line(46,43,566,43);c.setFont(F,8);c.setFillColor(colors.HexColor('#607482'));c.drawString(46,30,'MalikSe server architecture | 8 Dec 2026');c.drawRightString(566,30,str(d.page));c.restoreState()
doc=SimpleDocTemplate(str(OUT),pagesize=(612,792),leftMargin=48,rightMargin=48,topMargin=55,bottomMargin=60,title='MalikSe Server Architecture Case Study',author='OpenAI Codex')
doc.build(story,onFirstPage=footer,onLaterPages=footer)
print(OUT)
