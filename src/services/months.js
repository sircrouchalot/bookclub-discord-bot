'use strict';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Parses "mm/yyyy" into the first day of that month ("yyyy-mm-01"), or null.
 *
 * @param {string} input
 */
function parseMonth(input) {
    const match = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(input.trim());
    return match ? `${match[2]}-${match[1]}-01` : null;
}

/**
 * Formats "yyyy-mm-dd" as "January, 2027".
 *
 * @param {string} date
 */
function formatMonth(date) {
    const [year, month] = date.split('-');
    return `${MONTHS[Number(month) - 1]}, ${year}`;
}

module.exports = { parseMonth, formatMonth };
