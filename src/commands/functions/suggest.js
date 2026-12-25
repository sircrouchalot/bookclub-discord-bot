'use strict';

const { SlashCommandBuilder } = require('discord.js');
const { ModalBuilder, ActionRowBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { LIMITS } = require('../../services/suggestionInput.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('suggest')
        .setDescription('Brings up dialog box to suggest a book')
        .setDMPermission(false),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const modal = new ModalBuilder()
            .setCustomId('suggestBookModal')
            .setTitle('Suggest A Book');

        // Add components of Modal

        // Create the text input components
        const monthInput = new TextInputBuilder()
            .setCustomId('monthInput')
            .setMaxLength(LIMITS.month)
            .setRequired(true)
            .setLabel('Which Month is this book for?')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('mm/yyyy');

        const titleInput = new TextInputBuilder()
            .setCustomId('titleInput')
            .setMaxLength(LIMITS.title)
            .setRequired(true)
            .setLabel('Book Title')
            .setStyle(TextInputStyle.Short);

        const authorInput = new TextInputBuilder()
            .setCustomId('authorInput')
            .setMaxLength(LIMITS.author)
            .setRequired(true)
            .setLabel('Author')
            .setStyle(TextInputStyle.Short);

        const pageCount = new TextInputBuilder()
            .setCustomId('pageInput')
            .setMaxLength(LIMITS.pages)
            .setRequired(true)
            .setLabel('# of Pages')
            .setStyle(TextInputStyle.Short);

        const goodreadsInput = new TextInputBuilder()
            .setCustomId('grInput')
            .setMaxLength(LIMITS.url)
            .setRequired(true)
            .setLabel('Goodreads URL')
            .setStyle(TextInputStyle.Short);

        // Action Rows
        const monthActionRow = new ActionRowBuilder().addComponents(monthInput);
        const titleActionRow = new ActionRowBuilder().addComponents(titleInput);
        const authorActionRow = new ActionRowBuilder().addComponents(authorInput);
        const pageCountActionRow = new ActionRowBuilder().addComponents(pageCount);
        const goodreadsActionRow = new ActionRowBuilder().addComponents(goodreadsInput);

        // Add Inputs to Modal
        modal.addComponents(monthActionRow, titleActionRow, authorActionRow, pageCountActionRow, goodreadsActionRow);

        await interaction.showModal(modal);
    }

}

