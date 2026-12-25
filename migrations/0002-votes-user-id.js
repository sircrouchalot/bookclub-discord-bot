'use strict';

const { DataTypes } = require('sequelize');

const INDEX = 'votes_guild_date_user_unique';

// Ballots were keyed on the username, which people can change. Old ballots keep
// user_id NULL (MySQL allows many NULLs in a unique index) and still count; they
// are replaced when that person votes again, see saveBallot() in src/index.js.
module.exports = {
    async up({ queryInterface }) {
        if (!(await queryInterface.tableExists('votes'))) return;

        const columns = await queryInterface.describeTable('votes');
        if (!columns.user_id) {
            await queryInterface.addColumn('votes', 'user_id', { type: DataTypes.STRING, allowNull: true });
        }

        const indexes = await queryInterface.showIndex('votes');
        if (!indexes.some(index => index.name === INDEX)) {
            await queryInterface.addIndex('votes', ['guild_id', 'date', 'user_id'], { unique: true, name: INDEX });
        }
    },
};
