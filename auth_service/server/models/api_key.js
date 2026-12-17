'use strict';
module.exports = function(sequelize, DataTypes) {
  return sequelize.define('ApiKey', {
    description: {type: DataTypes.STRING, allowNull: false},
    key_prefix: {type: DataTypes.STRING(16), allowNull: false},
    key_hash: {type: DataTypes.CHAR(64), unique: true, allowNull: false},
    created_by: DataTypes.STRING,
    last_used_at: DataTypes.DATE
  }, {
    // the same charset as the migration: sequelize.sync() can create the table before the migration runs
    charset: 'utf8mb4',
    collate: 'utf8mb4_unicode_ci'
  });
};
