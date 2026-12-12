const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { randomBytes } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
delete process.env.REALTIME_REDIS_URL;
const mongoose = require('mongoose');
const express = require('express');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const { WebSocket } = require('ws');
const { Notification } = require('../dist/models/Notification.model');
const { Inquiry } = require('../dist/models/Inquiry.model');
const { User } = require('../dist/models/User.model');
const { Property } = require('../dist/models/Property.model');
const live = require('../dist/services/realtime');
const published = [];
live.publishLive = async event => { published.push(event); };
// Exercise the actual socket server with a deterministic transport in place of Redis.
let broadcast;
live.subscribeLive = async (receive, disconnected, connected) => {
  broadcast = receive; connected(); return () => {};
};
const { startRealtimeSocket, realtimeTicket } = require('../dist/services/realtimeSocket');
const Module = require('node:module');
const load = Module._load;
const enqueued = [];
let failQueue = false;
process.env.QUEUE_REDIS_URL = 'redis://test.invalid';
Module._load = function(name, ...args) {
  if (name === 'ioredis') return class { on() {} };
  if (name === 'bullmq') return { Queue: class {
    on() {}
    async addBulk(jobs) {
      if (failQueue) throw Error('Injected queue failure');
      enqueued.push(...jobs.map(job => job.data));
    }
  } };
  return load.call(this, name, ...args);
};
require('../dist/services/transientNotifications');
Module._load = load;
const { messaging } = require('../dist/routes/messaging.routes');
let database, server, base, stopSocket;
let buyer, staff, property, inquiry;
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  await mongoose.connect(database.getUri(), { maxPoolSize: 5, autoIndex: false });
  await Promise.all([Notification.createCollection(), Inquiry.createCollection(), User.createCollection(), Property.createCollection()]);
  buyer = new mongoose.Types.ObjectId(); staff = new mongoose.Types.ObjectId(); property = new mongoose.Types.ObjectId();
  await User.collection.insertMany([{ _id: buyer, name: 'Buyer', role: 'user', isVerifiedIdentity: true, termsAcceptedAt: new Date() },
    { _id: staff, name: 'Staff', role: 'advisor', isActive: true, termsAcceptedAt: new Date() }]);
  await Property.collection.insertOne({ _id: property, ownerId: new mongoose.Types.ObjectId(), status: 'verified', assignedAdvisorId: staff });
  inquiry = await Inquiry.create({ propertyId: property, buyerId: buyer, staffId: staff, message: 'Initial inquiry' });
  const app = express(); app.use(express.json());
  app.use((req, res, next) => {
    const isStaff = req.headers['x-test-actor'] === 'staff';
    req.user = { id: String(isStaff ? staff : buyer), role: isStaff ? 'advisor' : 'user' };
    req.account = { name: 'Test user', isVerifiedIdentity: true, termsAcceptedAt: new Date() };
    res.locals.inquiryBuyer = !isStaff; res.locals.propertyStatus = 'verified'; next();
  });
  app.use('/chat', messaging);
  server = createServer(app); stopSocket = await startRealtimeSocket(server);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
}, { timeout: 300000 });
after(async () => {
  await stopSocket?.(); if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  await mongoose.disconnect(); await database?.stop(); live.closeLiveRedis();
});
async function send(key, text = 'Hello') {
  return fetch(`${base}/chat/${inquiry._id}/message`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, clientMessageId: key }) });
}
test('message replay creates one message and one delivery job and no notification row', async () => {
  const key = 'replay-message-00000001';
  assert.equal((await send(key)).status, 200);
  assert.equal((await send(key)).status, 200);
  assert.equal((await Inquiry.findById(inquiry._id)).messages.length, 1);
  assert.equal(await Notification.countDocuments({}), 0);
  assert.equal(enqueued.length, 1);
  assert.equal(enqueued[0].recipient, String(staff));
  assert.ok(enqueued[0].messageId);
  assert.equal((await send(key, 'Different payload')).status, 409);
});
test('queue failure leaves the committed chat message available', async () => {
  failQueue = true;
  try { assert.equal((await send('queue-failure-message-01')).status, 200); }
  finally { failQueue = false; }
  assert.equal((await Inquiry.findById(inquiry._id)).messages.length, 2);
  assert.equal(await Notification.countDocuments({}), 0);
});
test('concurrent duplicate sends remain idempotent', async () => {
  const results = await Promise.all(Array.from({ length: 5 }, () => send('parallel-message-00001')));
  assert.ok(results.every(result => result.status === 200));
  assert.equal((await Inquiry.findById(inquiry._id)).messages.length, 3);
  assert.equal(await Notification.countDocuments({}), 0);
  assert.equal(enqueued.length, 2);
});
test('reading through a watermark never clears newer notifications or another recipient', async () => {
  await Notification.deleteMany({});
  const through = new Date(Date.now() - 2000), newer = new Date(Date.now() - 1000);
  const [old, recent, other] = await Notification.create([
    { recipient: buyer, messageCreatedAt: through, data: { kind: 'inquiry', id: String(inquiry._id) } },
    { recipient: buyer, messageCreatedAt: newer, data: { kind: 'inquiry', id: String(inquiry._id) } },
    { recipient: staff, messageCreatedAt: through, data: { kind: 'inquiry', id: String(inquiry._id) } },
  ]);
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await fetch(`${base}/chat/${inquiry._id}/read`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ through: through.toISOString() }) });
    assert.equal(response.status, 200);
  }
  assert.ok((await Notification.findById(old._id)).readAt);
  assert.equal((await Notification.findById(recent._id)).readAt, undefined);
  assert.equal((await Notification.findById(other._id)).readAt, undefined);
  assert.equal(await live.unreadCount(String(buyer)), 1);
  assert.ok(published.every(event => event.type !== 'receipt'));
});
test('transcript response does not expose peer read receipts', async () => {
  const response = await fetch(`${base}/chat/${inquiry._id}/messages?live=1`);
  assert.equal(response.status, 200);
  assert.equal('recipientReadAt' in await response.json(), false);
});
async function connect(userId) {
  const socket = new WebSocket(base.replace('http', 'ws') + '/live');
  await once(socket, 'open');
  const ready = once(socket, 'message'); socket.send(JSON.stringify({ ticket: realtimeTicket(userId) }));
  assert.equal(JSON.parse(String((await ready)[0])).type, 'sync');
  return socket;
}
test('socket authentication isolates recipients and supports account revocation', async () => {
  const socket = await connect(String(buyer));
  const frames = []; socket.on('message', value => frames.push(JSON.parse(String(value))));
  broadcast({ type: 'inbox.changed', userId: String(staff), eventId: 'wrong-user' });
  const next = once(socket, 'message');
  broadcast({ type: 'inbox.changed', userId: String(buyer), eventId: 'correct-user' });
  assert.equal(JSON.parse(String((await next)[0])).eventId, 'correct-user');
  assert.equal(frames.length, 1);
  const closed = once(socket, 'close'); broadcast({ type: 'session.revoked', userId: String(buyer) });
  assert.equal((await closed)[0], 4001);
});
test('socket rejects invalid tickets and client-side room selection', async () => {
  const invalid = new WebSocket(base.replace('http', 'ws') + '/live'); await once(invalid, 'open');
  const closed = once(invalid, 'close'); invalid.send(JSON.stringify({ ticket: 'invalid' }));
  assert.equal((await closed)[0], 4001);
  const authenticated = await connect(String(buyer));
  const forbidden = once(authenticated, 'close'); authenticated.send(JSON.stringify({ subscribe: String(staff) }));
  assert.equal((await forbidden)[0], 1008);
});

test('sale notifies owner, winning buyer and every conversation participant once', async () => {
  const { Deal } = require('../dist/models/Deal.model');
  const { changeDeal } = require('../dist/services/dealWorkflow');
  await Deal.createCollection();
  const [owner, winner, interested, previousStaff, saleProperty, saleDeal, otherDeal] =
    Array.from({ length: 7 }, () => new mongoose.Types.ObjectId());
  await Property.collection.insertOne({ _id: saleProperty, ownerId: owner, status: 'verified',
    assignedAdvisorId: staff, reservedDealId: saleDeal, __v: 0 });
  await Deal.collection.insertMany([
    { _id: saleDeal, propertyId: saleProperty, buyerId: winner, staffId: staff, status: 'accepted', __v: 0 },
    { _id: otherDeal, propertyId: saleProperty, buyerId: interested, staffId: staff, status: 'offered', __v: 0 },
  ]);
  await Inquiry.create([
    { propertyId: saleProperty, buyerId: winner, staffId: staff, dealId: saleDeal, message: 'Purchase' },
    { propertyId: saleProperty, buyerId: interested, staffId: previousStaff, message: 'Interested' },
    { propertyId: saleProperty, buyerId: interested, staffId: staff, message: 'Another conversation' },
  ]);
  await changeDeal(String(saleDeal), { id: String(staff), role: 'advisor' }, { status: 'completed' });
  const recipients = [owner, winner, interested, previousStaff, staff];
  const saleAlerts = () => enqueued.filter(alert => ['property.sold', 'deal.closed'].includes(alert.data.eventType));
  const alerts = saleAlerts();
  assert.equal(alerts.length, recipients.length);
  for (const recipient of recipients) {
    const own = alerts.filter(alert => String(alert.recipient) === String(recipient));
    assert.equal(own.length, 1);
    assert.equal(own[0].title, 'Property sold');
    assert.match(own[0].body, /sold/);
  }
  await changeDeal(String(saleDeal), { id: String(staff), role: 'advisor' }, { status: 'completed' });
  assert.equal(saleAlerts().length, 5);
  assert.equal(await Notification.countDocuments({ recipient: { $in: recipients },
    'data.eventType': { $in: ['property.sold', 'deal.closed'] } }), 0);
});
