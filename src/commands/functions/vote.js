'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { StringSelectMenuBuilder, ActionRowBuilder } = require('discord.js');
const Books = require("../../data/models/Books.js");
const Botms = require("../../data/models/Botms.js");
const { Op } = require('sequelize');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('vote')
        .setDescription('Use this command to vote for the Book of the Month')
        .setDMPermission(false),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const guildId = interaction.guild.id;

        // Months in this server that have suggestions but no Book of the Month yet
        const chosen = await Botms.findAll({ attributes: ['date'], where: { guild_id: guildId }, raw: true });
        const months = await Books.findAll({
            attributes: ['date', 'month_string'],
            where: {
                guild_id: guildId,
                date: { [Op.notIn]: chosen.map(botm => botm.date) }
            },
            group: ['date', 'month_string'],
            order: [['date', 'DESC']],
            limit: 25, // the most a select menu can hold
            raw: true
        });

        if (months.length === 0) {
            return await interaction.reply({
                content: "There are no months that have book suggestions. Please suggest a book!",
                ephemeral: true
            })
        }

        // Choose Month from list of months in database
        const select = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId('voteMonthSelect')
                .setPlaceholder('Select Month')
                .addOptions(months.map(month => ({
                    label: month.month_string,
                    value: `${month.month_string}//${month.date}`
                }))),
        );
        await interaction.reply({
            content: "",
            components: [select],
            ephemeral: true
        });

    }
}
