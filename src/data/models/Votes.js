'use strict';

const { Sequelize, DataTypes } = require('sequelize');

const sequelize = require(`../config/database.js`);

const Votes = sequelize.define('votes', {
    vote_uid: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.UUIDV4,
        allowNull: false,
        primaryKey: true
    },
    guild_id: {
        type: DataTypes.STRING,
        allowNull: false
    },
    date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    month_string: {
        type: DataTypes.STRING,
        allowNull: false
    },
    // Username at the time of voting, for reference. Ballots belong to user_id.
    user: {
        type: DataTypes.STRING,
        allowNull: false
    },
    // NULL on ballots cast before this column existed
    user_id: {
        type: DataTypes.STRING,
        allowNull: true
    },
    votes: {
        type: DataTypes.TEXT('medium'),
        allowNull: true,
    }

}, {
    indexes: [
        { name: 'votes_guild_date_user_unique', unique: true, fields: ['guild_id', 'date', 'user_id'] }
    ]
});

module.exports = Votes;
