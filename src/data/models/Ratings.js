'use strict';

const { DataTypes } = require('sequelize');

const sequelize = require(`../config/database.js`);

// One row per user per Book of the Month, so rating again replaces the old one.
const Ratings = sequelize.define('ratings', {
    book_uid: {
        type: DataTypes.UUID,
        allowNull: false,
        primaryKey: true
    },
    user_id: {
        type: DataTypes.STRING,
        allowNull: false,
        primaryKey: true
    },
    guild_id: {
        type: DataTypes.STRING,
        allowNull: false
    },
    stars: {
        type: DataTypes.FLOAT,
        allowNull: false
    }
});

module.exports = Ratings;
