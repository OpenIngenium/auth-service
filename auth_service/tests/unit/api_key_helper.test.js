'use strict';

/**
 * Unit tests for api/helpers/api_key_helper.js (real crypto, no collaborators).
 */

const helper = require('../../api/helpers/api_key_helper.js');

describe('api_key_helper', function () {
  describe('generate', function () {
    it('creates an ing_mcp_ key whose prefix is its first 12 characters', function () {
      const generated = helper.generate();

      expect(generated.key).toMatch(/^ing_mcp_[A-Za-z0-9_-]{43}$/);
      expect(generated.prefix).toBe(generated.key.slice(0, 12));
    });

    it('returns the SHA-256 hex digest of the key', function () {
      const generated = helper.generate();

      expect(generated.hash).toMatch(/^[0-9a-f]{64}$/);
      expect(generated.hash).toBe(helper.hash(generated.key));
    });

    it('never repeats a key', function () {
      expect(helper.generate().key).not.toBe(helper.generate().key);
    });
  });

  describe('hash', function () {
    it('is deterministic', function () {
      expect(helper.hash('ing_mcp_abc')).toBe(helper.hash('ing_mcp_abc'));
    });

    it('matches the known SHA-256 of a value', function () {
      expect(helper.hash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    });
  });

  it('marks API key tokens with the apikey: username prefix', function () {
    expect(helper.USERNAME_PREFIX).toBe('apikey:');
  });

  it('gives every key the fixed basic scope', function () {
    expect(helper.API_KEY_SCOPES).toEqual([{ scope: 'basic', venue_group_id: '' }]);
  });
});
