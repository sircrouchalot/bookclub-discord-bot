'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DataTypes, QueryTypes } = require('sequelize');

const sequelize = require('./config/database.js');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'migrations');
const TABLE = 'schema_migrations';

/** Names of the migrations that have not run on this database, oldest first. */
async function pendingMigrations() {
    await sequelize.getQueryInterface().createTable(TABLE, {
        name: { type: DataTypes.STRING, primaryKey: true, allowNull: false },
        applied_at: { type: DataTypes.DATE, allowNull: false, defaultValue: sequelize.literal('CURRENT_TIMESTAMP') },
    });
    const applied = await sequelize.query(`SELECT name FROM ${TABLE}`, { type: QueryTypes.SELECT });
    const done = new Set(applied.map(row => row.name));

    return fs.readdirSync(MIGRATIONS_DIR)
        .filter(file => file.endsWith('.js') && !done.has(file))
        .sort();
}

/**
 * Runs every pending migration. MySQL can't roll back schema changes, so each
 * migration must be safe to run again if it stopped halfway.
 */
async function runMigrations() {
    for (const name of await pendingMigrations()) {
        console.log(`Running migration ${name}...`);
        await require(path.join(MIGRATIONS_DIR, name)).up({ sequelize, queryInterface: sequelize.getQueryInterface() });
        await sequelize.query(`INSERT INTO ${TABLE} (name) VALUES (?)`, { replacements: [name] });
    }
}

module.exports = { pendingMigrations, runMigrations };
