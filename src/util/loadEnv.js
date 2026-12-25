'use strict';

/**
 * Loads .env.<NODE_ENV> into process.env. Variables that are already set win, and
 * the file may be missing, so a host can also provide the settings itself.
 *
 * @param {string[]} required settings to stop without
 */
function loadEnv(required) {
    const file = `.env.${process.env.NODE_ENV}`;
    try {
        process.loadEnvFile(file);
    } catch (err) {
        if (err.code !== 'ENOENT') throw err;
    }

    const missing = required.filter(name => !process.env[name]);
    if (missing.length > 0) {
        console.error(`Missing settings: ${missing.join(', ')}. Add them to ${file} as NAME=value lines.`);
        process.exit(1);
    }
}

module.exports = { loadEnv };
