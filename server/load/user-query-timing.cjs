require('../dist/config/loadEnv');
const mongoose = require('mongoose');
const { performance } = require('node:perf_hooks');
const { User } = require('../dist/models/User.model');
const { Property } = require('../dist/models/Property.model');
const { listFields } = require('../dist/services/pagination');
const { replicaReadPreference } = require('../dist/services/readReplica');
const { publishedFilter, enabledOwnerStages } = require('../dist/services/marketplace');
const { publicFields } = require('../dist/services/propertyWorkflow');

const email = process.env.BENCH_IDENTIFIER;
if (!email) throw new Error('Set BENCH_IDENTIFIER');
const summary = xs => ({ min: +Math.min(...xs).toFixed(1),
  median: +xs.slice().sort((a,b) => a-b)[Math.floor(xs.length/2)].toFixed(1),
  p95: +xs.slice().sort((a,b) => a-b)[Math.ceil(xs.length*.95)-1].toFixed(1),
  max: +Math.max(...xs).toFixed(1) });
async function time(label, fn, n = 20) {
  const samples = [];
  let count;
  for (let i = 0; i < n; i++) {
    const start = performance.now();
    const value = await fn();
    samples.push(performance.now() - start);
    count = Array.isArray(value) ? value.length : value ? 1 : 0;
  }
  console.log(JSON.stringify({ query: label, count, ms: summary(samples) }));
}
(async () => {
  await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/malikse',
    { autoIndex: false, serverSelectionTimeoutMS: 8000 });
  try {
    const user = await User.findOne({ email }).select('_id wishlist').lean();
    if (!user) throw new Error('Account not found in configured MongoDB');
    const accountFields = 'sessionVersion role passwordHash googleId isSuspended isActive name mobile email advisorCode assignedDistricts isVerifiedIdentity kycStatus demoKycComplete createdAt blockedUsers termsAcceptedAt';
    await time('auth account lookup', () => User.findById(user._id).select(accountFields).lean().exec());
    await time('auth account + wishlist lookup', () => User.findById(user._id).select(accountFields + ' wishlist').lean().exec());
    await time('my-properties find', () => Property.find({ ownerId: user._id }).select(listFields)
      .sort({ createdAt: -1, _id: -1 }).limit(51).read(replicaReadPreference()).maxTimeMS(5000).lean().exec());
    const ids = (user.wishlist || []).slice().reverse().slice(0, 50);
    if (ids.length) await time('wishlist aggregate', () => Property.aggregate([
      { $match: { ...publishedFilter, _id: { $in: ids } } }, ...enabledOwnerStages(),
      { $project: Object.fromEntries(publicFields.split(' ').map(field => [field, 1])) },
    ]).read(replicaReadPreference()).option({ maxTimeMS: 5000 }).exec());
    else console.log(JSON.stringify({ query: 'wishlist aggregate', count: 0, skipped: 'wishlist empty; route does not query properties' }));
    const explanation = await Property.find({ ownerId: user._id }).sort({ createdAt: -1, _id: -1 }).limit(51).explain('executionStats');
    const stage = explanation.queryPlanner?.winningPlan;
    console.log(JSON.stringify({ query: 'my-properties explain', nReturned: explanation.executionStats?.nReturned,
      totalDocsExamined: explanation.executionStats?.totalDocsExamined,
      totalKeysExamined: explanation.executionStats?.totalKeysExamined, winningPlan: stage }));
  } finally { await mongoose.disconnect(); }
})().catch(err => { console.error(err.message); process.exitCode = 1; });
