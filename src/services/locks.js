'use strict';

const { Op } = require('sequelize');
const Books = require('../data/models/Books.js');
const Botms = require('../data/models/Botms.js');
const MonthLocks = require('../data/models/MonthLocks.js');

/** @typedef {'voting' | 'ratings'} LockKind */

const MAX_SELECT_OPTIONS = 25; // the most a Discord select menu can hold

/**
 * @param {typeof Books | typeof Botms | typeof MonthLocks} model
 * @param {object} where
 * @returns {Promise<string[]>} dates as yyyy-mm-dd
 */
async function datesOf(model, where) {
    const rows = await model.findAll({ attributes: ['date'], where, group: ['date'], raw: true });
    return rows.map(row => row.date);
}

/**
 * @param {LockKind} kind
 * @param {string} guildId
 * @param {string} date
 */
async function isLocked(kind, guildId, date) {
    return (await MonthLocks.count({ where: { guild_id: guildId, date, kind } })) > 0;
}

/**
 * @param {LockKind} kind
 * @param {string} guildId
 * @param {string} date
 * @param {boolean} locked
 */
async function setLocked(kind, guildId, date, locked) {
    if (locked) {
        await MonthLocks.upsert({ guild_id: guildId, date, kind });
    } else {
        await MonthLocks.destroy({ where: { guild_id: guildId, date, kind } });
    }
}

/**
 * The newest months that are locked, or that are open. Voting covers months with
 * suggestions but no Book of the Month yet; ratings covers months that have one.
 *
 * @param {LockKind} kind
 * @param {string} guildId
 * @param {{ locked: boolean }} filter
 * @returns {Promise<string[]>} dates as yyyy-mm-dd, newest first
 */
async function listMonths(kind, guildId, { locked }) {
    const lockedDates = new Set(await datesOf(MonthLocks, { guild_id: guildId, kind }));
    const chosenDates = await datesOf(Botms, { guild_id: guildId });
    const dates = kind === 'ratings'
        ? chosenDates
        : await datesOf(Books, { guild_id: guildId, date: { [Op.notIn]: chosenDates } });

    return dates
        .filter(date => lockedDates.has(date) === locked)
        .sort()
        .reverse()
        .slice(0, MAX_SELECT_OPTIONS);
}

module.exports = { isLocked, setLocked, listMonths };
