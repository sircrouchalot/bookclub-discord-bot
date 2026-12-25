'use strict';

const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require('discord.js');

module.exports = {
	data: new SlashCommandBuilder()
		.setName('genre')
		.setDescription('Provides information about the current genre.')
		.setContexts(InteractionContextType.Guild),
	/** @param {import('discord.js').ChatInputCommandInteraction} interaction */
	async execute(interaction) {
		// interaction.guild is the object representing the Guild in which the command was run
		await interaction.reply({
			content: `This month's genre has not been set.`,
			flags: MessageFlags.Ephemeral
		});
	},
};
