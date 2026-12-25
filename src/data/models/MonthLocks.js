'use strict';

const { DataTypes } = require('sequelize');

const sequelize = require(`../config/database.js`);

// A row means that voting or ratings are locked for that month in that server.
const MonthLocks = sequelize.define('month_locks', {
    guild_id: {
        type: DataTypes.STRING,
        allowNull: false,
        primaryKey: true
    },
    date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        primaryKey: true
    },
    // 'voting' or 'ratings'
    kind: {
        type: DataTypes.STRING(20),
        allowNull: false,
        primaryKey: true
    }
});

module.exports = MonthLocks;
