const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { once, EventEmitter } = require('node:events');
const { createServer } = require('node:http');
const { randomBytes } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
const { WebSocket } = require('ws');
const mongoose = require('mongoose');
const live = require('../dist/services/realtime');
let broadcast, disconnectBus, reconnectBus;
live.subscribeLive = async (receive, disconnected, connected) => {
  broadcast = receive; disconnectBus = disconnected; reconnectBus = connected; connected(); return () => {};
};
const { startRealtimeSocket, realtimeTicket } = require('../dist/services/realtimeSocket');
let server, base, stopSocket;
const buyer = String(new mongoose.Types.ObjectId()), staff = String(new mongoose.Types.ObjectId());
before(async () => {
  server = createServer(); stopSocket = await startRealtimeSocket(server);
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); base = `ws://127.0.0.1:${server.address().port}/live`;
});
after(async () => { await stopSocket?.(); await new Promise(resolve => server.close(resolve)); });
async function connect(userId) {
  const socket = new WebSocket(base); await once(socket, 'open');
  const ready = once(socket, 'message'); socket.send(JSON.stringify({ ticket: realtimeTicket(userId) }));
  assert.equal(JSON.parse(String((await ready)[0])).type, 'sync'); return socket;
}
test('authenticated socket isolates recipients, then closes on revocation', async () => {
  const socket = await connect(buyer);
  const frames = []; socket.on('message', value => frames.push(JSON.parse(String(value))));
  broadcast({ type: 'inbox.changed', userId: staff, eventId: 'wrong-user' });
  const next = once(socket, 'message'); broadcast({ type: 'inbox.changed', userId: buyer, eventId: 'correct-user' });
  assert.equal(JSON.parse(String((await next)[0])).eventId, 'correct-user'); assert.equal(frames.length, 1);
  const closed = once(socket, 'close'); broadcast({ type: 'session.revoked', userId: buyer });
  assert.equal((await closed)[0], 4001);
});
test('invalid tickets and attempts to subscribe to another user are rejected', async () => {
  const invalid = new WebSocket(base); await once(invalid, 'open');
  const closed = once(invalid, 'close'); invalid.send(JSON.stringify({ ticket: 'invalid' }));
  assert.equal((await closed)[0], 4001);
  const socket = await connect(buyer); const forbidden = once(socket, 'close');
  socket.send(JSON.stringify({ subscribe: staff })); assert.equal((await forbidden)[0], 1008);
});
test('transport loss disconnects clients, forcing synchronization after recovery', async () => {
  const socket = await connect(buyer); const closed = once(socket, 'close'); disconnectBus();
  assert.equal((await closed)[0], 1012);
  reconnectBus(); const renewed = await connect(buyer); renewed.close(); await once(renewed, 'close');
});
test('idle sockets do not query MongoDB', async () => {
  const User = require('../dist/models/User.model').User;
  const original = User.findById;
  User.findById = () => { throw Error('Unexpected database access'); };
  try { const socket = await connect(buyer); socket.ping(); await once(socket, 'pong'); socket.close(); await once(socket, 'close'); }
  finally { User.findById = original; }
});
test('queue dispatch and push handlers are idempotent; failures remain retryable', async () => {
  const Module = require('node:module');
  const { Notification } = require('../dist/models/Notification.model');
  const { User } = require('../dist/models/User.model');
  const device = require('../dist/services/deviceAlerts');
  const workers = new Map(), queues = new Map(), events = [], streams = [];
  class FakeRedis { on() {} async set() { return null; } disconnect() {} }
  class FakeQueue extends EventEmitter {
    constructor(name) { super(); this.jobs = new Map(); queues.set(name, this); }
    async getJob(id) { return this.jobs.get(id); }
    async add(name, data, options) { this.jobs.set(options.jobId, { data, getState: async () => 'waiting' }); }
    async close() {}
  }
  class FakeWorker extends EventEmitter {
    constructor(name, process) { super(); this.name = name; this.process = process; workers.set(name, this); }
    async close() {}
  }
  class Stream extends EventEmitter {
    constructor() { super(); streams.push(this); }
    next() { return new Promise(resolve => { this.finish = resolve; }); }
    emitChange(change) { this.finish?.(change); }
    async close() { this.finish?.(null); }
  }
  const saved = { findById: Notification.findById, updateOne: Notification.updateOne, watch: Notification.watch,
    userWatch: User.watch, deliver: device.deliverDeviceAlert, publish: live.publishLive, load: Module._load };
  const item = { eventVersion: 1, _id: new mongoose.Types.ObjectId(), recipient: buyer, data: { kind: 'inquiry', id: staff, actorId: staff },
    messageId: new mongoose.Types.ObjectId(), body: 'New message', createdAt: new Date() };
  let sends = 0, fail = false;
  Notification.findById = async () => item;
  Notification.updateOne = async (_filter, update) => { Object.assign(item, update.$set); return { modifiedCount: 1 }; };
  Notification.watch = User.watch = () => new Stream();
  device.deliverDeviceAlert = async () => { if (fail) throw Error('Provider down'); sends++; };
  live.publishLive = async event => events.push(event);
  Module._load = function(name, ...args) {
    if (name === 'bullmq') return { Queue: FakeQueue, Worker: FakeWorker };
    if (name === 'ioredis') return FakeRedis;
    return saved.load.call(this, name, ...args);
  };
  process.env.QUEUE_REDIS_URL = 'redis://test.invalid'; process.env.DEVICE_ALERTS_ENABLED = 'true';
  let stop;
  try {
    const { startNotificationJobs } = require('../dist/services/notificationJobs');
    stop = await startNotificationJobs(); Module._load = saved.load;
    assert.equal(streams.length, 2);
    streams[0].emitChange({ operationType: 'insert', fullDocument: { _id: item._id, listingBroadcast: false } });
    streams[1].emitChange({ operationType: 'update', updateDescription: { updatedFields: { sessionVersion: 2 } },
      documentKey: { _id: buyer } });
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(queues.get('dispatch').jobs.has(String(item._id)), true);
    assert.equal(events.some(event => event.type === 'session.revoked'), true);
    const task = { data: { id: String(item._id) }, attemptsMade: 0 };
    await workers.get('dispatch').process(task); await workers.get('dispatch').process(task);
    assert.equal(events.filter(event => event.type === 'notification').length, 1);
    assert.equal(queues.get('push').jobs.size, 1);
    fail = true; await assert.rejects(workers.get('push').process(task)); assert.equal(item.deliveredAt, undefined);
    fail = false; await workers.get('push').process(task); await workers.get('push').process(task);
    assert.equal(sends, 1);
    item.readAt = new Date(); await workers.get('dispatch').process(task); await workers.get('dispatch').process(task);
    assert.equal(events.filter(event => event.type === 'inbox.changed').length, 1);
    const transient = {
      data: { id: String(new mongoose.Types.ObjectId()), recipient: buyer, title: 'Test alert',
        body: 'Transient body', data: { kind: 'inquiry', id: staff }, createdAt: Date.now() },
      async updateData(data) { this.data = data; },
    };
    Notification.findById = Notification.updateOne = () => { throw Error('Unexpected notification database access'); };
    fail = true;
    await assert.rejects(workers.get('transient').process(transient));
    fail = false;
    await workers.get('transient').process(transient);
    assert.equal(events.filter(event => event.item?.transient).length, 1);
    assert.equal(sends, 2);
  } finally {
    await stop?.(); Module._load = saved.load;
    Notification.findById = saved.findById; Notification.updateOne = saved.updateOne;
    Notification.watch = saved.watch; User.watch = saved.userWatch;
    device.deliverDeviceAlert = saved.deliver; live.publishLive = saved.publish;
  }
});
