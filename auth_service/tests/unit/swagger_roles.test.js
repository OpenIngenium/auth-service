'use strict';

/**
 * Walks swagger.yaml so that a role operation that is added or changed cannot
 * skip the last administrator guard (api/helpers/admin_guard.js): the lists below must match the spec.
 */

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const spec = yaml.safeLoad(fs.readFileSync(path.join(__dirname, '../../api/swagger/swagger.yaml'), 'utf8'));

const operations = [];
Object.keys(spec.paths).forEach(function (route) {
  ['get', 'put', 'post', 'delete', 'patch'].forEach(function (method) {
    const operation = spec.paths[route][method];
    if (operation) {
      operations.push({ route: route, method: method, id: operation.operationId, controller: spec.paths[route]['x-swagger-router-controller'], security: operation.security });
    }
  });
});

const roleOperations = operations.filter(function (op) { return op.controller === 'role'; });
const changing = roleOperations.filter(function (op) { return op.method !== 'get'; }).map(function (op) { return op.id; }).sort();

// operations that can change which role gives the admin permission to somebody
const GUARDED = ['delete_role', 'delete_role_group', 'delete_role_permission', 'delete_role_user', 'edit_role', 'edit_role_groups', 'edit_role_permissions', 'edit_role_users'];
// operations that give permissions to a role
const PERMISSION_RULES = ['create_role', 'edit_role', 'edit_role_permissions'];
// operations that only add one member to a role (cannot remove an administrator)
const ADD_ONLY = ['add_role_group', 'add_role_user'];

describe('swagger.yaml role operations', function () {
  it('every operation that changes a role is guarded, a permission rule operation, or add only', function () {
    const known = GUARDED.concat(PERMISSION_RULES, ADD_ONLY, ['create_role']);
    expect(changing.filter(function (id) { return !known.includes(id); })).toEqual([]);
  });

  it('every changing operation of the spec is listed', function () {
    expect(changing).toEqual(['create_role', 'delete_role', 'delete_role_group', 'delete_role_permission', 'delete_role_user', 'edit_role', 'edit_role_groups', 'edit_role_permissions', 'edit_role_users']);
  });

  it('the controller exports every guarded and rule operation', function () {
    jest.doMock('../../server/models/index.js', function () { return {}; });
    jest.doMock('../../api/helpers/login_helper.js', function () { return {}; });
    jest.doMock('../../api/helpers/ldap_helper.js', function () { return {}; });
    jest.doMock('../../api/controllers/UserService.js', function () { return {}; });
    jest.doMock('../../node_funcs.js', function () { return { log: {} }; });
    const service = require('../../api/controllers/RoleService.js');

    GUARDED.concat(PERMISSION_RULES).forEach(function (id) {
      expect(typeof service[id]).toBe('function');
    });
  });

  it('every role operation needs the admin scope (the global default)', function () {
    expect(spec.security).toEqual([{ ingenium_auth: ['admin'] }]);
    roleOperations.forEach(function (op) {
      expect(op.security).toBeUndefined();
    });
  });

  it('only the documented operations are open to basic or to HTTP Basic authentication', function () {
    const open = operations.filter(function (op) { return op.security !== undefined; }).map(function (op) { return op.id; }).sort();
    expect(open).toEqual(['health', 'login', 'logout', 'refresh_token', 'search_groups', 'search_users']);
  });

  it('lists every scope the UI role dialog and the services know', function () {
    expect(Object.keys(spec.securityDefinitions.ingenium_auth.scopes).sort()).toEqual([
      'admin', 'author', 'basic', 'config_mgmt', 'execute:other', 'execute:sit', 'execute:testbed', 'execute:wsts', 'redline'
    ]);
  });
});
