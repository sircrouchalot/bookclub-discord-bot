'use strict';

const { SlashCommandBuilder, ActionRowBuilder, ChannelSelectMenuBuilder, ChannelType, InteractionContextType, MessageFlags } = require('discord.js');

module.exports = {
    data: new SlashCommandBuilder()
        .setName('setbotmchannel')
        .setDescription('Admin can set the channel where Book of the Month announcements are made')
        .setDefaultMemberPermissions(0)
        .setContexts(InteractionContextType.Guild),
    /** @param {import('discord.js').ChatInputCommandInteraction} interaction */
    async execute(interaction) {
        const channelDrop = new ActionRowBuilder().addComponents(
            new ChannelSelectMenuBuilder()
                .setCustomId('botmChannelSelect')
                .setPlaceholder('Select Channel')
                .setChannelTypes(ChannelType.GuildText),
        );

        await interaction.reply({
            content: "",
            components: [channelDrop],
            flags: MessageFlags.Ephemeral
        });
    }
}
