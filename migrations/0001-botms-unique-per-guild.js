'use strict';

const { QueryTypes } = require('sequelize');

const INDEX = 'botms_guild_date_unique';

// Botms.date and Botms.month_string were unique across all guilds, so only one
// server could have a Book of the Month for any given month.
module.exports = {
    async up({ sequelize, queryInterface }) {
        if (!(await queryInterface.tableExists('botms'))) return;

        const duplicates = await sequelize.query(
            'SELECT guild_id, date, COUNT(*) AS books FROM botms GROUP BY guild_id, date HAVING COUNT(*) > 1',
            { type: QueryTypes.SELECT },
        );
        if (duplicates.length > 0) {
            throw new Error(`These guilds have more than one Book of the Month for the same month. Remove the extra rows from "botms", then run this again: ${JSON.stringify(duplicates)}`);
        }

        const indexes = await queryInterface.showIndex('botms');
        if (!indexes.some(index => index.name === INDEX)) {
            await queryInterface.addIndex('botms', ['guild_id', 'date'], { unique: true, name: INDEX });
        }
        for (const index of indexes) {
            const columns = index.fields.map(field => field.attribute);
            if (index.unique && !index.primary && columns.length === 1 && ['date', 'month_string'].includes(columns[0])) {
                await queryInterface.removeIndex('botms', index.name);
            }
        }
    },
};
