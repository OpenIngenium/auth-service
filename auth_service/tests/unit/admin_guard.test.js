'use strict';

const { mockModels, mockInstance } = require('./mocks/mockDatabase.js');

function load() {
  const models = mockModels();
  jest.doMock('../../server/models/index.js', function () { return models; });
  return { guard: require('../../api/helpers/admin_guard.js'), models: models };
}

function role(id, names, users, groups) {
  return mockInstance({
    id: id,
    getPermissions: jest.fn().mockResolvedValue(names.map(function (name, i) { return { id: 100 + i, name: name }; })),
    getUsers: jest.fn().mockResolvedValue(users.map(function (u) { return { id: u }; })),
    getGroups: jest.fn().mockResolvedValue(groups.map(function (g) { return { id: g }; }))
  });
}

// the admin permission is held by these roles
function adminHeldBy(ctx, roles) {
  ctx.models.Permission.findOne.mockResolvedValue({ getRoles: jest.fn().mockResolvedValue(roles) });
}

describe('admin_guard', function () {
  afterEach(function () {
    jest.resetModules();
    jest.clearAllMocks();
  });

  it('exports the name of the admin permission', function () {
    expect(load().guard.ADMIN_PERMISSION).toBe('admin');
  });

  describe('a role that does not give admin today', function () {
    it('is never blocked: no admin permission', async function () {
      const ctx = load();
      await expect(ctx.guard.check(role(5, ['basic'], [1], []), { deleted: true })).resolves.toBeNull();
      expect(ctx.models.Permission.findOne).not.toHaveBeenCalled();
    });

    it('is never blocked: admin permission but no user or group', async function () {
      const ctx = load();
      await expect(ctx.guard.check(role(5, ['admin'], [], []), { deleted: true })).resolves.toBeNull();
    });
  });

  describe('the only role that gives admin', function () {
    function only(ctx) {
      const admin = role(1, ['admin', 'basic'], [10], [20]);
      adminHeldBy(ctx, [admin]);
      return admin;
    }

    it('cannot be deleted', async function () {
      const ctx = load();
      await expect(ctx.guard.check(only(ctx), { deleted: true })).resolves.toMatch(/last administrator/);
    });

    it('cannot lose the admin permission, by the new list or by removing the permission', async function () {
      const ctx = load();
      const admin = only(ctx);
      await expect(ctx.guard.check(admin, { permission_names: ['basic'] })).resolves.toMatch(/last administrator/);
      await expect(ctx.guard.check(admin, { without_permission_id: 100 })).resolves.toMatch(/last administrator/);
    });

    it('can lose one of its permissions that is not admin', async function () {
      const ctx = load();
      const admin = only(ctx);
      await expect(ctx.guard.check(admin, { without_permission_id: 101 })).resolves.toBeNull();
      await expect(ctx.guard.check(admin, { permission_names: ['admin'] })).resolves.toBeNull();
    });

    it('cannot lose its last user and group', async function () {
      const ctx = load();
      const admin = only(ctx);
      await expect(ctx.guard.check(admin, { users_count: 0, groups_count: 0 })).resolves.toMatch(/last administrator/);
      await expect(ctx.guard.check(admin, { users_count: 0 })).resolves.toBeNull();
      await expect(ctx.guard.check(admin, { groups_count: 0 })).resolves.toBeNull();
      await expect(ctx.guard.check(admin, { without_user_id: 10 })).resolves.toBeNull();
      await expect(ctx.guard.check(admin, { without_group_id: 20 })).resolves.toBeNull();
    });

    it('cannot lose its last member by removing it', async function () {
      const ctx = load();
      const admin = role(1, ['admin'], [10], []);
      adminHeldBy(ctx, [admin]);
      await expect(ctx.guard.check(admin, { without_user_id: 10 })).resolves.toMatch(/last administrator/);
      await expect(ctx.guard.check(admin, { without_user_id: 99 })).resolves.toBeNull();

      const by_group = role(1, ['admin'], [], [20]);
      adminHeldBy(ctx, [by_group]);
      await expect(ctx.guard.check(by_group, { without_group_id: 20 })).resolves.toMatch(/last administrator/);
    });
  });

  describe('when another role gives admin too', function () {
    it('lets the role go', async function () {
      const ctx = load();
      const admin = role(1, ['admin'], [10], []);
      adminHeldBy(ctx, [admin, role(2, ['admin'], [], [30])]);
      await expect(ctx.guard.check(admin, { deleted: true })).resolves.toBeNull();
    });

    it('does not count an admin role without members, nor the role itself under another id type', async function () {
      const ctx = load();
      const admin = role(1, ['admin'], [10], []);
      adminHeldBy(ctx, [{ id: '1' }, role(2, ['admin'], [], []), admin]);
      await expect(ctx.guard.check(admin, { deleted: true })).resolves.toMatch(/last administrator/);
    });
  });
});
