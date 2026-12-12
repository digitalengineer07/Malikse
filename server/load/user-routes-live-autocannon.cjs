const autocannon = require('autocannon');

const base = process.env.BASE_URL || 'http://localhost:5000';
const identifier = process.env.BENCH_IDENTIFIER;
const password = process.env.BENCH_PASSWORD;
if (!identifier || !password) throw new Error('Set BENCH_IDENTIFIER and BENCH_PASSWORD');

(async () => {
  const login = await fetch(base + '/auth/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }) });
  const account = await login.json();
  if (!login.ok || !account.accessToken) throw new Error('Login failed: ' + login.status);
  console.log('Authenticated role:', account.user.role);
  const cases = [
    ['GET', '/users/profile'],
    ['GET', '/users/my-properties'],
    ['GET', '/users/wishlist'],
    ['GET', '/users/blocks'],
    ['GET', '/users/wishlist/invalid', null, 'validation'],
    ['PUT', '/users/profile', {}, 'validation'],
    ['POST', '/users/blocks/invalid', null, 'validation'],
    ['DELETE', '/users/blocks/invalid', null, 'validation'],
    ['POST', '/users/wishlist/invalid', null, 'validation'],
  ];
  for (const [method, path, body, kind = 'handler'] of cases) {
    const result = await autocannon({ url: base + path, method, connections: 5, duration: 3,
      headers: { Authorization: 'Bearer ' + account.accessToken,
        ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
    console.log(JSON.stringify({ method, path, kind, requests: result.requests.total,
      rps: result.requests.average, p50ms: result.latency.p50, p99ms: result.latency.p99,
      statuses: result.statusCodeStats, errors: result.errors, timeouts: result.timeouts }));
  }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
