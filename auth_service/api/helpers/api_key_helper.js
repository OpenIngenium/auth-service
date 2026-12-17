'use strict';

const crypto = require('crypto');

const KEY_PREFIX = 'ing_mcp_';
const DISPLAY_PREFIX_LENGTH = 12;
// username of the JWTs issued for API keys; such tokens cannot be refreshed, the key must be exchanged again
const USERNAME_PREFIX = 'apikey:';

// every API key carries this fixed scope; it is not tied to a user or role
const API_KEY_SCOPES = [{ scope: 'basic', venue_group_id: '' }];

function hash(key) {
    return crypto.createHash('sha256').update(String(key)).digest('hex');
}

function generate() {
    const key = KEY_PREFIX + crypto.randomBytes(32).toString('base64url');
    return { key: key, prefix: key.slice(0, DISPLAY_PREFIX_LENGTH), hash: hash(key) };
}

exports.hash = hash;
exports.generate = generate;
exports.API_KEY_SCOPES = API_KEY_SCOPES;
exports.USERNAME_PREFIX = USERNAME_PREFIX;
