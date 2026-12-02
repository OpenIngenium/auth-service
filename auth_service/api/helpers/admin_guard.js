'use strict';

const models = require('../../server/models/index.js');

const ADMIN_PERMISSION = 'admin';

const LAST_ADMIN_MESSAGE = 'This would remove the last administrator: at least one role with the admin permission must keep a user or an LDAP group.';

function gives_admin(permission_names, members) {
    return permission_names.includes(ADMIN_PERMISSION) && members > 0;
}

async function other_admin_exists(role_id) {
    const admin_permission = await models.Permission.findOne({ where: { name: ADMIN_PERMISSION } });
    const admin_roles = await admin_permission.getRoles();
    for (const admin_role of admin_roles) {
        if (`${admin_role.id}` === `${role_id}`) {
            continue;
        }
        const [users, groups] = await Promise.all([admin_role.getUsers(), admin_role.getGroups()]);
        if (users.length + groups.length > 0) {
            return true;
        }
    }
    return false;
}

/**
 * Returns a message when a change to the role would leave the system without a
 * role that gives the admin permission to someone, otherwise null.
 * Only a role that gives admin today can trigger it, so other edits are never blocked.
 *
 * change: { deleted } or the state after the change: { permission_names, users_count, groups_count }, or
 * the id of one permission, user or group that is taken away: { without_permission_id, without_user_id, without_group_id }.
 * Fields that are left out stay as they are.
 */
exports.check = async function (role, change) {
    const [permissions, users, groups] = await Promise.all([role.getPermissions(), role.getUsers(), role.getGroups()]);
    const names_before = permissions.map(permission => permission.name);
    if (!gives_admin(names_before, users.length + groups.length)) {
        return null;
    }
    if (!change.deleted) {
        const without = (rows, id) => rows.filter(row => `${row.id}` !== `${id}`);
        const names_after = change.permission_names || without(permissions, change.without_permission_id).map(permission => permission.name);
        const users_after = change.users_count === undefined ? without(users, change.without_user_id).length : change.users_count;
        const groups_after = change.groups_count === undefined ? without(groups, change.without_group_id).length : change.groups_count;
        if (gives_admin(names_after, users_after + groups_after)) {
            return null;
        }
    }
    return (await other_admin_exists(role.id)) ? null : LAST_ADMIN_MESSAGE;
}

exports.ADMIN_PERMISSION = ADMIN_PERMISSION;
