'use strict';

const { DataTypes, QueryTypes } = require('sequelize');

// The announcement channel moves from a flag on `channels`, which mirrored every
// channel in every server, to `guilds.botm_channel_id`. The old tables are left in
// place, unused, so the previous version can still run on this database.
module.exports = {
    async up({ sequelize, queryInterface }) {
        if (!(await queryInterface.tableExists('guilds'))) return;

        const columns = await queryInterface.describeTable('guilds');
        if (!columns.botm_channel_id) {
            await queryInterface.addColumn('guilds', 'botm_channel_id', { type: DataTypes.STRING, allowNull: true });
        }
        if (!(await queryInterface.tableExists('channels'))) return;

        // A server could end up with several flagged channels. The bot used the first
        // by primary key, so keep that one.
        const flagged = await sequelize.query(
            'SELECT guild_id, MIN(channel_id) AS channel_id FROM channels WHERE botm_channel_flag = 1 GROUP BY guild_id',
            { type: QueryTypes.SELECT }
        );
        for (const { guild_id, channel_id } of flagged) {
            // Servers the bot joined before the guilds table existed have no row. The
            // placeholders are replaced the next time an admin sets the channel.
            await sequelize.query(
                `INSERT INTO guilds (guild_id, guild_name, guild_owner, num_members, guild_locale, botm_channel_id, createdAt, updatedAt)
                 VALUES (:guild_id, '', '', 0, '', :channel_id, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                 ON DUPLICATE KEY UPDATE botm_channel_id = COALESCE(botm_channel_id, :channel_id)`,
                { replacements: { guild_id, channel_id } }
            );
        }
    },
};
