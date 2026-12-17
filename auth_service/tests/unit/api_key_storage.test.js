'use strict';

/**
 * The ApiKeys table must be utf8mb4: the MySQL database default (latin1) silently turns descriptions in
 * other scripts, and emoji, into "?". The model matters too, because sequelize.sync() can create the table
 * before the migration runs.
 */

describe('ApiKeys storage definition', function () {
  it('the migration creates the table as utf8mb4', async function () {
    const migration = require('../../server/migrations/20251216000000-create-api-key.js');
    const createTable = jest.fn().mockResolvedValue(undefined);
    const Sequelize = { INTEGER: 'INTEGER', STRING: function (n) { return 'STRING' + (n || ''); }, CHAR: function (n) { return 'CHAR' + n; }, DATE: 'DATE' };

    await migration.up({ createTable: createTable }, Sequelize);

    const [name, columns, options] = createTable.mock.calls[0];
    expect(name).toBe('ApiKeys');
    expect(options).toEqual({ charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
    expect(columns.key_hash.unique).toBe(true);
    expect(columns.key_prefix.allowNull).toBe(false);
  });

  it('the migration can be reverted', async function () {
    const migration = require('../../server/migrations/20251216000000-create-api-key.js');
    const dropTable = jest.fn().mockResolvedValue(undefined);
    await migration.down({ dropTable: dropTable });
    expect(dropTable).toHaveBeenCalledWith('ApiKeys');
  });

  it('the model uses the same charset as the migration', function () {
    const defineModel = require('../../server/models/api_key.js');
    const define = jest.fn().mockReturnValue('model');
    const DataTypes = { STRING: function (n) { return 'STRING' + (n || ''); }, CHAR: function (n) { return 'CHAR' + n; }, DATE: 'DATE' };

    expect(defineModel({ define: define }, DataTypes)).toBe('model');

    const [name, attributes, options] = define.mock.calls[0];
    expect(name).toBe('ApiKey');
    expect(Object.keys(attributes)).toEqual(['description', 'key_prefix', 'key_hash', 'created_by', 'last_used_at']);
    expect(options).toEqual({ charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
  });
});
