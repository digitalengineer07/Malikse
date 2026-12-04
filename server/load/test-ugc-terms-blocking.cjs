const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.REQUEST_LOGS = 'false';
process.env.JWT_ACCESS_SECRET = randomUUID();
process.env.JWT_REFRESH_SECRET = randomUUID();
const mongoose = require('mongoose');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const { createApp } = require('../dist/app');
const { User } = require('../dist/models/User.model');
const { Property } = require('../dist/models/Property.model');
const { createRequiredIndexes, verifyRequiredIndexes } = require('../dist/services/requiredIndexes');
const { generateTokens } = require('../dist/services/security');
const { stopRegionCounts } = require('../dist/services/regionCountStore');

async function call(base, path, actor, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(actor ? { Authorization: 'Bearer ' + generateTokens(actor).accessToken } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

(async () => {
  const binary =
    process.platform === 'win32' && process.arch === 'arm64'
      ? { platform: 'win32', arch: 'x64', version: '7.0.14' }
      : undefined;
  const mongo = await MongoMemoryReplSet.create({
    ...(binary ? { binary } : {}),
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });
  let server;
  try {
    const dbName = 'malikse_ugc_terms_blocking_' + randomUUID().replaceAll('-', '');
    await mongoose.connect(mongo.getUri(), { dbName, autoIndex: false });
    await createRequiredIndexes();
    await verifyRequiredIndexes();

    const [owner, buyer, otherBuyer, advisor, admin] = await User.create([
      { name: 'Owner NoTerms', role: 'user', mobile: '9200000001', email: 'owner@ugc.test', passwordHash: 'hash', isVerifiedIdentity: true },
      { name: 'Buyer NoTerms', role: 'user', mobile: '9200000002', email: 'buyer@ugc.test', passwordHash: 'hash', isVerifiedIdentity: true },
      { name: 'Other Buyer', role: 'user', mobile: '9200000003', email: 'other@ugc.test', passwordHash: 'hash', isVerifiedIdentity: true, termsAcceptedAt: new Date() },
      { name: 'Advisor Staff', role: 'advisor', mobile: '9200000004', passwordHash: 'hash', isVerifiedIdentity: true, termsAcceptedAt: new Date() },
      { name: 'Moderator Admin', role: 'admin', mobile: '9200000005', passwordHash: 'hash', isVerifiedIdentity: true, termsAcceptedAt: new Date() },
    ]);

    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = 'http://127.0.0.1:' + server.address().port;

    const listingBody = {
      title: 'Gated Terms Test Plot',
      type: 'land',
      location: { state: 'Bihar', district: 'Patna', lat: 25.6, lng: 85.1 },
      price: 1500000,
      totalArea: 1000,
      sellableArea: 1000,
      media: { photos: [], videos: [] },
    };

    // 0. Registration rejects explicit termsAccepted: false
    const rejReg = await call(base, '/auth/register', null, {
      name: 'Declined Terms User',
      method: 'email',
      email: 'declined@ugc.test',
      password: 'Password!123',
      termsAccepted: false,
    });
    assert.equal(rejReg.status, 400);

    // 1. Terms acceptance enforced before first listing
    const blockedListing = await call(base, '/properties', owner, listingBody);
    assert.equal(blockedListing.status, 403);
    assert.equal(blockedListing.data.code, 'TERMS_NOT_ACCEPTED');

    const ownerAccepted = await call(base, '/users/accept-terms', owner, {});
    assert.equal(ownerAccepted.status, 200);
    assert.ok(ownerAccepted.data.user.termsAcceptedAt);

    const createdProp = await call(base, '/properties', owner, listingBody);
    assert.equal(createdProp.status, 201);
    const propId = createdProp.data._id;

    // Create a second property published via admin/staff simulation
    const secondPropRes = await call(base, '/properties', owner, { ...listingBody, title: 'Second Plot For Block Test' });
    assert.equal(secondPropRes.status, 201);
    await Property.updateMany(
      { _id: { $in: [propId, secondPropRes.data._id] } },
      { $set: { status: 'verified', assignedAdvisorId: advisor._id, 'badges.fullyVerified': true, 'advisorReview.decision': 'approve' } }
    );

    // 2. Terms acceptance enforced before first inquiry/message/offer
    const blockedInquiry = await call(base, '/inquiries', buyer, { propertyId: propId, message: 'Interested in plot' });
    assert.equal(blockedInquiry.status, 403);
    assert.equal(blockedInquiry.data.code, 'TERMS_NOT_ACCEPTED');

    const blockedOffer = await call(base, `/deals/${propId}/offer`, buyer, { amount: 1200000 });
    assert.equal(blockedOffer.status, 403);
    assert.equal(blockedOffer.data.code, 'TERMS_NOT_ACCEPTED');

    const buyerAccepted = await call(base, '/users/accept-terms', buyer, {});
    assert.equal(buyerAccepted.status, 200);
    assert.ok(buyerAccepted.data.user.termsAcceptedAt);

    const createdInquiry = await call(base, '/inquiries', buyer, { propertyId: propId, message: 'Hello advisor' });
    assert.equal(createdInquiry.status, 201);
    const inquiryId = createdInquiry.data._id;

    // Also test existing inquiry message rejects when terms are unset
    await User.updateOne({ _id: buyer._id }, { $unset: { termsAcceptedAt: 1 } });
    const blockedMsg = await call(base, `/inquiries/${inquiryId}/message`, buyer, { text: 'Need update' });
    assert.equal(blockedMsg.status, 403);
    assert.equal(blockedMsg.data.code, 'TERMS_NOT_ACCEPTED');
    await call(base, '/users/accept-terms', buyer, {});
    const okMsg = await call(base, `/inquiries/${inquiryId}/message`, buyer, { text: 'Now terms accepted' });
    assert.equal(okMsg.status, 200);

    // 3. In-app user blocking (Block / Unblock + mutual enforcement + status flags)
    assert.equal((await call(base, `/users/blocks/${buyer._id}`, buyer, {})).status, 400);
    const blockRes = await call(base, `/users/blocks/${advisor._id}`, buyer, {});
    assert.equal(blockRes.status, 200);
    assert.equal(blockRes.data.blocked, true);
    assert.ok(blockRes.data.blockedUserIds.includes(String(advisor._id)));

    const listBlocks = await call(base, '/users/blocks', buyer);
    assert.equal(listBlocks.status, 200);
    assert.equal(listBlocks.data.blockedUsers.length, 1);
    assert.equal(listBlocks.data.blockedUsers[0]._id, String(advisor._id));

    const buyerChat = await call(base, `/inquiries/${inquiryId}`, buyer);
    assert.equal(buyerChat.status, 200);
    assert.equal(buyerChat.data.blockedByMe, true);
    assert.equal(buyerChat.data.isBlocked, true);
    assert.equal(buyerChat.data.peerId, String(advisor._id));

    const advisorChat = await call(base, `/inquiries/${inquiryId}`, advisor);
    assert.equal(advisorChat.status, 200);
    assert.equal(advisorChat.data.blockedByPeer, true);
    assert.equal(advisorChat.data.isBlocked, true);

    const blockedByBuyerMsg = await call(base, `/inquiries/${inquiryId}/message`, buyer, { text: 'Blocked' });
    assert.equal(blockedByBuyerMsg.status, 403);
    assert.equal(blockedByBuyerMsg.data.code, 'USER_BLOCKED');

    const blockedToAdvisorMsg = await call(base, `/inquiries/${inquiryId}/message`, advisor, { text: 'Reply blocked' });
    assert.equal(blockedToAdvisorMsg.status, 403);
    assert.equal(blockedToAdvisorMsg.data.code, 'USER_BLOCKED');

    // Blocking property owner blocks starting new inquiries against that owner's listings
    assert.equal((await call(base, `/users/blocks/${otherBuyer._id}`, owner, {})).status, 200);
    const blockedNewInq = await call(base, '/inquiries', otherBuyer, { propertyId: secondPropRes.data._id, message: 'Cannot reach' });
    assert.equal(blockedNewInq.status, 403);
    assert.equal(blockedNewInq.data.code, 'USER_BLOCKED');
    await call(base, `/users/blocks/${otherBuyer._id}`, owner, undefined, 'DELETE');
    const allowedNewInq = await call(base, '/inquiries', otherBuyer, { propertyId: secondPropRes.data._id, message: 'Now unblocked' });
    assert.equal(allowedNewInq.status, 201);

    // Unblock advisor and resume chat
    const unblockRes = await call(base, `/users/blocks/${advisor._id}`, buyer, undefined, 'DELETE');
    assert.equal(unblockRes.status, 200);
    assert.equal(unblockRes.data.blocked, false);
    assert.equal((await call(base, `/inquiries/${inquiryId}/message`, buyer, { text: 'Back after unblock' })).status, 200);

    // 4. Listing, Conversation & User reports -> Admin Moderation Queue & Unpublish
    assert.equal((await call(base, '/support', buyer, {
      category: 'other', subject: 'General Help', body: 'Normal support ticket', requestId: randomUUID()
    })).status, 201);
    const propTicket = await call(base, '/support', buyer, {
      category: 'listing', referenceKind: 'property', referenceId: propId, subject: 'Report listing', body: 'Misleading boundary map', requestId: randomUUID()
    });
    assert.equal(propTicket.status, 201);
    const chatTicket = await call(base, '/support', buyer, {
      category: 'conversation', referenceKind: 'conversation', referenceId: inquiryId, subject: 'Report chat', body: 'Inappropriate message', requestId: randomUUID()
    });
    assert.equal(chatTicket.status, 201);
    const userTicket = await call(base, '/support', buyer, {
      category: 'account', referenceKind: 'user', referenceId: String(owner._id), subject: 'Report user', body: 'Duplicate spam listings', requestId: randomUUID()
    });
    assert.equal(userTicket.status, 201);

    const queue = await call(base, '/support?reportsOnly=1', admin);
    assert.equal(queue.status, 200);
    assert.ok(Array.isArray(queue.data));
    assert.equal(queue.data.length, 3);
    const propReport = await call(base, `/support/${propTicket.data._id}`, admin);
    const chatReport = await call(base, `/support/${chatTicket.data._id}`, admin);
    const userReport = await call(base, `/support/${userTicket.data._id}`, admin);
    assert.equal(propReport.data.referenceSummary?.kind, 'property');
    assert.equal(propReport.data.referenceSummary?.title, 'Gated Terms Test Plot');
    assert.equal(chatReport.data.referenceSummary?.kind, 'conversation');
    assert.equal(chatReport.data.referenceSummary?.propertyTitle, 'Gated Terms Test Plot');
    assert.equal(userReport.data.referenceSummary?.kind, 'user');
    assert.equal(userReport.data.referenceSummary?.name, 'Owner NoTerms');

    const moderated = await call(base, `/admin/properties/${propId}/moderate`, admin, { action: 'unpublish', reason: 'Removed after report review' }, 'PUT');
    assert.equal(moderated.status, 200);
    const updatedProp = await Property.findById(propId);
    assert.equal(updatedProp.status, 'correction_required');
    assert.equal(updatedProp.badges.fullyVerified, false);
    assert.equal((await call(base, `/properties/${propId}`, null)).status, 404);

    console.log('PASS: Required indexes valid, Terms gate (listing/inquiry/offer/chat), Block/Unblock mutual enforcement, Property/Conversation/User moderation queue & Admin unpublish');
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((r) => server.close(r));
    }
    await stopRegionCounts();
    await mongoose.disconnect().catch(() => {});
    await mongo.stop().catch(() => {});
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
