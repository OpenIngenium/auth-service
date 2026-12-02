'use strict';

const env_config = require('../../env_config.js');
const node_funcs = require('../../node_funcs.js');

const log = node_funcs.log;

/**
 * ldapjs never settles a request when the LDAP server cannot be reached (refused
 * or black-holed connection), so a login or a token refresh would wait forever.
 * Rejects after ldap_timeout_ms and closes the client.
 */
exports.bounded = function (promise, client) {
    return new Promise(function (resolve, reject) {
        const timer = setTimeout(function () {
            log.warning(`LDAP did not answer within ${env_config.ldap_timeout_ms} ms.`);
            client.destroy();
            reject();
        }, env_config.ldap_timeout_ms);

        promise.then(function (value) {
            clearTimeout(timer);
            resolve(value);
        }, function (err) {
            clearTimeout(timer);
            reject(err);
        });
    });
}
