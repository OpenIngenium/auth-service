'use strict';

/**
 * ldapjs never settles a request when LDAP cannot be reached; bounded() makes
 * the caller fail after ldap_timeout_ms instead of waiting forever.
 */

function load() {
  const log = { warning: jest.fn() };
  jest.doMock('../../node_funcs.js', function () { return { log: log }; });
  const env_config = require('../../env_config.js');
  return { timeout: require('../../api/helpers/ldap_timeout.js'), env_config: env_config, log: log };
}

describe('ldap_timeout.bounded', function () {
  beforeEach(function () { jest.useFakeTimers(); });

  afterEach(function () {
    jest.useRealTimers();
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('passes on the value of a request that answers in time and cancels the timer', async function () {
    const ctx = load();
    const client = { destroy: jest.fn() };

    await expect(ctx.timeout.bounded(Promise.resolve('entries'), client)).resolves.toBe('entries');

    expect(jest.getTimerCount()).toBe(0);
    expect(client.destroy).not.toHaveBeenCalled();
  });

  it('passes on the error of a request that fails in time and cancels the timer', async function () {
    const ctx = load();
    const client = { destroy: jest.fn() };

    await expect(ctx.timeout.bounded(Promise.reject(new Error('search failed')), client)).rejects.toThrow('search failed');

    expect(jest.getTimerCount()).toBe(0);
    expect(client.destroy).not.toHaveBeenCalled();
  });

  it('rejects, warns and closes the client when LDAP does not answer', async function () {
    const ctx = load();
    const client = { destroy: jest.fn() };
    const never = new Promise(function () {});

    const result = ctx.timeout.bounded(never, client);
    jest.advanceTimersByTime(ctx.env_config.ldap_timeout_ms - 1);
    expect(client.destroy).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);

    await expect(result).rejects.toBeUndefined();
    expect(client.destroy).toHaveBeenCalled();
    expect(ctx.log.warning).toHaveBeenCalledWith(expect.stringContaining('did not answer'));
  });
});
