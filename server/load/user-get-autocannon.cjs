const autocannon = require('autocannon');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');

const base = (process.env.MALIKSE_BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
const connections = Number(process.env.CONNECTIONS || 10);
const duration = Number(process.env.DURATION || 10);

async function get(path, token) {
  try {
    const response = await fetch(base + path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

function first(value) {
  return Array.isArray(value) ? value[0] : Array.isArray(value?.items) ? value.items[0] : Array.isArray(value?.data) ? value.data[0] : null;
}

function idOf(value) { return value?._id || value?.id; }

async function main() {
  const rl = readline.createInterface({ input: stdin, output: stdout });
  const identifier = await rl.question('User email or 10-digit mobile: ');
  const password = await rl.question('Password (input visible): ');
  rl.close();

  const response = await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier, password }),
  });
  const login = await response.json();
  if (!response.ok) throw new Error(`Login failed (${response.status}): ${login.message || 'unknown error'}`);
  if (login.user?.role !== 'user') throw new Error('These credentials are not for a user account.');
  const token = login.accessToken;

  const [mine, search, deals, inquiries, support, kyc] = await Promise.all([
    get('/properties/mine', token), get('/properties/search', token), get('/deals', token),
    get('/inquiries', token), get('/support', token), get('/users/kyc', token),
  ]);
  const property = first(mine);
  const publicProperty = first(search);
  const deal = first(deals);
  const inquiry = first(inquiries);
  const ticket = first(support);

  const paths = [
    '/health', '/ready', '/auth/google/config', '/properties/regions/suggest?q=Delhi',
    '/properties/regions', '/properties/search', '/recommendations', '/auth/me',
    '/users/profile', '/users/my-properties', '/users/wishlist', '/users/blocks',
    '/users/kyc', '/properties/mine', '/deals', '/inquiries', '/inquiries/sent',
    '/inquiries/received', '/push/notifications', '/push/notifications/unread', '/support',
  ];
  const propertyId = idOf(property);
  const publicId = idOf(publicProperty);
  if (propertyId) {
    paths.push(`/properties/${propertyId}/workspace`, `/users/wishlist/${propertyId}`, `/documents?propertyId=${propertyId}`);
    const document = first(await get(`/documents?propertyId=${propertyId}`, token));
    if (idOf(document)) paths.push(`/documents/${idOf(document)}/file`);
  }
  if (publicId) {
    paths.push(`/properties/${publicId}`);
    if (!propertyId) paths.push(`/users/wishlist/${publicId}`);
    const photo = publicProperty.media?.photos?.[0];
    const filename = typeof photo === 'string' && photo.match(/\/property-photos\/([^?]+)/)?.[1];
    if (filename) paths.push(`/property-photos/${filename}`);
  }
  if (idOf(deal)) paths.push(`/deals/${idOf(deal)}`);
  if (idOf(inquiry)) paths.push(`/inquiries/${idOf(inquiry)}`, `/inquiries/${idOf(inquiry)}/messages`);
  if (idOf(ticket)) paths.push(`/support/${idOf(ticket)}`);
  const kycFile = kyc?.kycDocuments?.[0];
  if (kycFile) paths.push(`/users/kyc/${idOf(kycFile) || kycFile}`);
  if (login.user.advisorCode) paths.push(`/properties/advisor-lookup/${encodeURIComponent(login.user.advisorCode)}`);

  for (const path of paths) {
    stdout.write(`\nGET ${path}\n`);
    const result = await autocannon({ url: base + path, connections, duration,
      headers: { Authorization: `Bearer ${token}` }, });
    stdout.write(autocannon.printResult(result, { renderStatusCodes: true }) + '\n');
  }
  stdout.write(`\nTested ${paths.length} GET routes. Routes requiring unavailable records were skipped.\n`);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
