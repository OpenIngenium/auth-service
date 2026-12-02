'use strict';

/**
 * Values that reach an LDAP filter or DN must be escaped (F-AUTH-11).
 * Same collaborator mocks as ldap_helper.test.js.
 */

const EventEmitter = require('events').EventEmitter;
const { flush } = require('./mocks/testHelpers.js');
const { mockModels } = require('./mocks/mockDatabase.js');

function loadHelper() {
  const client = { on: jest.fn(), destroy: jest.fn(), searchAsync: jest.fn() };
  const ldap = { createClient: jest.fn().mockReturnValue(client) };
  const models = mockModels();
  const log = { warning: jest.fn(), trace: jest.fn(), info: jest.fn() };

  jest.doMock('ldapjs', function () { return ldap; });
  jest.doMock('bluebird', function () {
    const P = global.Promise;
    P.promisifyAll = jest.fn();
    return P;
  });
  jest.doMock('../../app.js', function () { return {}; });
  jest.doMock('../../server/models/index.js', function () { return models; });
  jest.doMock('../../node_funcs.js', function () { return { log: log }; });

  return { helper: require('../../api/helpers/ldap_helper.js'), client: client, models: models };
}

// run the helper call to its search and return the filter that was sent
async function filterOf(ctx, invoke) {
  const emitter = new EventEmitter();
  ctx.client.searchAsync.mockResolvedValue(emitter);
  const promise = invoke();
  await flush();
  emitter.emit('end');
  await promise;
  return ctx.client.searchAsync.mock.calls[0][1].filter;
}

describe('ldap_helper escaping', function () {
  const EVIL = 'x)(uid=*';
  const ESCAPED = 'x\\29\\28uid=\\2a';

  afterEach(function () {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('escapes the search text of search_users and keeps the wildcard', async function () {
    const ctx = loadHelper();
    expect(await filterOf(ctx, function () { return ctx.helper.search_users(EVIL); }))
      .toBe(`(&(objectclass=person)(uid=${ESCAPED}*))`);
  });

  it('escapes the search text of search_groups and keeps the wildcard', async function () {
    const ctx = loadHelper();
    expect(await filterOf(ctx, function () { return ctx.helper.search_groups(EVIL); }))
      .toMatch(new RegExp(`\\(cn=${ESCAPED.replace(/[\\()*]/g, '\\$&')}\\*\\)\\)$`));
  });

  it('escapes every name given to validate_users_exist', async function () {
    const ctx = loadHelper();
    expect(await filterOf(ctx, function () { return ctx.helper.validate_users_exist(['ok', EVIL]); }))
      .toBe(`(&(objectclass=person)(|(uid=ok)(uid=${ESCAPED})))`);
  });

  it('escapes the name given to validate_user_exists and get_user_info', async function () {
    const ctx = loadHelper();
    expect(await filterOf(ctx, function () { return ctx.helper.validate_user_exists(EVIL); }))
      .toBe(`(&(objectclass=person)(uid=${ESCAPED}))`);

    jest.resetModules();
    const ctx2 = loadHelper();
    expect(await filterOf(ctx2, function () { return ctx2.helper.get_user_info(EVIL); }))
      .toBe(`(&(objectclass=person)(uid=${ESCAPED}))`);
  });

  it('escapes every group given to validate_ldap_groups_exist and validate_ldap_group_exists', async function () {
    const ctx = loadHelper();
    expect(await filterOf(ctx, function () { return ctx.helper.validate_ldap_groups_exist(['ok', EVIL]); }))
      .toContain(`(|(cn=ok)(cn=${ESCAPED}))`);

    jest.resetModules();
    const ctx2 = loadHelper();
    expect(await filterOf(ctx2, function () { return ctx2.helper.validate_ldap_group_exists(EVIL); }))
      .toContain(`(cn=${ESCAPED})`);
  });

  it('escapes the user DN and the group names in getGroupsForUser', async function () {
    const ctx = loadHelper();
    ctx.models.Group.findAll.mockResolvedValue([{ name: 'team' }, { name: EVIL }]);

    const filter = await filterOf(ctx, function () { return ctx.helper.getGroupsForUser('jdoe,ou=admins'); });

    expect(filter).toContain('(uniqueMember=uid=jdoe\\5c,ou\\5c=admins,ou=personnel,dc=example,dc=com)');
    expect(filter).toContain(`(|(cn=team)(cn=${ESCAPED}))`);
  });
});
