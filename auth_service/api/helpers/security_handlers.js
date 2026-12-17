'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const _ = require('lodash');
const basicAuth = require('basic-auth');
const authentication = require('./authenticate.js');
const jwtHelper = require('./jwt_helper.js');
const node_funcs = require('../../node_funcs.js');
const env_config = require('../../env_config.js');

const log = node_funcs.log;

const WRONG_CREDENTIALS = "Unauthenticated: wrong username or password";

// The test user (USERNAME/PASSWORD) skips LDAP and RSA. It works whenever those are set, as before,
// unless ALLOW_TEST_USER=false.
function test_user_enabled() {
    return env_config.allow_test_user === true;
}

if (test_user_enabled() && env_config.test_user.trim() && env_config.test_pass.trim()) {
    log.warning(`TEST USER LOGIN IS ENABLED for '${env_config.test_user}'. It bypasses LDAP and RSA. Set ALLOW_TEST_USER=false to turn it off.`);
}

exports.test_user_enabled = test_user_enabled;

if (!env_config.MCP_SERVICE_SECRET) {
    log.warning("MCP_SERVICE_SECRET is not set. API key exchange (POST /api_keys/token) is disabled.");
}

function sha256(value) {
    return crypto.createHash('sha256').update(String(value)).digest();
}

// Only MCP servers know MCP_SERVICE_SECRET. Fails closed when it is not configured.
exports.mcpServiceAuth = function mcpServiceAuth(req, authOrSecDef, secret, callback) {
    const expected = env_config.MCP_SERVICE_SECRET;
    if (expected && secret && crypto.timingSafeEqual(sha256(secret), sha256(expected))) {
        callback();
    } else {
        const err = new Error("Unauthorized.");
        err.statusCode = 401;
        callback(err);
    }
}

exports.ingenium_auth = function ingenium_auth(req, authOrSecDef, scopesOrApiKey, callback) {
    var token = jwtHelper.get_jwt_from_header(req);
    if (token == null) {
        callback(new Error("Please include 'Bearer [token]' in authorization header."));
    } else {
        try {
            var decoded = jwt.verify(token, env_config.PUBLIC_PEM, { algorithms: ['RS256'] });
            const scope_names = decoded.scopes.map(scope => scope.scope);
            jwtHelper.is_token_blacklisted(decoded.jti).then(function (blacklisted) {
                if (blacklisted == true) {
                    callback(new Error("Unauthorized."));
                } else if (_.intersection(scope_names, scopesOrApiKey).length > 0) {
                    callback();
                } else {
                    callback(new Error("Unauthorized."));
                }
            }).catch(function () {
                callback(new Error("Unauthorized."));
            });
        } catch (err) {
            callback({message: err.message, code: 401 });
        }
    }
}

exports.basicAuth = function basicAuthentication(req, authOrSecDef, scopesOrApiKey, callback) {
    const user = basicAuth(req);
    const name = user && user.name ? user.name.trim().toLowerCase() : '';

    // no header, no user name or no secret (an empty secret would be an unauthenticated LDAP bind)
    if (!name || !user.pass) {
        callback(new Error(WRONG_CREDENTIALS));
        return;
    }

    const test_user = env_config.test_user.trim().toLowerCase();
    const test_pass = env_config.test_pass.trim();

    if (test_user_enabled() && test_user && test_pass && (test_user === name) && (test_pass === user.pass)) {
        req.params.user = name;
        log.warning(`Authenticated the test user: ${name} (ALLOW_TEST_USER)`);
        callback();
        return;
    }

    let authMethod = 'password';
    if (req.headers['X-AUTH-METHOD']) {
        authMethod = req.headers['X-AUTH-METHOD'].toLowerCase();
    } else if (req.headers['x-auth-method']) {
        authMethod = req.headers['x-auth-method'].toLowerCase();
    }

    if (authMethod !== env_config.AUTH_METHOD.toLowerCase()) {
        callback(new Error(`Unauthenticated: auth service is configured for ${env_config.AUTH_METHOD}. ${authMethod} is not supported.`));
        return;
    }

    if (authMethod === 'rsa') {
        authentication.rsa_authenticate(name, user.pass).then(function(result) {
            if (result == false) {
                callback(new Error("Unauthenticated: wrong username or RSA passcode"));
            } else {
                req.params.user = name;
                log.debug(`Sucessfully authenticated using RSA passcode: ${name}`);
                callback();
            }
        });
    } else {
        authentication.ldap_authenticate(name, user.pass).then(function(result) {
            if (result == false) {
                callback(new Error(WRONG_CREDENTIALS));
            } else {
                req.params.user = name;
                log.debug(`Sucessfully authenticated using LDAP: ${name}`);
                callback();
            }
        });
    }
}
