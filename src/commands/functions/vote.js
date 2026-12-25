'use strict';

const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require('discord.js');
const { listMonths } = require('../../services/locks.js');
const { buildMonthSelect } = require('../../util/monthSelect.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('vote')
        .setDescription('Use this command to vote for the Book of the Month')
        .setContexts(InteractionContextType.Guild),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const dates = await listMonths('voting', interaction.guild.id, { locked: false });

        if (dates.length === 0) {
            return await interaction.reply({
                content: "There are no months open for voting right now. You can still suggest a book!",
                flags: MessageFlags.Ephemeral
            })
        }

        await interaction.reply({
            content: "",
            components: [buildMonthSelect('voteMonthSelect', dates)],
            flags: MessageFlags.Ephemeral
        });
    }
}
