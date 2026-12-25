'use strict';

const { ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { formatMonth } = require('../services/months.js');

/**
 * A menu of months. Each value is "January, 2027//2027-01-01".
 *
 * @param {string} customId
 * @param {string[]} dates between 1 and 25 dates as yyyy-mm-dd
 */
function buildMonthSelect(customId, dates) {
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(customId)
            .setPlaceholder('Select Month')
            .addOptions(dates.map(date => ({
                label: formatMonth(date),
                value: `${formatMonth(date)}//${date}`
            }))),
    );
}

module.exports = { buildMonthSelect };
