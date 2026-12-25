'use strict';

const { QueryTypes } = require('sequelize');

const { formatMonth } = require('../src/services/months.js');

// month_string used to hold part of what the user typed. Rebuild it from the
// date, so that old rows can't carry extra text into menus and announcements.
module.exports = {
    async up({ sequelize, queryInterface }) {
        for (const table of ['books', 'votes', 'botms']) {
            if (!(await queryInterface.tableExists(table))) continue;

            const rows = await sequelize.query(`SELECT DISTINCT date FROM ${table}`, { type: QueryTypes.SELECT });
            for (const { date } of rows) {
                await sequelize.query(`UPDATE ${table} SET month_string = ? WHERE date = ?`, { replacements: [formatMonth(date), date] });
            }
        }
    },
};
