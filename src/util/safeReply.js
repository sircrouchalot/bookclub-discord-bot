'use strict';

const { MessageFlags } = require('discord.js');

/**
 * Tells the user something went wrong, whatever state the interaction is in.
 * Never throws: it runs inside error handlers, where a second failure (such as
 * an expired interaction) must not take the process down.
 *
 * @param {import('discord.js').Interaction} interaction
 * @param {string} content
 */
async function safeReply(interaction, content) {
    if (!interaction.isRepliable()) return;

    try {
        if (interaction.replied) {
            await interaction.followUp({ content, flags: MessageFlags.Ephemeral });
        } else if (interaction.deferred) {
            await interaction.editReply({ content, components: [] });
        } else {
            await interaction.reply({ content, flags: MessageFlags.Ephemeral });
        }
    } catch (err) {
        console.error('Could not report an error to the user:', err);
    }
}

module.exports = { safeReply };
