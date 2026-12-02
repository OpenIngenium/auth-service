'use strict';

/**
 * Escaping for values that are placed into LDAP search filters (RFC 4515) and
 * distinguished names (RFC 4514). Plain names (letters, digits, '-', '_', '.')
 * come out unchanged.
 */

function hex(char) {
    return '\\' + ('0' + char.charCodeAt(0).toString(16)).slice(-2);
}

exports.escape_filter = function (value) {
    return String(value).replace(/[\\*()\u0000]/g, hex);
}

exports.escape_dn = function (value) {
    return String(value)
        .replace(/[\\,+"<>;=]/g, function (char) { return '\\' + char; })
        .replace(/\u0000/g, hex)
        .replace(/^[ #]/, function (char) { return '\\' + char; })
        .replace(/ $/, '\\ ');
}
