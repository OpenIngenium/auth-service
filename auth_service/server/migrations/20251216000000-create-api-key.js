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
    });
  },
  down: function(queryInterface, Sequelize) {
    return queryInterface.dropTable('ApiKeys');
  }
};
