'use strict';

const { SlashCommandBuilder, InteractionContextType } = require('discord.js');
const { ModalBuilder, LabelBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { LIMITS } = require('../../services/suggestionInput.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('suggest')
        .setDescription('Brings up dialog box to suggest a book')
        .setContexts(InteractionContextType.Guild),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const modal = new ModalBuilder()
            .setCustomId('suggestBookModal')
            .setTitle('Suggest A Book');

        const monthInput = new TextInputBuilder()
            .setCustomId('monthInput')
            .setMaxLength(LIMITS.month)
            .setRequired(true)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('mm/yyyy');

        const titleInput = new TextInputBuilder()
            .setCustomId('titleInput')
            .setMaxLength(LIMITS.title)
            .setRequired(true)
            .setStyle(TextInputStyle.Short);

        const authorInput = new TextInputBuilder()
            .setCustomId('authorInput')
            .setMaxLength(LIMITS.author)
            .setRequired(true)
            .setStyle(TextInputStyle.Short);

        const pageCount = new TextInputBuilder()
            .setCustomId('pageInput')
            .setMaxLength(LIMITS.pages)
            .setRequired(true)
            .setStyle(TextInputStyle.Short);

        const goodreadsInput = new TextInputBuilder()
            .setCustomId('grInput')
            .setMaxLength(LIMITS.url)
            .setRequired(true)
            .setStyle(TextInputStyle.Short);

        modal.addLabelComponents(
            new LabelBuilder().setLabel('Which Month is this book for?').setTextInputComponent(monthInput),
            new LabelBuilder().setLabel('Book Title').setTextInputComponent(titleInput),
            new LabelBuilder().setLabel('Author').setTextInputComponent(authorInput),
            new LabelBuilder().setLabel('# of Pages').setTextInputComponent(pageCount),
            new LabelBuilder().setLabel('Goodreads URL').setTextInputComponent(goodreadsInput),
        );

        await interaction.showModal(modal);
    }

}

