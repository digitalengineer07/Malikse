const assert = require('node:assert/strict');
const config = require('../eas.json');
const expected = 'https://server.malikse.com';
assert.equal(config.build.production.env.EXPO_PUBLIC_API_BASE_URL, expected);
assert.equal(config.build.preview.env.EXPO_PUBLIC_API_BASE_URL, expected);
if (['production', 'preview', 'preview-arm32', 'preview-emulator'].includes(process.env.EAS_BUILD_PROFILE) && process.env.EXPO_PUBLIC_API_BASE_URL) assert.equal(process.env.EXPO_PUBLIC_API_BASE_URL.replace(/\/$/, ''), expected, 'Production API origin must match the approved server');
console.log('Production API origin verified');
