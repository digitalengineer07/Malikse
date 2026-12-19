const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.REQUEST_LOGS = 'false';
process.env.JWT_ACCESS_SECRET = randomUUID();
process.env.JWT_REFRESH_SECRET = randomUUID();
process.env.OTP_STUB_CODE = '654321';
const mongoose = require('mongoose');
const { createApp } = require('../dist/app');
const { User } = require('../dist/models/User.model');
const { ContactChange } = require('../dist/models/ContactChange.model');
const { PasswordReset } = require('../dist/models/PasswordReset.model');
const { Property } = require('../dist/models/Property.model');
const { Notification } = require('../dist/models/Notification.model');
const { Inquiry } = require('../dist/models/Inquiry.model');
const { createRequiredIndexes, verifyRequiredIndexes } = require('../dist/services/requiredIndexes');
const { generateTokens } = require('../dist/services/security');
const { authenticateRequest } = require('../dist/middleware/auth.middleware');
const passwords = require('../dist/services/passwords').default;
const { validateListing } = require('../dist/services/propertyWorkflow');
const { stopRegionCounts } = require('../dist/services/regionCountStore');
(async () => {
 const dbName = 'malikse_remediation_' + randomUUID().replaceAll('-', '');
 const port = process.env.TEST_MONGO_PORT || '27017';
 assert.match(port, /^\d{1,5}$/);
 await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + dbName, { autoIndex: false });
 let server;
 const realFetch = global.fetch;
 try {
  await assert.rejects(verifyRequiredIndexes());
  const { Inquiry } = require('../dist/models/Inquiry.model');
  await Inquiry.createCollection();
  await Inquiry.collection.createIndex({ sellerId: 1, createdAt: -1 }, { name: 'inquiry_seller_newest' });
  await Inquiry.collection.createIndex({ sellerId: 1, createdAt: -1, _id: -1 }, { name: 'inquiry_seller_cursor' });
  await createRequiredIndexes(); await verifyRequiredIndexes();
  await User.collection.dropIndex('email_1'); await assert.rejects(verifyRequiredIndexes(), /Required index/);
  await createRequiredIndexes(); await verifyRequiredIndexes();
  // Emulate another installation where old names already describe staff keys.
  for (const suffix of ['newest', 'cursor']) {
   await Inquiry.collection.dropIndex('inquiry_staff_' + suffix);
   await Inquiry.collection.dropIndex('inquiry_seller_' + suffix);
   const keys = suffix === 'newest' ? { staffId: 1, createdAt: -1 } : { staffId: 1, createdAt: -1, _id: -1 };
   await Inquiry.collection.createIndex(keys, { name: 'inquiry_seller_' + suffix });
  }
  await createRequiredIndexes(); await verifyRequiredIndexes();
  await createRequiredIndexes(); await verifyRequiredIndexes();
  console.log('PASS: legacy seller indexes coexist with new staff indexes; existing staff aliases are reused; migration is repeatable');
  const password = 'Forest!Strong83';
  const owner = await User.create({ role: 'user', name: 'Audit fixture', email: 'owner@example.test', emailVerifiedAt: new Date(), passwordHash: await passwords.hash(password, 4), isVerifiedIdentity: true, termsAcceptedAt: new Date() });
  const unverified = await User.create({ role: 'user', name: 'Unverified', email: 'unverified@example.test', passwordHash: owner.passwordHash, termsAcceptedAt: new Date() });
  server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const token = generateTokens(owner).accessToken;
  const req = async (path, body, bearer = token, method = 'POST') => {
   const response = await realFetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }, body: body ? JSON.stringify(body) : undefined });
   return { status: response.status, data: await response.json() };
  };
  assert.equal((await req('/users/profile', { email: 'attacker@example.test' }, token, 'PUT')).status, 409);
  assert.equal((await req('/users/profile', { email: '' }, token, 'PUT')).status, 409);
  const missing = await req('/auth/forgot-password', { identifier: 'absent@example.test' }, null);
  const optional = await req('/auth/forgot-password', { identifier: unverified.email }, null);
  assert.equal(missing.status, 200); assert.equal(optional.status, 200);
  assert.equal(missing.data.code, undefined);
  assert.equal(optional.data.code, undefined);
  assert.equal(missing.data.message, optional.data.message);
  assert.equal(missing.data.destination, 'your verified contact');
  assert.equal(optional.data.destination, 'your verified contact');
  assert.ok(missing.data.challengeId && optional.data.challengeId);
  assert.equal(await PasswordReset.countDocuments({ userId: unverified._id }), 0);
  assert.equal((await req('/users/contact-change', { email: 'next@example.test', password: 'wrong' })).status, 401);
  const change = await req('/users/contact-change', { email: 'next@example.test', password }); assert.equal(change.status, 200);
  assert.equal((await User.findById(owner._id)).email, owner.email);
  assert.equal((await req('/users/contact-change/verify', { challenge: change.data.challenge, oldCode: '000000', newCode: '654321' })).status, 400);
  assert.equal((await req('/users/contact-change/verify', { challenge: change.data.challenge, oldCode: '654321', newCode: '654321' })).status, 200);
  assert.equal((await req('/users/contact-change/verify', { challenge: change.data.challenge, oldCode: '654321', newCode: '654321' })).status, 400);
  const changed = await User.findById(owner._id); assert.equal(changed.email, 'next@example.test'); assert.ok(changed.emailVerifiedAt);
  assert.equal((await req('/auth/logout', {})).status, 200);
  assert.equal((await authenticateRequest('Bearer ' + token)).status, 401);
  const login = await req('/auth/login', { email: changed.email, password }, null); assert.equal(login.status, 200);
  const reset = await req('/auth/forgot-password', { identifier: changed.email }, null);
  assert.equal((await req('/auth/reset-password', { challengeId: reset.data.challengeId, code: '654321', newPassword: 'Different!Forest84' }, null)).status, 200);
  assert.equal((await authenticateRequest('Bearer ' + login.data.accessToken)).status, 401);
  assert.equal((await req('/auth/refresh', { refreshToken: login.data.refreshToken }, null)).status, 401);
  const browserLogin = await realFetch(base + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://127.0.0.1:8094', 'X-Session-Mode': 'cookie' }, body: JSON.stringify({ email: changed.email, password: 'Different!Forest84' }) });
  assert.equal(browserLogin.status, 200);
  assert.equal((await browserLogin.json()).refreshToken, 'cookie');
  const setCookie = browserLogin.headers.get('set-cookie'); assert.match(setCookie, /HttpOnly/); assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(';')[0];
  const browserRefresh = origin => realFetch(base + '/auth/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, 'X-Session-Mode': 'cookie', Cookie: cookie }, body: '{}' });
  assert.equal((await browserRefresh('https://attacker.test')).status, 403);
  const rotated = await browserRefresh('http://127.0.0.1:8094'); assert.equal(rotated.status, 200); assert.equal((await rotated.json()).refreshToken, 'cookie');
  assert.equal((await browserRefresh('http://127.0.0.1:8094')).status, 401);
  const valid = { type: 'land', price: 100, totalArea: 100, sellableArea: 90, location: { state: 'Bihar', district: 'Patna', lat: 25, lng: 85 } };
  assert.equal(validateListing(valid), null);
  for (const patch of [{ location: { ...valid.location, state: {} } }, { parcelPoints: {} }, { parcelPoints: Array(501).fill({ lat: 1, lng: 2 }) }, { media: { photos: Array(11).fill('https://example.test/x') } }, { disclosures: { hasLoan: 'false' } }]) assert.ok(validateListing({ ...valid, ...patch }));
  const freshToken = generateTokens(await User.findById(owner._id)).accessToken;
  assert.equal((await req('/properties', { ...valid, media: { photos: ['https://tracker.test/pixel'] } }, freshToken)).status, 400);
  assert.equal((await req('/users/contact-change', { email: 'new@example.test', password }, generateTokens(unverified).accessToken)).status, 409);
  assert.equal((await req('/auth/google', { email: owner.email }, null)).status, 400);
  const buyerId = unverified._id;
  const chatText = 'Can I visit tomorrow? 🏠';
  const inquiry = await Inquiry.create({
   propertyId: new mongoose.Types.ObjectId(), buyerId, staffId: owner._id,
   message: 'I am interested in this property.',
   messages: [{ senderId: buyerId, text: chatText }],
  });
  await Notification.create({
   recipient: owner._id, title: 'New message', body: 'You have a new property message.',
   messageId: inquiry.messages[0]._id, data: { kind: 'inquiry', id: String(inquiry._id) },
  });
  const { genericChatTitle, deviceAlertContent } = require('../dist/services/notificationMessage');
  const notifications = await req('/push/notifications', undefined, freshToken, 'GET');
  assert.equal(notifications.status, 200);
  const chatInboxItem = notifications.data.items.find(item => item.target?.id === String(inquiry._id));
  assert.equal(chatInboxItem?.title, genericChatTitle);
  assert.equal(chatInboxItem?.body, 'You have a new property message.');
  const savedNotification = await Notification.findOne({ recipient: owner._id, messageId: inquiry.messages[0]._id });
  assert.equal((await deviceAlertContent(savedNotification))?.body, chatText);
  const { scanDocumentBytes } = require('../dist/services/documentScanner');
  const previousScanner = process.env.DOCUMENT_SCAN_URL;
  try {
   delete process.env.DOCUMENT_SCAN_URL;
   process.env.NODE_ENV = 'production';
   await assert.rejects(scanDocumentBytes(new Uint8Array([1])), e => e.status === 503);
   process.env.DOCUMENT_SCAN_URL = 'https://scanner.example.test/scan';
   global.fetch = async () => Response.json({ clean: true });
   await scanDocumentBytes(new Uint8Array([1]));
   global.fetch = async () => Response.json({ clean: false });
   await assert.rejects(scanDocumentBytes(new Uint8Array([1])), /did not approve/);
   global.fetch = async () => new Response('', { status: 503 });
   await assert.rejects(scanDocumentBytes(new Uint8Array([1])), e => e.status === 503);
   global.fetch = async () => { throw new Error('offline'); };
   await assert.rejects(scanDocumentBytes(new Uint8Array([1])), e => e.status === 503);
  } finally {
   process.env.NODE_ENV = 'test';
   if (previousScanner === undefined) delete process.env.DOCUMENT_SCAN_URL;
   else process.env.DOCUMENT_SCAN_URL = previousScanner;
  }
  const { PropertyDocument } = require('../dist/models/Document.model');
  const { FileCleanup } = require('../dist/models/FileCleanup.model');
  const { processFileCleanup } = require('../dist/services/fileCleanup');
  const orphanFile = new mongoose.Types.ObjectId();
  const orphanDoc = await PropertyDocument.create({ propertyId: new mongoose.Types.ObjectId(), uploadedBy: owner._id, fileName: 'orphan.pdf', fileUrl: `gridfs:${orphanFile}`, fileSize: 1, type: 'Registry' });
  await mongoose.connection.db.collection('documents.files').insertOne({ _id: orphanFile });
  await mongoose.connection.db.collection('documents.chunks').insertOne({ files_id: orphanFile, n: 0, data: Buffer.from('x') });
  await FileCleanup.create({ _id: `documents:${orphanFile}`, bucket: 'documents', fileId: orphanFile, nextAttemptAt: new Date(0) });
  await processFileCleanup();
  assert.equal(await PropertyDocument.findById(orphanDoc._id), null);
  assert.equal(await mongoose.connection.db.collection('documents.files').countDocuments({ _id: orphanFile }), 0);
  assert.equal(await mongoose.connection.db.collection('documents.chunks').countDocuments({ files_id: orphanFile }), 0);
  console.log('PASS: scanner fails closed, accepts clean verdict, and rejects unsafe/unavailable scans');
  console.log('PASS: indexes, OTP contact changes, account recovery, session revocation, listing validation, and in-app chat notifications');
 } finally {
  global.fetch = realFetch;
  if (server) await new Promise(r => server.close(r));
  await stopRegionCounts();
  assert.equal(mongoose.connection.name, dbName); await mongoose.connection.dropDatabase(); await mongoose.disconnect();
 }
})().catch(e => { console.error(e); process.exitCode = 1; });
