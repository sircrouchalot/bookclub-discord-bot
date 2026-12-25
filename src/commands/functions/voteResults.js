'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { StringSelectMenuBuilder, ActionRowBuilder } = require('discord.js');
const Votes = require("../../data/models/Votes.js");
const { Sequelize } = require('sequelize');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('voteresults')
        .setDescription('Use this command to see the results of the voting for each month')
        .setDefaultMemberPermissions(0)
        .setDMPermission(false),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        // Get all dates for votes in Votes table
        const dates = await Votes.findAll({
            attributes: [
                [Sequelize.fn('DISTINCT', Sequelize.col('date')), 'date'],
                'month_string'
            ],
            where: {
                guild_id: interaction.guild.id,
            },
            order: [['date', 'DESC']]
        });

        const stringSelect = [];

        if ((dates) && Object.keys(dates).length > 0) {
            for (const entry of dates) {
                stringSelect.push({
                    label: `${entry.month_string}`,
                    value: `${entry.month_string}//${entry.date}`
                })

            };
        } else {
            // return await interaction.reply({
            //     content: "There was an error. Not sure what happened. If it keeps happening, let Alex know.",
            //     ephemeral: true
            // })
        }

        // Choose Month from list of months in database
        const select = new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
                .setCustomId('resultsMonthSelect')
                .setPlaceholder('Select Month')
                .addOptions(stringSelect),
        );
        
        try {
            await interaction.reply({
                content: "",
                components: [select],
                ephemeral: true
            });
        } catch {
            await interaction.reply({
                content: "No one has voted for anything!",
                ephemeral: true
            })
        }
    }
}
