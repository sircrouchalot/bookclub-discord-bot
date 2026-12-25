'use strict';

// Discord limits
const MAX_EMBED_TITLE = 256;
const MAX_EMBED_DESCRIPTION = 4096;
const MAX_SELECT_LABEL = 100;

/**
 * @param {string} text
 * @param {number} max
 */
function truncate(text, max) {
    return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/**
 * Returns the URL if it is safe to hand to an embed, otherwise null (which
 * embeds accept as "no URL"). Rows saved before input was validated can hold
 * anything, and an invalid URL makes the embed builder throw.
 *
 * @param {string | null | undefined} url
 */
function webUrlOrNull(url) {
    if (!url || !URL.canParse(url)) return null;
    return ['https:', 'http:'].includes(new URL(url).protocol) ? url : null;
}

module.exports = { MAX_EMBED_TITLE, MAX_EMBED_DESCRIPTION, MAX_SELECT_LABEL, truncate, webUrlOrNull };
