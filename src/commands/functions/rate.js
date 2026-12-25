'use strict';

const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require('discord.js');
const { listMonths } = require('../../services/locks.js');
const { buildMonthSelect } = require('../../util/monthSelect.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('rate')
        .setDescription('Rate the chosen Book of the Month!')
        .setContexts(InteractionContextType.Guild),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const dates = await listMonths('ratings', interaction.guild.id, { locked: false });

        if (dates.length === 0) {
            return await interaction.reply({
                content: 'There are no books open for rating right now.',
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.reply({
            content: "",
            components: [buildMonthSelect('rateMonthSelect', dates)],
            flags: MessageFlags.Ephemeral
        });
    }
}
