'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { Collection } = require('discord.js');

const COMMANDS_DIR = path.join(__dirname, '..', 'commands');

/** Loads every command file under src/commands, by command name. */
function loadCommands() {
    const commands = new Collection();

    for (const folder of fs.readdirSync(COMMANDS_DIR)) {
        const folderPath = path.join(COMMANDS_DIR, folder);
        for (const file of fs.readdirSync(folderPath).filter(name => name.endsWith('.js'))) {
            const command = require(path.join(folderPath, file));
            commands.set(command.data.name, command);
        }
    }
    return commands;
}

module.exports = { loadCommands };
