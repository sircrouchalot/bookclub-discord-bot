'use strict';

const { DataTypes } = require('sequelize');

const sequelize = require(`../config/database.js`);

const Botms = sequelize.define('botms', {
    book_uid: {
      type: DataTypes.UUID,
      allowNull: false,
      primaryKey:true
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
    title: {
		  type: DataTypes.STRING,
		  allowNull: false
	  },
    author: {
		  type: DataTypes.STRING,
		  allowNull: false
	  },
    pages: {
      type: DataTypes.INTEGER,
      defaultValue: 0
    },
    grUrl: {
      type: DataTypes.STRING
    },
    submitted_by: {
	    type: DataTypes.STRING,
	    allowNull: false
	  },
    img_url: {
		  type: DataTypes.STRING,
		  allowNull: true
	  },
    // avg_rating and num_ratings hold ratings from before the ratings table
    // existed. They are only read, see getRatingSummary() in src/index.js.
    avg_rating: {
	    type: DataTypes.FLOAT,
		  allowNull: true,
      defaultValue: 0
	  },
    num_ratings: {
      type: DataTypes.INTEGER,
      allowNull: true,
      defaultValue: 0
    }
}, {
    indexes: [
        { name: 'botms_guild_date_unique', unique: true, fields: ['guild_id', 'date'] }
    ]
});

module.exports = Botms;
