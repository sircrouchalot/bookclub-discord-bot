'use strict';

const { SlashCommandBuilder, InteractionContextType, MessageFlags } = require('discord.js');
const { StringSelectMenuBuilder, ActionRowBuilder } = require('discord.js');
const Botms = require("../../data/models/Botms.js");

module.exports = {
	data: new SlashCommandBuilder()
		.setName('getbotm')
		.setDescription('Provides information about the current book of the month.')
		.setContexts(InteractionContextType.Guild)
		// .addStringOption(option =>
		// 	option.setName('month')
		// 		.setDescription('Type in which month you need the book for (mm/yyyy).')
		// ),
		,
	/** @param {import('discord.js').ChatInputCommandInteraction} interaction */
	async execute(interaction) {
		// Grab Months from db
		const monthList = await Botms.findAll({
			attributes: ['month_string', 'date'],
			where: {
				guild_id: interaction.guild.id,
				
			},
			order: [['date', 'DESC']]
		})

		const monthSelect = [];

		if ((monthList) && Object.keys(monthList).length > 0) {
			for (const entry of monthList) {
				monthSelect.push({
					label: `${entry.month_string}`,
					value: `${entry.month_string}//${entry.date}`
				})
			}
		} else {
			return await interaction.reply({
				content: "There are no Books chosen. Please vote and select a Book of the Month and try again.",
				flags: MessageFlags.Ephemeral
			})
		}

		// Choose month from list of months in database
		const monthDrop = new ActionRowBuilder().addComponents(
			new StringSelectMenuBuilder()
			.setCustomId('botmMonthSelect')
			.setPlaceholder('Select Month')
			.addOptions(monthSelect),
		);

		await interaction.reply({
			content: "",
			components: [monthDrop],
			flags: MessageFlags.Ephemeral
		});
	},
};
