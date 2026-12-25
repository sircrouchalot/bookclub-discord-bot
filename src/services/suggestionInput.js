'use strict';

const { parseMonth } = require('./months.js');

// Kept low enough that "<title> by <author>" always fits in an embed title.
const LIMITS = { month: 7, title: 120, author: 80, pages: 5, url: 255 };

/** @param {string} input */
function isGoodreadsUrl(input) {
    if (!URL.canParse(input)) return false;
    const { protocol, hostname } = new URL(input);
    return protocol === 'https:' && (hostname === 'goodreads.com' || hostname.endsWith('.goodreads.com'));
}

/**
 * Checks what the user typed in the /suggest dialog.
 *
 * @param {{ month: string, title: string, author: string, pages: string, url: string }} raw
 * @returns {{ error: string } | { error: null, value: { date: string, title: string, author: string, pages: number, url: string } }}
 */
function validateSuggestion(raw) {
    const date = parseMonth(raw.month);
    const title = raw.title.trim();
    const author = raw.author.trim();
    const pages = Number(raw.pages.trim());
    const url = raw.url.trim();

    if (!date) {
        return { error: 'Date is in wrong format. Please use mm/yyyy format.' };
    }
    if (!title || title.length > LIMITS.title) {
        return { error: `The title must be between 1 and ${LIMITS.title} characters.` };
    }
    if (!author || author.length > LIMITS.author) {
        return { error: `The author must be between 1 and ${LIMITS.author} characters.` };
    }
    if (!Number.isInteger(pages) || pages < 1 || pages > 99999) {
        return { error: 'The number of pages must be a whole number, like 350.' };
    }
    if (url.length > LIMITS.url || !isGoodreadsUrl(url)) {
        return { error: 'That is not a Goodreads link. It should start with "https://www.goodreads.com/".' };
    }

    return { error: null, value: { date, title, author, pages, url } };
}

module.exports = { LIMITS, validateSuggestion };
