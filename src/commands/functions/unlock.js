'use strict';

const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require('discord.js');
const { listMonths } = require('../../services/locks.js');
const { buildMonthSelect } = require('../../util/monthSelect.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('unlock')
        .setDescription('Admin can reopen voting or ratings for a month')
        .addStringOption(option => option
            .setName('what')
            .setDescription('What to unlock')
            .setRequired(true)
            .addChoices(
                { name: 'Voting', value: 'voting' },
                { name: 'Ratings', value: 'ratings' }
            ))
        .setDefaultMemberPermissions(0)
        .setContexts(InteractionContextType.Guild),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const kind = interaction.options.getString('what', true) === 'ratings' ? 'ratings' : 'voting';
        const dates = await listMonths(kind, interaction.guild.id, { locked: true });

        if (dates.length === 0) {
            return await interaction.reply({
                content: `There are no months to unlock ${kind} for.`,
                flags: MessageFlags.Ephemeral
            });
        }

        await interaction.reply({
            content: `Which month do you want to unlock ${kind} for?`,
            components: [buildMonthSelect(`unlock:${kind}`, dates)],
            flags: MessageFlags.Ephemeral
        });
    }
}
