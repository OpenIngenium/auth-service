'use strict';
module.exports = {
  up: function(queryInterface, Sequelize) {
    return queryInterface.createTable('ApiKeys', {
      id: {
        allowNull: false,
        autoIncrement: true,
        primaryKey: true,
        type: Sequelize.INTEGER
      },
      description: {
        allowNull: false,
        type: Sequelize.STRING
      },
      key_prefix: {
        allowNull: false,
        type: Sequelize.STRING(16)
      },
      key_hash: {
        allowNull: false,
        unique: true,
        type: Sequelize.CHAR(64)
      },
      created_by: {
        type: Sequelize.STRING
      },
      last_used_at: {
        type: Sequelize.DATE
      },
      createdAt: {
        allowNull: false,
        type: Sequelize.DATE
      },
      updatedAt: {
        allowNull: false,
        type: Sequelize.DATE
      }
    // utf8mb4 so that descriptions in any script (and emoji) survive; the database default is latin1
    }, { charset: 'utf8mb4', collate: 'utf8mb4_unicode_ci' });
  },
  down: function(queryInterface, Sequelize) {
    return queryInterface.dropTable('ApiKeys');
  }
};
