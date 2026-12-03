'use strict';

const { escape_filter, escape_dn } = require('../../api/helpers/ldap_escape.js');

describe('ldap_escape', function () {
  describe('escape_filter', function () {
    it('leaves plain names unchanged', function () {
      expect(escape_filter('jdoe')).toBe('jdoe');
      expect(escape_filter('ingenium-dev_1.x')).toBe('ingenium-dev_1.x');
    });

    it('escapes the characters that change the meaning of a filter', function () {
      expect(escape_filter('*')).toBe('\\2a');
      expect(escape_filter('a)(uid=*')).toBe('a\\29\\28uid=\\2a');
      expect(escape_filter('back\\slash')).toBe('back\\5cslash');
      expect(escape_filter('nul\u0000')).toBe('nul\\00');
    });

    it('turns other values into strings', function () {
      expect(escape_filter(42)).toBe('42');
    });
  });

  describe('escape_dn', function () {
    it('leaves plain names unchanged', function () {
      expect(escape_dn('jdoe')).toBe('jdoe');
      expect(escape_dn('jane doe')).toBe('jane doe');
    });

    it('escapes the characters that change the meaning of a DN', function () {
      expect(escape_dn('jdoe,ou=admins')).toBe('jdoe\\,ou\\=admins');
      expect(escape_dn('a+b"c<d>e;f\\g')).toBe('a\\+b\\"c\\<d\\>e\\;f\\\\g');
      expect(escape_dn('nul\u0000')).toBe('nul\\00');
    });

    it('escapes a leading # or space and a trailing space', function () {
      expect(escape_dn('#hash')).toBe('\\#hash');
      expect(escape_dn(' lead')).toBe('\\ lead');
      expect(escape_dn('trail ')).toBe('trail\\ ');
    });
  });
});
