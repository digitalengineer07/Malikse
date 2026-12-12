const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'development';
delete process.env.KYC_DEMO_MODE;
process.env.JWT_ACCESS_SECRET = randomUUID();
process.env.JWT_REFRESH_SECRET = randomUUID();
process.env.REQUEST_LOGS = 'false';

const mongoose = require('mongoose');
const sharp = require('sharp');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
// Capture transient push requests at the queue boundary without contacting Redis.
const sent = [];
require('../dist/services/transientNotifications').sendNotifications = async items => { sent.push(...items); };
const { createApp } = require('../dist/app');
const { User } = require('../dist/models/User.model');
const { Notification } = require('../dist/models/Notification.model');
const { parseAndValidateKycDetails } = require('../dist/services/kycWorkflow');
const { generateTokens, identityApproved, publicUser } = require('../dist/services/security');
const { stopRegionCounts } = require('../dist/services/regionCountStore');

async function requestJson(base, path, actor, body, expectedStatus = 200, method = body ? 'POST' : 'GET') {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(actor ? { Authorization: 'Bearer ' + generateTokens(actor).accessToken } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  assert.equal(res.status, expectedStatus, `${method} ${path} expected ${expectedStatus}, got ${res.status}: ${text}`);
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text;
  }
}

function buildKycForm(fields, fileBytes, mime, filename) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  if (fileBytes) {
    form.append('files', new Blob([fileBytes], { type: mime }), filename);
  }
  return form;
}

(async () => {
  // Unit checks on kycWorkflow and non-demo identity security defaults
  const aadhaarDetails = parseAndValidateKycDetails({
    requireDetails: 'true',
    fullName: 'Ravi Kumar',
    documentType: 'aadhaar',
    documentNumber: '2345 6789 0123',
    dateOfBirth: '1994-05-18',
    fatherOrSpouseName: 'Suresh Kumar',
    district: 'Patna',
    pincode: '800001',
    address: 'House 12, Boring Road, Patna',
    declarationAccepted: 'true',
  });
  assert.equal(aadhaarDetails.documentNumberMasked, 'XXXX XXXX 0123');
  assert.equal(aadhaarDetails.documentLast4, '0123');
  assert.equal(aadhaarDetails.dateOfBirth, '18-05-1994');

  const panDetails = parseAndValidateKycDetails({
    requireDetails: 'true',
    fullName: 'Ravi Kumar',
    documentType: 'pan',
    documentNumber: 'abcde1234f',
    dateOfBirth: '18-05-1994',
    district: 'Patna',
    pincode: '800001',
    address: 'House 12, Boring Road, Patna',
    declarationAccepted: true,
  });
  assert.equal(panDetails.documentNumberMasked, 'AB****234F');
  assert.equal(panDetails.documentLast4, '234F');
  assert.equal(panDetails.dateOfBirth, '18-05-1994');

  assert.throws(() => parseAndValidateKycDetails({
    requireDetails: 'true',
    fullName: 'Minor Applicant',
    documentType: 'aadhaar',
    documentNumber: '234567890123',
    dateOfBirth: '2015-01-01',
    district: 'Patna',
    pincode: '800001',
    address: 'House 12, Boring Road',
    declarationAccepted: 'true',
  }), /18 years/);

  assert.throws(() => parseAndValidateKycDetails({
    requireDetails: 'true',
    fullName: 'Bad Id Applicant',
    documentType: 'aadhaar',
    documentNumber: '111122223333',
    dateOfBirth: '1990-01-01',
    district: 'Patna',
    pincode: '800001',
    address: 'House 12, Boring Road',
    declarationAccepted: 'true',
  }), /Aadhaar/);

  // Ensure demo flag does NOT auto-verify in development mode when KYC_DEMO_MODE is unset
  assert.equal(identityApproved({ isVerifiedIdentity: false, demoKycComplete: true }), false);
  const samplePublic = publicUser({
    _id: new mongoose.Types.ObjectId(),
    name: 'No Auto Verify',
    role: 'user',
    isVerifiedIdentity: false,
    demoKycComplete: true,
    kycStatus: 'not_submitted',
  });
  assert.equal(samplePublic.isVerifiedIdentity, false);
  assert.equal(samplePublic.demoKycComplete, false);
  assert.equal(samplePublic.identityVerificationMode, 'staff');

  const binary =
    process.platform === 'win32' && process.arch === 'arm64'
      ? { platform: 'win32', arch: 'x64', version: '7.0.14' }
      : undefined;
  const mongoServer = await MongoMemoryServer.create(binary ? { binary } : undefined);
  let server;
  try {
    const dbName = 'malikse_verifier_kyc_' + randomUUID().replaceAll('-', '');
    await mongoose.connect(mongoServer.getUri(), { dbName });
    await Promise.all([User.init(), Notification.init()]);

    const [applicant, otherUser, advisor, verifier1, verifier2, disabledVerifier, admin] = await User.create([
      { name: 'Ravi Applicant', role: 'user', mobile: '9100000001', email: 'ravi@example.test', passwordHash: 'fixture-hash', termsAcceptedAt: new Date() },
      { name: 'Other Member', role: 'user', mobile: '9100000002', email: 'other@example.test', passwordHash: 'fixture-hash', termsAcceptedAt: new Date() },
      { name: 'Advisor One', role: 'advisor', mobile: '9100000003', passwordHash: 'fixture-hash' },
      { name: 'Asha Verifier', role: 'verifier', mobile: '9100000004', passwordHash: 'fixture-hash' },
      { name: 'Vikram Verifier', role: 'verifier', mobile: '9100000005', passwordHash: 'fixture-hash' },
      { name: 'Disabled Verifier', role: 'verifier', mobile: '9100000006', passwordHash: 'fixture-hash', isActive: false },
      { name: 'Platform Admin', role: 'admin', mobile: '9100000007', passwordHash: 'fixture-hash' },
    ]);

    server = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server.once('listening', r));
    const base = 'http://127.0.0.1:' + server.address().port;

    // 1. Unverified user check, demo endpoint rejection & gate enforcement
    const meBefore = await requestJson(base, '/auth/me', applicant);
    assert.equal(meBefore.isVerifiedIdentity, false);
    assert.equal(meBefore.identityVerificationMode, 'staff');
    await requestJson(base, '/auth/kyc/demo', applicant, {}, 403);

    const listingBody = {
      title: 'Gated Plot in Patna',
      type: 'land',
      location: { state: 'Bihar', district: 'Patna', lat: 25.6, lng: 85.1 },
      price: 2500000,
      totalArea: 1200,
      sellableArea: 1200,
      media: { photos: [], videos: [] },
    };
    await requestJson(base, '/properties', applicant, listingBody, 403);

    // 2. Submit valid KYC -> MUST become pending, NOT verified
    const validForm = buildKycForm(
      {
        requireDetails: 'true',
        fullName: 'Ravi Kumar',
        documentType: 'aadhaar',
        documentNumber: '2345 6789 0123',
        dateOfBirth: '1994-05-18',
        fatherOrSpouseName: 'Suresh Kumar',
        district: 'Patna',
        pincode: '800001',
        address: 'House 12, Boring Road, Patna',
        declarationAccepted: 'true',
      },
      '%PDF-1.4 aadhaar fixture document',
      'application/pdf',
      'aadhaar.pdf'
    );
    const submitRes = await fetch(base + '/users/kyc', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + generateTokens(applicant).accessToken },
      body: validForm,
    });
    assert.equal(submitRes.status, 202);
    const submitJson = await submitRes.json();
    assert.equal(submitJson.status, 'pending');

    const dbUserAfterSubmit = await User.findById(applicant._id).lean();
    assert.equal(dbUserAfterSubmit.isVerifiedIdentity, false);
    assert.equal(dbUserAfterSubmit.demoKycComplete, false);
    assert.equal(dbUserAfterSubmit.kycStatus, 'pending');
    assert.equal(dbUserAfterSubmit.kycDetails.documentNumberMasked, 'XXXX XXXX 0123');
    assert.ok(!JSON.stringify(dbUserAfterSubmit).includes('234567890123'), 'Raw Aadhaar must never be stored');
    assert.equal(dbUserAfterSubmit.kycDocuments.length, 1);
    const fileId = dbUserAfterSubmit.kycDocuments[0];

    // Duplicate upload while pending is blocked
    const dupRes = await fetch(base + '/users/kyc', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + generateTokens(applicant).accessToken },
      body: validForm,
    });
    assert.equal(dupRes.status, 409);

    const v1Notifs = sent.filter(n=>String(n.recipient)===String(verifier1._id));
    const disabledNotifs = sent.filter(n=>String(n.recipient)===String(disabledVerifier._id));
    assert.ok(v1Notifs.some((n) => n.title === 'New KYC Verification Request'));
    assert.equal(disabledNotifs.length, 0);

    // 4. Role access enforcement on Verifier KYC endpoints
    await requestJson(base, '/verification/kyc/summary', applicant, undefined, 403);
    await requestJson(base, '/verification/kyc', otherUser, undefined, 403);
    await requestJson(base, '/verification/kyc', advisor, undefined, 403);
    await requestJson(base, `/verification/kyc/${applicant._id}/claim`, advisor, {}, 403);

    // 5. Queue inspection & claim lock checks
    const summary1 = await requestJson(base, '/verification/kyc/summary', verifier1);
    assert.equal(summary1.unassignedPending, 1);
    assert.equal(summary1.assignedToMe, 0);

    const queuePending = await requestJson(base, '/verification/kyc?status=pending', verifier1);
    assert.equal(queuePending.length, 1);
    assert.equal(queuePending[0].canInspectFullRecord, false);
    assert.equal(queuePending[0].kycDocuments, undefined);
    assert.equal(queuePending[0].mobile, undefined);
    assert.equal(queuePending[0].kycDetails, undefined);
    assert.equal(queuePending[0].name, '');
    const lockedAdmin=await requestJson(base, '/verification/kyc?order=newest&limit=20', admin);
    assert.equal(lockedAdmin[0].kycDetails,undefined);
    await requestJson(base, '/users/kyc/'+fileId+'/download', admin, {}, 404);

    // Prevent unverified-claim PII enumeration via phone/email search on pending queue
    const phoneProbe = await requestJson(base, '/verification/kyc?status=pending&search=9100000001', verifier1);
    assert.equal(phoneProbe.length, 0);

    // Verifier cannot download documents or submit decisions before claiming
    await requestJson(base, `/users/kyc/${fileId}/download`, verifier1, {}, 404);
    await requestJson(base, `/users/kyc/${fileId}`, verifier1, undefined, 404);
    await requestJson(base, `/verification/kyc/${applicant._id}/decision`, verifier1, {
      decision: 'approve',
      notes: 'Tried approving before claiming.',
      signature: 'Asha Verifier',
      checklist: { detailsMatch: true, documentLegible: true, photoVisible: true, addressConsistent: true },
    }, 403);

    // Claim by verifier1 unlocks full record and blocks verifier2
    const claimed = await requestJson(base, `/verification/kyc/${applicant._id}/claim`, verifier1, {});
    assert.equal(claimed.canInspectFullRecord, true);
    assert.equal(claimed.kycDetails.address, 'House 12, Boring Road, Patna');
    assert.equal(claimed.mobile, '9100000001');
    assert.deepEqual(claimed.kycDocuments, [fileId]);

    const userStatusClaimed = await requestJson(base, '/users/kyc', applicant);
    assert.equal(userStatusClaimed.isClaimedByVerifier, true);
    assert.equal(userStatusClaimed.isVerifiedIdentity, false);

    await requestJson(base, `/verification/kyc/${applicant._id}/claim`, verifier2, {}, 409);
    await requestJson(base, `/users/kyc/${fileId}/download`, verifier2, {}, 404);

    // Verifier1 fetches via authenticated Bearer header (used by web/mobile secure viewer) & verifies security headers
    const authFetch = await fetch(base + `/users/kyc/${fileId}`, {
      headers: { Authorization: 'Bearer ' + generateTokens(verifier1).accessToken },
    });
    assert.equal(authFetch.status, 200);
    assert.match(authFetch.headers.get('cache-control') || '', /no-store/);
    assert.equal(authFetch.headers.get('pragma'), 'no-cache');
    assert.equal(authFetch.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(authFetch.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(authFetch.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.match(authFetch.headers.get('content-security-policy') || '', /sandbox/);
    assert.match(await authFetch.text(), /^%PDF-1\.4/);

    // Verifier1 fetches single-use download ticket, reads attachment once, second use denied
    const ticket = await requestJson(base, `/users/kyc/${fileId}/download`, verifier1, {});
    const dlPath = new URL(ticket.url).pathname + new URL(ticket.url).search;
    const docFetch1 = await fetch(base + dlPath);
    assert.equal(docFetch1.status, 200);
    assert.match(docFetch1.headers.get('content-disposition') || '', /^attachment;/);
    assert.match(await docFetch1.text(), /^%PDF-1\.4/);
    const docFetch2 = await fetch(base + dlPath);
    assert.equal(docFetch2.status, 403);

    // Issue another ticket before release and verify release invalidates unused tickets & revokes file access
    const ticketBeforeRelease = await requestJson(base, `/users/kyc/${fileId}/download`, verifier1, {});
    await requestJson(base, `/verification/kyc/${applicant._id}/release`, verifier1, {});
    const staleTicketFetch = await fetch(
      base + new URL(ticketBeforeRelease.url).pathname + new URL(ticketBeforeRelease.url).search
    );
    assert.equal(staleTicketFetch.status, 403);
    await requestJson(base, `/users/kyc/${fileId}`, verifier1, undefined, 404);
    await requestJson(base, `/verification/kyc/${applicant._id}/claim`, verifier2, {});

    // Incomplete checklist fails on approve
    await requestJson(base, `/verification/kyc/${applicant._id}/decision`, verifier2, {
      decision: 'approve',
      notes: 'Looks mostly fine except address mismatch.',
      signature: 'Vikram Verifier',
      checklist: { detailsMatch: true, documentLegible: true, photoVisible: true, addressConsistent: false },
    }, 400);

    // Correction decision sends record back to user, clears claim & revokes verifier2 file access
    const corrected = await requestJson(base, `/verification/kyc/${applicant._id}/decision`, verifier2, {
      decision: 'correction',
      notes: 'Uploaded scan corners are cropped. Please upload full PAN card with clear address.',
      signature: 'Vikram Verifier',
      checklist: { detailsMatch: true, documentLegible: false, photoVisible: true, addressConsistent: true },
    });
    assert.equal(corrected.kycStatus, 'correction_required');
    assert.equal(corrected.isVerifiedIdentity, false);
    assert.equal(corrected.kycAssignedVerifierId, null);
    assert.equal(corrected.canInspectFullRecord, false);
    assert.equal(corrected.kycDocuments, undefined);
    await requestJson(base, `/users/kyc/${fileId}`, verifier2, undefined, 404);

    // 6. Applicant corrects & resubmits -> corrupted JPEG rejected (400), clean JPEG via sharp accepted -> verifier1 approves -> post-approval PII/file locked
    const fakeJpegForm = buildKycForm(
      {
        requireDetails: 'true',
        fullName: 'Ravi Kumar',
        documentType: 'pan',
        documentNumber: 'ABCDE1234F',
        dateOfBirth: '1994-05-18',
        district: 'Patna',
        pincode: '800001',
        address: 'House 12, Boring Road, Patna',
        declarationAccepted: 'true',
      },
      Buffer.from([255, 216, 255, 224, 0, 16, 74, 70, 73, 70]),
      'image/jpeg',
      'corrupt.jpg'
    );
    const fakeRes = await fetch(base + '/users/kyc', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + generateTokens(applicant).accessToken },
      body: fakeJpegForm,
    });
    assert.equal(fakeRes.status, 400);

    const validJpegBytes = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 20, g: 38, b: 62 } },
    })
      .jpeg()
      .toBuffer();

    const resubmitForm = buildKycForm(
      {
        requireDetails: 'true',
        fullName: 'Ravi Kumar',
        documentType: 'pan',
        documentNumber: 'ABCDE1234F',
        dateOfBirth: '1994-05-18',
        fatherOrSpouseName: 'Suresh Kumar',
        district: 'Patna',
        pincode: '800001',
        address: 'House 12, Boring Road, Patna',
        declarationAccepted: 'true',
      },
      validJpegBytes,
      'image/jpeg',
      'pan.jpg'
    );
    const resubmit = await fetch(base + '/users/kyc', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + generateTokens(applicant).accessToken },
      body: resubmitForm,
    });
    assert.equal(resubmit.status, 202);

    // Old reviewer (verifier2) has NO access to applicant's resubmission while unassigned or claimed by verifier1
    await requestJson(base, `/users/kyc/${fileId}`, verifier2, undefined, 404);

    const searchByLast4 = await requestJson(base, '/verification/kyc?status=pending&search=234F', verifier1);
    assert.equal(searchByLast4.length, 1);

    const claimed2 = await requestJson(base, `/verification/kyc/${applicant._id}/claim`, verifier1, {});
    const fileId2 = claimed2.kycDocuments[0];
    const approvedRecord = await requestJson(base, `/verification/kyc/${applicant._id}/decision`, verifier1, {
      decision: 'approve',
      notes: 'PAN number, photograph, date of birth, and Patna address verified cleanly.',
      signature: 'Asha Verifier',
      checklist: { detailsMatch: true, documentLegible: true, photoVisible: true, addressConsistent: true },
    });
    assert.equal(approvedRecord.kycStatus, 'approved');
    assert.equal(approvedRecord.isVerifiedIdentity, true);
    assert.equal(approvedRecord.canInspectFullRecord, false);
    assert.equal(approvedRecord.kycDocuments, undefined);
    assert.equal(approvedRecord.mobile, undefined);
    assert.ok(Array.isArray(approvedRecord.kycHistory) && approvedRecord.kycHistory.length >= 4);

    // Post-approval: verifier1 loses raw ID file access & verifier2 cannot inspect verifier1's completed case
    await requestJson(base, `/users/kyc/${fileId2}`, verifier1, undefined, 404);
    await requestJson(base, `/verification/kyc/${applicant._id}`, verifier2, undefined, 403);
    assert.equal((await requestJson(base, '/verification/kyc?status=approved', verifier2)).length, 0);

    // Applicant /users/kyc hides internal staff reviewerId & signature
    const myKycAfter = await requestJson(base, '/users/kyc', applicant);
    assert.equal(myKycAfter.identityReview.reviewerId, undefined);
    assert.equal(myKycAfter.identityReview.signature, undefined);

    // Cannot decide twice on already-approved record
    await requestJson(base, `/verification/kyc/${applicant._id}/decision`, verifier1, {
      decision: 'reject',
      notes: 'Attempt duplicate decision after approval.',
      signature: 'Asha Verifier',
      checklist: { detailsMatch: false, documentLegible: false, photoVisible: false, addressConsistent: false },
    }, 409);

    // Approved user now passes auth/me and listing creation gate
    const meAfter = await requestJson(base, '/auth/me', applicant);
    assert.equal(meAfter.isVerifiedIdentity, true);
    assert.equal(meAfter.kycStatus, 'approved');
    const createdProperty = await requestJson(base, '/properties', applicant, listingBody, 201);
    assert.ok(createdProperty._id);

    // 7. Second app instance (fresh per-IP rate-limiter bucket): test validation rejection & decline path
    const server2 = createApp().listen(0, '127.0.0.1');
    await new Promise((r) => server2.once('listening', r));
    const base2 = 'http://127.0.0.1:' + server2.address().port;
    try {
      const badForm = buildKycForm(
        {
          requireDetails: 'true',
          fullName: 'Other Member',
          documentType: 'aadhaar',
          documentNumber: '2345 6789 0123',
          dateOfBirth: '1994-05-18',
          district: 'Patna',
          pincode: '800001',
          address: 'House 12, Boring Road, Patna',
          declarationAccepted: 'false',
        },
        '%PDF-1.4 fixture',
        'application/pdf',
        'aadhaar.pdf'
      );
      const badUpload = await fetch(base2 + '/users/kyc', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + generateTokens(otherUser).accessToken },
        body: badForm,
      });
      assert.equal(badUpload.status, 400);

      const otherForm = buildKycForm(
        {
          requireDetails: 'true',
          fullName: 'Other Member',
          documentType: 'aadhaar',
          documentNumber: '3456 7890 1234',
          dateOfBirth: '1992-03-14',
          district: 'Gaya',
          pincode: '823001',
          address: 'Station Road, Gaya',
          declarationAccepted: 'true',
        },
        '%PDF-1.4 other fixture',
        'application/pdf',
        'other.pdf'
      );
      const otherSubmit = await fetch(base2 + '/users/kyc', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + generateTokens(otherUser).accessToken },
        body: otherForm,
      });
      assert.equal(otherSubmit.status, 202);

      await requestJson(base2, `/verification/kyc/${otherUser._id}/claim`, verifier2, {});
      const declined = await requestJson(base2, `/verification/kyc/${otherUser._id}/decision`, verifier2, {
        decision: 'reject',
        notes: 'Submitted document details do not match legal name and photograph.',
        signature: 'Vikram Verifier',
        checklist: { detailsMatch: false, documentLegible: true, photoVisible: false, addressConsistent: true },
      });
      assert.equal(declined.kycStatus, 'rejected');
      assert.equal(declined.isVerifiedIdentity, false);
      assert.equal(declined.kycAssignedVerifierId, null);

      const summaryV1 = await requestJson(base2, '/verification/kyc/summary', verifier1);
      assert.equal(summaryV1.approved, 1);
      assert.equal(summaryV1.rejected, 0);
      assert.equal(summaryV1.unassignedPending, 0);

      const summaryV2 = await requestJson(base2, '/verification/kyc/summary', verifier2);
      assert.equal(summaryV2.approved, 0);
      assert.equal(summaryV2.rejected, 1);

      const summaryAdmin = await requestJson(base2, '/verification/kyc/summary', admin);
      assert.equal(summaryAdmin.approved, 1);
      assert.equal(summaryAdmin.rejected, 1);
      assert.equal(summaryAdmin.total, 2);
      // Exercise an entire cursor boundary with equal submission timestamps.
      await User.insertMany(Array.from({length:23},(_,i)=>({
        name:'Desk fixture '+i, role:'user', mobile:String(9200000000+i), passwordHash:'fixture-hash',
        kycStatus:'pending', kycSubmittedAt:new Date(1750000000000+Math.floor(i/4)*1000),
        kycDetails:{documentType:i===22?'pan':'passport',district:'Example district'}
      })));
      for (const order of ['oldest','newest']) {
        const url=base2+'/verification/kyc?limit=20&status=pending&documentType=passport&order='+order;
        const headers={Authorization:'Bearer '+generateTokens(verifier1).accessToken,
          'X-KYC-Search':encodeURIComponent('Example district')};
        const first=await fetch(url,{headers});
        assert.equal(first.status,200);
        const cursor=first.headers.get('x-next-cursor');
        assert.ok(cursor);
        const rows=await first.json();
        assert.equal(rows.length,20);
        const second=await fetch(url+'&cursor='+cursor,{headers});
        assert.equal(second.status,200);
        const all=rows.concat(await second.json());
        assert.equal(all.length,22);
        assert.equal(new Set(all.map(item=>item._id)).size,22);
        assert.ok(all.every(item=>!item.kycDetails && !item.name && !item.mobile && !item.kycDocuments));
        const dates=all.map(item=>Date.parse(item.kycSubmittedAt));
        assert.deepEqual(dates,[...dates].sort((a,b)=>order==='oldest'?a-b:b-a));
      }
    } finally {
      await new Promise((r) => server2.close(r));
    }

    console.log('PASS: Verifier KYC workflow (validation, masking, EXIF sanitization, CSP/no-store headers, ticket invalidation, least-privilege scoping, non-demo enforcement, correction & approval unlock)');
  } finally {
    if (server) await new Promise((r) => server.close(r));
    await stopRegionCounts();
    await mongoose.disconnect().catch(() => {});
    await mongoServer.stop();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
