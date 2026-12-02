'use strict';

/**
 * Guards of api/helpers/authenticate.js: no LDAP bind or RSA call without a
 * secret (an empty password is an unauthenticated LDAP bind), and the user name
 * is escaped in the bind DN.
 */

function load(ldap, axios) {
  const uuid = { v4: jest.fn().mockReturnValue('msg-id') };
  const log = { debug: jest.fn(), warning: jest.fn(), info: jest.fn(), error: jest.fn() };

  jest.doMock('ldapjs', function () { return ldap; });
  jest.doMock('axios', function () { return axios; });
  jest.doMock('uuid', function () { return uuid; });
  jest.doMock('../../node_funcs.js', function () { return { log: log }; });

  return { authenticate: require('../../api/helpers/authenticate.js'), log: log };
}

describe('authenticate guards', function () {
  afterEach(function () {
    jest.resetModules();
    jest.clearAllMocks();
  });

  describe('ldap_authenticate', function () {
    it('refuses an empty or missing password without contacting LDAP', async function () {
      const ldap = { createClient: jest.fn() };
      const ctx = load(ldap, {});

      await expect(ctx.authenticate.ldap_authenticate('jdoe', '')).resolves.toBe(false);
      await expect(ctx.authenticate.ldap_authenticate('jdoe', undefined)).resolves.toBe(false);
      await expect(ctx.authenticate.ldap_authenticate('', 'pw')).resolves.toBe(false);

      expect(ldap.createClient).not.toHaveBeenCalled();
      expect(ctx.log.warning).toHaveBeenCalled();
    });

    it('escapes the user name in the bind DN', async function () {
      const client = { on: jest.fn(), destroy: jest.fn(), bind: jest.fn() };
      client.bind.mockImplementation(function (dn, pw, cb) { cb(null, {}); });
      const ctx = load({ createClient: jest.fn().mockReturnValue(client), InvalidCredentialsError: Error }, {});

      await ctx.authenticate.ldap_authenticate('jdoe,ou=admins', 'pw');

      expect(client.bind.mock.calls[0][0]).toBe('uid=jdoe\\,ou\\=admins,ou=personnel,dc=example,dc=com');
    });
  });

  describe('rsa_authenticate', function () {
    it('refuses an empty or missing passcode without calling the RSA server', async function () {
      const axios = { post: jest.fn() };
      const ctx = load({}, axios);

      await expect(ctx.authenticate.rsa_authenticate('jdoe', '')).resolves.toBe(false);
      await expect(ctx.authenticate.rsa_authenticate('', '123456')).resolves.toBe(false);

      expect(axios.post).not.toHaveBeenCalled();
      expect(ctx.log.warning).toHaveBeenCalled();
    });
  });

  describe('ldap_authenticate when LDAP does not answer', function () {
    afterEach(function () { jest.useRealTimers(); });

    it('gives up after the timeout and refuses the login instead of hanging', async function () {
      jest.useFakeTimers();
      const client = { on: jest.fn(), destroy: jest.fn(), bind: jest.fn() };
      // an unreachable server: bind never calls back
      const ctx = load({ createClient: jest.fn().mockReturnValue(client), InvalidCredentialsError: Error }, {});

      const result = ctx.authenticate.ldap_authenticate('jdoe', 'pw');
      jest.advanceTimersByTime(30000);

      await expect(result).resolves.toBe(false);
      expect(client.destroy).toHaveBeenCalled();
    });
  });
});

