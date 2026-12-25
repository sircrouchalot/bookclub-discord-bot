'use strict';

// Brings the database up to date: `npm run migrate` (production) or `npm run migrate:dev`.
// Back the database up first.
require('./util/loadEnv.js').loadEnv(['DB_NAME', 'DB_USER']);

const db = require('./data/config/database.js');
const { runMigrations } = require('./data/migrator.js');

for (const model of ['Books', 'Botms', 'Votes', 'Ratings', 'MonthLocks', 'Guilds']) {
    require(`./data/models/${model}.js`);
}

async function migrate() {
    await db.authenticate();
    // Existing tables first; sync() then creates any that are missing.
    await runMigrations();
    await db.sync();
    console.log('Database is up to date.');
}

migrate()
    .catch(err => {
        console.error(err);
        process.exitCode = 1;
    })
    .finally(() => db.close());
