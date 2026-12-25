'use strict';

const BASE_URL = 'https://openlibrary.org';
const TIMEOUT_MS = 10_000;

/** @param {string} url */
async function getJson(url) {
    const res = await fetch(url, {
        headers: { 'User-Agent': 'bookclub-discord-bot' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`Open Library answered ${res.status} for ${url}`);
    return res.json();
}

/**
 * Looks up a book's cover and description. Best effort: a missing book or an
 * Open Library outage must not stop someone from suggesting it.
 *
 * @param {string} title
 * @param {string} author
 * @returns {Promise<{ found: boolean, image: string | null, description: string | null }>}
 */
async function findBook(title, author) {
    const result = { found: false, image: null, description: null };

    try {
        // `fields` is required: Open Library only returns a small default set.
        const query = new URLSearchParams({ title, author: author.replaceAll('.', ''), fields: 'key,cover_i', limit: '1' });
        const { docs } = await getJson(`${BASE_URL}/search.json?${query}`);
        const doc = docs?.[0];
        if (!doc) return result;

        result.found = true;
        if (doc.cover_i > 0) {
            result.image = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
        }
        if (/^\/works\/OL\d+W$/.test(doc.key)) {
            const work = await getJson(`${BASE_URL}${doc.key}.json`);
            // Either a plain string or { type, value }
            result.description = work.description?.value ?? work.description ?? null;
        }
    } catch (err) {
        console.error('Open Library lookup failed:', err);
    }

    return result;
}

module.exports = { findBook };
