'use strict';

/**
 * Unit tests for api/helpers/security_handlers.js (the swagger security
 * handlers that app.js installs).
 */

const { withEnv, flush } = require('./mocks/testHelpers.js');

function load(env) {
  const restore = withEnv(Object.assign({
    USERNAME: undefined, PASSWORD: undefined, ALLOW_TEST_USER: undefined, AUTH_METHOD: undefined, MCP_SERVICE_SECRET: 'service-secret'
  }, env || {}));

  const jwt = { verify: jest.fn() };
  const jwtHelper = { get_jwt_from_header: jest.fn(), is_token_blacklisted: jest.fn() };
  const authentication = { ldap_authenticate: jest.fn(), rsa_authenticate: jest.fn() };
  const basicAuth = jest.fn();
  const log = { warning: jest.fn(), debug: jest.fn(), info: jest.fn(), error: jest.fn() };

  jest.doMock('jsonwebtoken', function () { return jwt; });
  jest.doMock('basic-auth', function () { return basicAuth; });
  jest.doMock('../../api/helpers/authenticate.js', function () { return authentication; });
  jest.doMock('../../api/helpers/jwt_helper.js', function () { return jwtHelper; });
  jest.doMock('../../node_funcs.js', function () { return { log: log }; });

  const handlers = require('../../api/helpers/security_handlers.js');
  return { handlers: handlers, jwt: jwt, jwtHelper: jwtHelper, authentication: authentication, basicAuth: basicAuth, log: log, restore: restore };
}

function request(headers) {
  return { headers: headers || {}, params: {} };
}

describe('security_handlers', function () {
  let ctx;

  afterEach(function () {
    if (ctx) { ctx.restore(); ctx = null; }
    jest.resetModules();
    jest.clearAllMocks();
  });

  describe('ingenium_auth', function () {
    const token = 'a.b.c';

    function ready(scopes) {
      ctx = load();
      ctx.jwtHelper.get_jwt_from_header.mockReturnValue(token);
      ctx.jwt.verify.mockReturnValue({ jti: 'j1', scopes: scopes });
    }

    it('rejects a request without a bearer token', function () {
      ctx = load();
      ctx.jwtHelper.get_jwt_from_header.mockReturnValue(null);
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['basic'], cb);

      expect(cb.mock.calls[0][0].message).toMatch(/Bearer/);
    });

    it('accepts a token that holds one of the required scopes', async function () {
      ready([{ scope: 'basic', venue_group_id: '' }]);
      ctx.jwtHelper.is_token_blacklisted.mockResolvedValue(false);
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['basic', 'admin'], cb);
      await flush();

      expect(ctx.jwt.verify).toHaveBeenCalledWith(token, expect.anything(), { algorithms: ['RS256'] });
      expect(cb).toHaveBeenCalledWith();
    });

    it('rejects a token without any required scope', async function () {
      ready([{ scope: 'basic', venue_group_id: '' }]);
      ctx.jwtHelper.is_token_blacklisted.mockResolvedValue(false);
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['admin'], cb);
      await flush();

      expect(cb.mock.calls[0][0].message).toBe('Unauthorized.');
    });

    it('rejects a logged out token', async function () {
      ready([{ scope: 'admin', venue_group_id: '' }]);
      ctx.jwtHelper.is_token_blacklisted.mockResolvedValue(true);
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['admin'], cb);
      await flush();

      expect(cb.mock.calls[0][0].message).toBe('Unauthorized.');
    });

    it('rejects the token when the blacklist cannot be read', async function () {
      ready([{ scope: 'admin', venue_group_id: '' }]);
      ctx.jwtHelper.is_token_blacklisted.mockRejectedValue(undefined);
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['admin'], cb);
      await flush();

      expect(cb.mock.calls[0][0].message).toBe('Unauthorized.');
    });

    it('answers 401 for a token that does not verify', function () {
      ctx = load();
      ctx.jwtHelper.get_jwt_from_header.mockReturnValue(token);
      ctx.jwt.verify.mockImplementation(function () { throw new Error('jwt expired'); });
      const cb = jest.fn();

      ctx.handlers.ingenium_auth(request(), {}, ['basic'], cb);

      expect(cb).toHaveBeenCalledWith({ message: 'jwt expired', code: 401 });
    });
  });

  describe('mcpServiceAuth', function () {
    it('accepts the shared service secret', function () {
      ctx = load();
      const cb = jest.fn();

      ctx.handlers.mcpServiceAuth(request(), {}, 'service-secret', cb);

      expect(cb).toHaveBeenCalledWith();
    });

    it('rejects a wrong secret with 401', function () {
      ctx = load();
      const cb = jest.fn();

      ctx.handlers.mcpServiceAuth(request(), {}, 'service-secreu', cb);

      expect(cb.mock.calls[0][0]).toMatchObject({ message: 'Unauthorized.', statusCode: 401 });
      expect(cb.mock.calls[0][0]).toBeInstanceOf(Error);
    });

    it('rejects a secret of a different length without throwing', function () {
      ctx = load();
      const cb = jest.fn();

      ctx.handlers.mcpServiceAuth(request(), {}, 'short', cb);

      expect(cb.mock.calls[0][0].statusCode).toBe(401);
    });

    it('rejects a missing secret', function () {
      ctx = load();
      const cb = jest.fn();

      ctx.handlers.mcpServiceAuth(request(), {}, undefined, cb);

      expect(cb.mock.calls[0][0].statusCode).toBe(401);
    });

    it('fails closed when no secret is configured, even for an empty secret', function () {
      ctx = load({ MCP_SERVICE_SECRET: '' });
      const cb = jest.fn();

      ctx.handlers.mcpServiceAuth(request(), {}, '', cb);

      expect(cb.mock.calls[0][0].statusCode).toBe(401);
    });

    it('warns at start up when no secret is configured', function () {
      ctx = load({ MCP_SERVICE_SECRET: '' });

      expect(ctx.log.warning).toHaveBeenCalledWith(expect.stringMatching(/MCP_SERVICE_SECRET is not set/));
    });

    it('does not warn when a secret is configured', function () {
      ctx = load();

      expect(ctx.log.warning).not.toHaveBeenCalled();
    });
  });

  describe('basicAuth', function () {
    const WRONG = 'Unauthenticated: wrong username or password';

    it('rejects a request without credentials instead of crashing', function () {
      ctx = load();
      ctx.basicAuth.mockReturnValue(undefined);
      const cb = jest.fn();

      ctx.handlers.basicAuth(request(), {}, [], cb);

      expect(cb.mock.calls[0][0].message).toBe(WRONG);
      expect(ctx.authentication.ldap_authenticate).not.toHaveBeenCalled();
    });

    it('rejects a blank user name and an empty password', function () {
      ctx = load();
      const cb = jest.fn();

      ctx.basicAuth.mockReturnValue({ name: '   ', pass: 'pw' });
      ctx.handlers.basicAuth(request(), {}, [], cb);
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: '' });
      ctx.handlers.basicAuth(request(), {}, [], cb);
      ctx.basicAuth.mockReturnValue({ name: undefined, pass: 'pw' });
      ctx.handlers.basicAuth(request(), {}, [], cb);

      expect(cb).toHaveBeenCalledTimes(3);
      cb.mock.calls.forEach(function (call) { expect(call[0].message).toBe(WRONG); });
      expect(ctx.authentication.ldap_authenticate).not.toHaveBeenCalled();
    });

    it('authenticates through LDAP and lower-cases the user name', async function () {
      ctx = load();
      ctx.basicAuth.mockReturnValue({ name: ' JDoe ', pass: 'pw' });
      ctx.authentication.ldap_authenticate.mockResolvedValue({ bound: true });
      const req = request();
      const cb = jest.fn();

      ctx.handlers.basicAuth(req, {}, [], cb);
      await flush();

      expect(ctx.authentication.ldap_authenticate).toHaveBeenCalledWith('jdoe', 'pw');
      expect(req.params.user).toBe('jdoe');
      expect(cb).toHaveBeenCalledWith();
    });

    it('rejects wrong LDAP credentials', async function () {
      ctx = load();
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: 'bad' });
      ctx.authentication.ldap_authenticate.mockResolvedValue(false);
      const cb = jest.fn();

      ctx.handlers.basicAuth(request(), {}, [], cb);
      await flush();

      expect(cb.mock.calls[0][0].message).toBe(WRONG);
    });

    it('authenticates through RSA when the service is configured for it', async function () {
      ctx = load({ AUTH_METHOD: 'rsa' });
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: '123456' });
      ctx.authentication.rsa_authenticate.mockResolvedValue(true);
      const req = request({ 'x-auth-method': 'RSA' });
      const cb = jest.fn();

      ctx.handlers.basicAuth(req, {}, [], cb);
      await flush();

      expect(ctx.authentication.rsa_authenticate).toHaveBeenCalledWith('jdoe', '123456');
      expect(req.params.user).toBe('jdoe');
      expect(cb).toHaveBeenCalledWith();
    });

    it('rejects a wrong RSA passcode', async function () {
      ctx = load({ AUTH_METHOD: 'rsa' });
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: '000000' });
      ctx.authentication.rsa_authenticate.mockResolvedValue(false);
      const cb = jest.fn();

      ctx.handlers.basicAuth(request({ 'X-AUTH-METHOD': 'rsa' }), {}, [], cb);
      await flush();

      expect(cb.mock.calls[0][0].message).toBe('Unauthenticated: wrong username or RSA passcode');
    });

    it('rejects an authentication method the service is not configured for', function () {
      ctx = load();
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: 'pw' });
      const cb = jest.fn();

      ctx.handlers.basicAuth(request({ 'x-auth-method': 'rsa' }), {}, [], cb);

      expect(cb.mock.calls[0][0].message).toMatch(/configured for password\. rsa is not supported/);
      expect(ctx.authentication.ldap_authenticate).not.toHaveBeenCalled();
    });

    it('uses password authentication when the method header is upper case', async function () {
      ctx = load();
      ctx.basicAuth.mockReturnValue({ name: 'jdoe', pass: 'pw' });
      ctx.authentication.ldap_authenticate.mockResolvedValue({});
      const cb = jest.fn();

      ctx.handlers.basicAuth(request({ 'X-AUTH-METHOD': 'PASSWORD' }), {}, [], cb);
      await flush();

      expect(cb).toHaveBeenCalledWith();
    });

    describe('test user', function () {
      it('is not accepted when ALLOW_TEST_USER=false, it goes through LDAP like everybody else', async function () {
        ctx = load({ USERNAME: 'tester', PASSWORD: 'secret', ALLOW_TEST_USER: 'false' });
        ctx.basicAuth.mockReturnValue({ name: 'tester', pass: 'secret' });
        ctx.authentication.ldap_authenticate.mockResolvedValue(false);
        const cb = jest.fn();

        ctx.handlers.basicAuth(request(), {}, [], cb);
        await flush();

        expect(ctx.handlers.test_user_enabled()).toBe(false);
        expect(ctx.authentication.ldap_authenticate).toHaveBeenCalledWith('tester', 'secret');
        expect(cb.mock.calls[0][0].message).toBe(WRONG);
        expect(ctx.log.warning).not.toHaveBeenCalled();
      });

      it('is accepted without LDAP by default, with a warning', function () {
        ctx = load({ USERNAME: 'Tester', PASSWORD: 'secret' });
        ctx.basicAuth.mockReturnValue({ name: 'tester', pass: 'secret' });
        const req = request();
        const cb = jest.fn();

        ctx.handlers.basicAuth(req, {}, [], cb);

        expect(ctx.handlers.test_user_enabled()).toBe(true);
        expect(ctx.authentication.ldap_authenticate).not.toHaveBeenCalled();
        expect(req.params.user).toBe('tester');
        expect(cb).toHaveBeenCalledWith();
        expect(ctx.log.warning).toHaveBeenCalledWith(expect.stringContaining('TEST USER LOGIN IS ENABLED'));
      });

      it('still needs the right password when allowed', async function () {
        ctx = load({ USERNAME: 'tester', PASSWORD: 'secret', ALLOW_TEST_USER: 'true' });
        ctx.basicAuth.mockReturnValue({ name: 'tester', pass: 'other' });
        ctx.authentication.ldap_authenticate.mockResolvedValue(false);
        const cb = jest.fn();

        ctx.handlers.basicAuth(request(), {}, [], cb);
        await flush();

        expect(ctx.authentication.ldap_authenticate).toHaveBeenCalled();
        expect(cb.mock.calls[0][0].message).toBe(WRONG);
      });

      it('stays disabled without credentials', async function () {
        ctx = load({});
        ctx.basicAuth.mockReturnValue({ name: 'tester', pass: 'secret' });
        ctx.authentication.ldap_authenticate.mockResolvedValue(false);
        const cb = jest.fn();

        ctx.handlers.basicAuth(request(), {}, [], cb);
        await flush();

        expect(ctx.log.warning).not.toHaveBeenCalled();
        expect(ctx.authentication.ldap_authenticate).toHaveBeenCalled();
        expect(cb.mock.calls[0][0].message).toBe(WRONG);
      });
    });
  });
});
