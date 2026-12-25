'use strict';

// Tells Discord which commands the bot has: `npm run deploy:commands` (production)
// or `npm run deploy:commands:dev`. Run it whenever a command is added, removed or
// its options or description change. It replaces the whole list.
require('./util/loadEnv.js').loadEnv(['DISCORD_TOKEN', 'CLIENT_ID']);

const { REST, Routes } = require('discord.js');
const { loadCommands } = require('./util/loadCommands.js');

const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;

async function deployCommands() {
    const body = loadCommands().map(command => command.data.toJSON());
    // With GUILD_ID set, the commands only appear in that server
    const route = GUILD_ID
        ? Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID)
        : Routes.applicationCommands(CLIENT_ID);

    const registered = await new REST().setToken(DISCORD_TOKEN).put(route, { body });
    console.log(`Registered ${registered.length} commands ${GUILD_ID ? `in server ${GUILD_ID}` : 'in every server'}.`);
}

deployCommands().catch(err => {
    console.error(err);
    process.exitCode = 1;
});
