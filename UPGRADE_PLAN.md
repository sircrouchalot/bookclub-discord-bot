# Bookclub Discord Bot — Modernization & Upgrade Plan

| | |
|---|---|
| **Audited commit** | `885bcec` (2023-07-23, "updated to use user ids and displayNames + /rate"), full history (73 commits) |
| **Audit date** | 2026-12-17; **second review 2026-12-25** (see §1.1) |
| **Scope** | `package.json`, `.gitignore`, all of `src/` (≈2,380 lines; 1,510 of them in `src/index.js`) |
| **Constraint** | No code edited. This document is the only change. |

## How this audit was done (and how sure each claim is)

- Every source file was read in full. Line numbers below refer to commit `885bcec`.
- **Dependency versions** come from the npm registry (queried 2026-12-17).
- **Vulnerabilities** come from `npm audit` on two lockfiles generated in a scratch directory. `package-lock.json` is gitignored, so the deployed host may be on either:
  - **"latest-in-range"**: what `npm install` resolves today from the `^` ranges.
  - **"floor"**: the exact minimum versions named in `package.json`. This approximates a host that last ran `npm install` in mid-2023.
- **discord.js deprecations** were checked against the published `discord.js@14.28.1` typings and source, and `@discordjs/builders@1.15.0`, not from memory.
- **Node.js support dates** come from `nodejs/Release/schedule.json`.
- **Secrets in git history** were checked by scanning every commit; secret values were never printed.
- Claims marked **(unverified)** are from my own knowledge and were not checked against a primary source in this audit; confirm them before acting.

Severity scale: **Critical** = exploitable or data-corrupting now · **High** = crashes the bot or gives wrong results in normal use · **Medium** = breaks at scale or on edge cases · **Low** = hygiene.

---

## 1. Executive summary

The bot is a typical first discord.js v14 project that grew organically. Almost all the logic lives in one 1,510-line `src/index.js` with 11 separate `InteractionCreate` listeners. The most important findings, in order:

1. **Any server member can crash the bot process.** None of the component/modal listeners catch errors, and several common paths throw. One example: a suggester who has since left the server makes `getDisplayName` dereference `undefined`. On Node ≥ 15, an unhandled rejection from an async event listener ends the process. Admins' `/choosebotm` crashes it every time (`src/index.js:365` references an undeclared variable).
2. **Known-critical dependency vulnerabilities on any host installed in 2023.** At the floor versions, `mysql2` has RCE and code-injection advisories (fixed in ≥ 3.9.8). `undici` 5.x stays vulnerable even at latest-in-range (fixes need ≥ 6.24). Because the lockfile is gitignored, nobody can tell which versions production runs.
3. **Shared mutable state across guilds and admins.** `globalVoteResults` (`src/index.js:45`) is one module-level variable. Two admins viewing results at the same time, or a restart between "view" and "Publish", can publish the wrong month or crash.
4. **Multi-guild data isolation is broken.** Raw SQL in `vote.js`/`chooseBotm.js` is not scoped by guild and hard-codes the schema name. `Botms.date` and `Botms.month_string` are *globally* unique, so only one guild can ever have a March 2024 book of the month.
5. **Ballot integrity.** Votes are keyed on `user.tag`, which is now just the mutable username (verified in `discord.js` `User#tag`). Ratings have no per-user limit at all: anyone can run `/rate` repeatedly to move the average.
6. **Hard Discord limits already reached, or close.** Every "pick a month" menu fails once a guild has more than 25 months of history (builders cap select options at 25). If the bot has run since mid-2023, at least `/getsuggestions` has likely hit this.
7. **Deprecated discord.js APIs** (`ephemeral`, `fetchReply`, `setDMPermission`) are used throughout. They warn today and are slated for removal in v15. v15 is still `dev`-tagged on npm, so there is time.
8. **10 of 18 declared dependencies are unused or obsolete.** This includes a squat-style `https` npm package, an unpinned GitHub `erlpack` dependency that discord.js v14 no longer uses, and `sqlite3` (native build, carries the critical `tar` advisory chain) although the dialect is MySQL.

### 1.1 Second review (2026-12-25): what changed

The first pass was mostly reading. This pass **ran the unmodified `src/index.js`** against a throwaway MySQL 8.0 with real discord.js 14.28.1 objects, stubbing only HTTP. A normal 3-book publish worked end to end as the control. Items marked **[ran]** were reproduced that way. Previously "unverified" claims were checked against `discord/discord-api-docs` @ `391bea7` and `internetarchive/openlibrary` @ `f4ed280`.

**New, and more urgent than most of the original list:**
- **`/suggest` very likely fails for every book today** (B21): Open Library no longer returns the field it depends on.
- **Any member can sabotage a vote or a publish** with a malformed suggestion (S16), and can get a mass mention into the public results announcement (S17).
- **Do not deploy the Phase 0 lockfile while a vote is open** (B22): it changes how existing ballots are matched to people.

**Corrected in place:** B3, B7, B9–B12, B15, S6, S10–S12, S14, A1, A3, A6, §2.4, tasks 0.3, 1.1, 1.4, 1.9, 1.11–1.14, 2.3, 2.4, 2.7, the Phase 1 exit criteria, §4 and Appendix A. Tasks 1.9, 1.12 and 2.7 as first written would have caused new bugs.

**Good news, verified:** the `.env` file committed in `78c464e` was **0 bytes**, and the committed `database_dev.js` held only placeholder SQLite credentials. No token rotation is needed on account of git history.

---

## 2. Findings inventory

IDs are referenced from the phased plan in §3.

### 2.1 Security

| ID | Sev. | Location | Finding |
|---|---|---|---|
| S1 | **Critical** | `package.json:26` (`mysql2 ^3.2.0`) | At floor version: GHSA-fpw7-j2hg-69v5 (RCE via `readCodeFor`, <3.9.4), GHSA-4rch-2fh8-94vw (code injection, <3.9.7), GHSA-pmh2-wpjm-fj45 (prototype pollution, <3.9.8), GHSA-mqr2-w7wj-jjgr (cache poisoning). Latest is 3.27.0. Exposure depends on what is installed on the host (unknown, see S3). |
| S2 | **High** | `package.json:30` (`undici ^5.21.0`), `src/index.js:21,149,168` | Still vulnerable at latest-in-range: GHSA-2mjp-6q6p-2qxm (request smuggling, <6.24), GHSA-g9mf-h72j-4rw9 (decompression resource exhaustion, <6.23), GHSA-vrm6-8vpv-qv8q, GHSA-v9p9-hfj2-hcw8. At the floor version, also cross-origin header leaks (GHSA-wqq4-5wpv-mx2g, GHSA-m4v8-wqvr-p9f7) and GHSA-c76h-2ccp-4975. Node's built-in `fetch` makes this dependency unnecessary. |
| S3 | **High** | `.gitignore` (line `package-lock.json`) | The lockfile is ignored, so builds are not reproducible and the deployed dependency tree can't be audited. |
| S4 | **High** | `src/index.js` (all listeners at 398–1481) | Denial of service: any member can crash the process (see B1–B6). No handler-level `try/catch` outside the slash-command dispatcher, no `process.on('unhandledRejection')`. |
| S5 | **High** | `src/index.js:737,748,758,846,948,1053`, `src/data/models/Votes.js:24` | Votes are keyed on `interaction.user.tag`. In discord.js 14.28, `User#tag` returns the bare `username` for migrated accounts (`src/structures/User.js:327–333`). Usernames are mutable, so a rename lets someone vote again. No DB unique constraint on (guild, month, user), and find-then-create (732–762) can race into duplicates. |
| S6 | **High** | `src/index.js:1448–1480` | `/rate` has no per-user record: any user can rate unlimited times to move `avg_rating`. The star menu is also left in place after rating (the `update` at 1474 omits `components: []`), so one `/rate` allows unlimited ratings: 5 picks by one user gave `num_ratings = 5` **[ran]**. The read-modify-write (1462–1471) also races, and `Botms.findOne` filters by `book_uid` only, not `guild_id`. |
| S7 | **High** | `src/commands/functions/vote.js:13`, `src/commands/functions/chooseBotm.js:14`, `src/data/models/Botms.js:18,23` | Tenant isolation. The raw SQL lists months from **all guilds'** books (leaks other servers' month list) and excludes months that **any** guild has chosen. It hard-codes the `bookclub_database` schema, so it breaks if `DB_NAME` differs (e.g. in the test env). `unique: true` on `Botms.date`/`month_string` is global, not per-guild. |
| S8 | **Medium** | `src/index.js:45,1127,1223,1246,1252` | `globalVoteResults` is process-wide state shared across guilds and admins. Concurrent use or a restart publishes the wrong month or throws `TypeError`. |
| S9 | **Medium** | `package.json:18,22,23,27,29,31,32` | Supply-chain surface: `erlpack` is pulled from `github:discord/erlpack` with no commit pin. `https@1.0.0` is a placeholder package on npm, never loaded because Node's core `https` takes precedence, but still installed. `discord-modals` is **marked deprecated on npm** ("Package no longer supported"). The latest-in-range audit also flags: `sqlite3` → `node-gyp`/`tar` (Critical: GHSA-34x7-hfp2-rc4v, GHSA-8qq5-rm4j-mr97 …); `image-size` (DoS: GHSA-5p2g-fcmc-qvqq, GHSA-w3rx-r6r6-pgpr); `uuid` (GHSA-w5hq-g745-h8pq). **None of these packages are `require`d by the code**. |
| S10 | **Medium** | `src/index.js:28–35` | Requests the privileged intents `MessageContent` and `GuildPresences`, which nothing uses (the bot is interaction-only). `GuildMembers` is used only to warm the member cache for `getDisplayName`. Least privilege says drop all three, **but only after B2 is fixed**: without `GUILD_PRESENCES`, Discord sends only the bot and members in voice at startup (`gateway-events.mdx:768`), so today's cache-only `getDisplayName` would then fail for almost everyone (see 1.11). |
| S11 | **High** | `src/index.js:647`, `src/commands/functions/suggest.js:17–46` | Weak input validation, which is the root cause of S16 and S17. The Goodreads check is `includes("https://")`, which accepts any host and any position. No `setMaxLength` on modal inputs (DB columns are `VARCHAR(255)`). Month accepts `13/2024` → `"undefined, 2024"` and date `2024-13-01` (`src/index.js:120–136,664`). Pages are not checked to be numeric. |
| S12 | **High** | client constructor `src/index.js:28–35`, `src/index.js:1364–1369` | No `allowedMentions` default. *Correction:* the first version called this limited because replies are ephemeral. That holds for interaction replies, where Discord parses only user mentions by default, but not for `channel.send`, where **all** mention types are parsed (`message.mdx:770–789`). The results announcement is a `channel.send` containing user-influenced text: see S17. |
| S13 | **Low** | `src/index.js:166` | Plain-HTTP request to `http://openlibrary.org/api/volumes/brief/…`. Use HTTPS. |
| S14 | **Info** | `src/index.js:398–422,1203–1381` | Admin component handlers rely on the command's `setDefaultMemberPermissions(0)`. *Correction:* a `ManageGuild` re-check was recommended here, but it adds little (the menus and buttons are on ephemeral messages only the permitted invoker can see) and would break servers that deliberately grant the command to a role without `ManageGuild`. Not recommended. |
| S15 | **Low** | git history (`78c464e`, `57b087b`) | `.env` (empty), `database_dev.js` (placeholder creds) and a dev SQLite file with one test `books` row were committed and later deleted. **No secret is exposed.** A history rewrite is optional and not recommended for a public repo with forks. |
| S16 | **High** | `src/index.js:647,664–692` (entry); `799`, `1347`, `593` (failure) | **Stored denial of service by any member [ran].** `/suggest` saves the row *before* building the embed that would reject it. (a) A malformed URL that passes the `includes` check makes publishing crash at 1347 **after** `Botms.create` commits: no announcement goes out, and a retry is refused as "already picked". `/getbotm` then uses the same unguarded `setURL` (593). (b) A title/author pair over 100 characters crashes the vote menu at 799 whenever anyone opens that month, so nobody can vote for it. |
| S17 | **High** | `src/index.js:120–136` → `1366` | **Mention injection into the public announcement [ran].** The month field's year part is never validated, and a crafted value survives both `dateToString` and the database's date parsing. It is stored in `month_string` and interpolated into the announcement `content`, which is sent with no `allowedMentions`. The bot needs *Mention Everyone* for its own `@here`, so the injected mention would be honoured. It needs an admin to publish that month. Fix with 1.11 **and** 1.12. (Payload deliberately omitted: this repo is public.) |
| S18 | **Low** | `src/data/config/database.js:10–26` | No TLS option for MySQL. Irrelevant if the DB is on the same host; if `DB_HOST` is remote, queries and results travel unencrypted. Add `dialectOptions.ssl` in that case. |
| S19 | **Low** | `.gitignore:72–74` | Only `.env`, `.env.test` and `.env.prod` are ignored, but the bot loads `.env.${NODE_ENV}`. Any other value (e.g. `.env.dev`) would be committed. Use `.env*` plus `!.env.example`. |

### 2.2 Correctness bugs (crashes or wrong results)

| ID | Sev. | Location | Finding |
|---|---|---|---|
| B1 | **High** | `src/index.js:365` | `botmChannel_Id` is not declared in that scope; it is declared only as a `const` inside the button handler at 1205. Running `/choosebotm` throws `ReferenceError` → unhandled rejection → process exit. |
| B2 | **High** | `src/index.js:345–355` | `getDisplayName` does `guild.members.cache.get(id).nickname`. A member who left, or is just not cached, gives `TypeError`. Called from `/getsuggestions` (1189), `/getbotm` (603), the vote flow (778, 880, 985) and publish (1330, 1345, 1355, 1359). Any member can trigger it. Rows from before `885bcec` may hold usernames rather than IDs **(unverified: depends on whether data was migrated)**. |
| B3 | **High** | `src/index.js:1354,1358` | `if (i = 1)` / `if (i = 2)` are assignments, so both branches always run. With exactly 2 candidate books, `thirdPlace` is `undefined` → `TypeError` at 1359 **[ran]** **after** `Botms.create` (1315) has committed, so the BOTM is saved but never announced. |
| B4 | **High** | `src/index.js:579–608` | `/getbotm` reads from **`Books`** (`findOne` by date), not `Botms`. It shows an arbitrary *suggestion* for that month, not the chosen book. |
| B5 | **High** | `src/index.js:1205` | `(await getBotmChannel(...))[0].channel_id` throws when no channel is set, so the friendly error at 1370–1377 is dead code. It also runs for every button press in the bot, not just publish/cancel. |
| B6 | **High** | `src/index.js:697,1364,411,1474`; `src/commands/functions/suggest.js:58` | Un-awaited promises (`channel.send`, `interaction.update`, `showModal`). A missing *Send Messages* permission in the channel gives an unhandled rejection → crash. |
| B7 | **Low** | `src/commands/info/getSuggestions.js:7–10` | No `setDMPermission(false)`/contexts, so `/getsuggestions` appears in DMs when registered globally, where `interaction.guild` is `null`. *Correction:* this was rated High as a crash. The slash dispatcher's try/catch (378–392) handles it, and the user just sees a generic error **[ran]**. |
| B8 | **Medium** | `src/index.js:121,160,172,316,634,662` | Implicit globals in sloppy mode: `wMonths`, `entry`, `id`, `title_split`, `imgDescObject`. `entry` and `imgDescObject` are shared across concurrent `/suggest` submissions over `await` boundaries, so one user's embed can show another's description (662 → 684). The inner `for (entry in records)` (172) also reuses the outer loop variable (160). |
| B9 | **High** | `src/commands/*` (all month pickers), `src/commands/functions/setBotmChannel.js:23–37`, `src/index.js:463–466,788–791` | Discord limits (verified in `@discordjs/builders` 1.15.0, `dist/index.js:545,555`): at most **25** select options, labels/values at most **100** chars. The >25-month case gives a generic error, not a crash **[ran]**; the long-label case crashes (S16). Breaks once there are >25 months of history or >25 text channels in a server, or when `${title} by ${author}` is over 100 characters. |
| B10 | **Medium** | `src/commands/functions/rate.js:27–40`, `src/commands/functions/voteResults.js:27–61` | Empty option lists are sent to Discord, which rejects them (minimum 1 option) **(still unverified: the docs state only "max 25")**. If so, the user sees a generic error, not a crash. The friendly early-return is commented out. |
| B11 | **Medium** | `src/index.js:1170–1198,1113–1161` | `/getsuggestions` and `/voteresults` build one `content` string with no length cap. Discord's 2,000-character limit (`message.mdx:1122`) is exceeded by 20 ordinary suggestions, which crashes the bot at 1195 **[ran]**. |
| B12 | **Medium** | `src/index.js:709–1163,1116` | No `deferUpdate()` before multi-query work. Discord's 3-second interaction deadline (`receiving-and-responding.mdx:352`) can be missed under DB latency, especially since `/voteresults` first upserts every channel (1116). |
| B13 | **Medium** | `src/index.js:399` | `setGuildChannels` runs **un-awaited on every interaction of any kind**: N upserts per click, unhandled rejection on failure. The `JSON.parse(JSON.stringify(guild.channels)).guild.channels` trick (311–313) depends on the manager's private serialization. |
| B14 | **Medium** | `src/index.js:273–275,1259–1266` | Ties are broken by `Array.prototype.sort` order, i.e. by DB row order. There is no documented tie-break rule, and the admin is not told about the tie. |
| B15 | **Medium** | `src/index.js:146–199` | `getBookDetails` returns `undefined` when `docs` is missing (153–155), so `imgDescObject.image` throws (674). It probes **each** ISBN twice (162–163) and serially. Each ISBN cover URL costs a server-side lookup, and covers are rate-limited (§4). |
| B16 | **Low** | `src/index.js:397,405` | The old BOTM channel flag is never cleared (the TODO acknowledges this), so `[0]` at 1205 picks an arbitrary flagged channel. |
| B17 | **Low** | `src/index.js:1324` | `Botms.submitted_by` stores the **admin who published**, not the suggester. This conflicts with `Books.submitted_by`. |
| B18 | **Low** | `src/index.js:702` | The error message tells users to run `/manualSuggest`, which doesn't exist. |
| B19 | **Low** | `package.json:9` | `start:prod` is `env NODE_ENV=prod ./src/index.js`, which is missing `node`, so the script fails. `"main": "index.js"` (line 5) points to a non-existent file. |
| B20 | **Low** | `src/index.js:424–576` | Obsolete `/choosebotm` flow: `selectBotm` is undefined in the else branch (482–486), `book.length` is checked on a model instance (522), `books[book].month` doesn't exist (447), and an embed is built and never sent (554–565). It is unreachable because of B1. |
| B21 | **High** | `src/index.js:156,195–197,656` | **`/suggest` depends on `docs[0].isbn`, which Open Library's `search.json` no longer returns by default.** When `fields` is omitted, the endpoint uses `default_fetched_fields` (`openlibrary/plugins/worksearch/schemes/works.py:219–253`), which has no `isbn`. Every lookup therefore throws, nothing is saved, and the user is told to use `/manualSuggest`, which doesn't exist (B18) **[ran, with a stub shaped like that default]**. Read from their source; confirm with one live request, as openlibrary.org isn't reachable from the audit environment. Stopgap: add `&fields=key,title,author_name,cover_i,isbn,language` at 656. Real fix: 2.4, plus saving the suggestion even when no metadata is found. |
| B22 | **High** | `package-lock.json` (Phase 0) + `src/index.js:737–758` | **The Phase 0 lockfile is not behaviour-neutral for open votes.** Up to discord.js 14.11, `User#tag` returned `name#0` for migrated accounts; from 14.12 (released 2023-07-31, eight days after this repo's last code commit) it returns `name`. If production still runs ≤ 14.11, upgrading makes existing ballots unrecognisable: the same person gets a second ballot and both are counted **[ran]**. Ship 1.9 first, or deploy only when no vote is open. |
| B23 | **Medium** | `src/index.js:679–703` | A failed `/suggest` can still have saved the book: an Open Library description over 4,096 characters, a title + author over 256, or a bad URL throws *after* `Books.create`. The user is told to try again, creating duplicates (two attempts, two rows) **[ran]**. Validate and build the embed before saving. |
| B24 | **Medium** | `src/index.js:743–750,221` | Opening the vote menu creates an empty ballot, and the total counts every row. One real ballot plus one abandoned menu is reported as "2 total vote(s)" **[ran]**. Create the ballot on first choice, or count only non-empty ones. |
| B25 | **Medium** | `src/index.js:837–848` | Re-voting edits the old ballot one rank at a time. Changing only the first choice and stopping can leave the same book ranked first **and** second **[ran]**. Reset the ballot when a new first choice is made. |
| B26 | **Medium** | `src/index.js:380–393` | The slash dispatcher's `catch` sends an unguarded reply. If the original failure was an expired interaction (error 10062, i.e. past the 3-second deadline), that reply throws too and the process exits, even on `/ping` **[ran]**. |
| B27 | **Low** | `src/index.js:715–812` | Nothing re-checks that voting is still open, so a stale menu accepts votes after the book has been chosen **[ran]**. |

### 2.3 Deprecated / outdated APIs (verified against discord.js 14.28.1)

| ID | Location | Current usage | Replacement |
|---|---|---|---|
| A1 | 32 call sites across `src/index.js` and every file under `src/commands/` | `ephemeral: true` (`@deprecated Use flags instead`, typings `index.d.ts:7250,7265`) | `flags: MessageFlags.Ephemeral`. **Remove** it entirely from `interaction.update()` calls (`src/index.js:414,479,485,514,539,804,906,1011`), where it never had any effect. |
| A2 | `src/index.js:1160,1444` | `fetchReply: true` (`@deprecated … Use withResponse`) | Delete it (the return value is unused). |
| A3 | 10 command files (`.setDMPermission(false)`) | `@deprecated Use setContexts` (builders `index.d.ts:15637`) | `.setContexts(InteractionContextType.Guild)`; also add it to `getSuggestions.js` (B7). `contexts`, like `dm_permission`, applies **only to globally registered commands** (`application-commands.mdx:70`). |
| A4 | `src/index.js:1502` | `client.on("guildCreate", …)` string literal | `Events.GuildCreate`. (`Events.ClientReady` at 1484 already resolves to the new `'clientReady'` name, so no change is needed there.) |
| A5 | `src/index.js:348–353` | Hand-rolled nickname → username fallback | `GuildMember#displayName` (nickname → global display name → username) after `guild.members.fetch(id)`. Fall back to `<@id>` mention text when the member has left. |
| A6 | `src/index.js:28–35` | `MessageContent`, `GuildPresences`, `GuildMembers` intents | `[GatewayIntentBits.Guilds]` only. Interactions carry `interaction.member`. Fetching a single member over REST does not need the privileged intent: the docs require it for *List Guild Members* but not *Get Guild Member* (`guild.mdx:987–999`). |
| A7 | `src/index.js:80–101,1486,1506` | Commands re-registered (`PUT`) on every `ClientReady` **and** every `guildCreate` | A separate `src/deploy-commands.js` script, run on deploy. Global commands already apply to new guilds. |
| A8 | `src/commands/functions/setBotmChannel.js` + `src/data/models/Channels.js` + `src/index.js:309–329` | Mirrors every guild channel into MySQL to build a `StringSelectMenu` | `ChannelSelectMenuBuilder().setChannelTypes(ChannelType.GuildText)`, or a slash-command channel option (`addChannelOption`). No mirror table, no 25-channel limit. |
| A9 | `src/index.js:1494` | `sequelize.sync()` at startup as the schema mechanism; commented `sync({ force: true })` lines (1489–1493) are a data-loss footgun | Versioned migrations (Umzug or `sequelize-cli`). `sync()` without `alter` never changes existing tables, so the fixes to S7 and S5 can't ship without migrations anyway. |
| A10 | `src/index.js:1` | `dotenv` for env files | Node ≥ 20.6 `--env-file=.env.${env}` (or `process.loadEnvFile`), which drops the dependency. Alternatively upgrade to dotenv 18, but note **dotenv 17+ logs to stdout by default (unverified for 18)**. |
| A12 | `src/commands/functions/suggest.js` | *(Added in Phase 2.)* Modal built from `ActionRowBuilder` + `TextInputBuilder#setLabel` | `LabelBuilder` + `ModalBuilder#addLabelComponents`. Discord's component reference marks action rows with text inputs in modals as deprecated. |
| A11 | `src/index.js:2` | `EventEmitter.defaultMaxListeners = 15` global mutation | Not needed once there is one `InteractionCreate` listener (§3 Phase 3). |

### 2.4 Dependencies

| Package (spec in `package.json`) | Latest (2026-12-17) | Used by code? | Action |
|---|---|---|---|
| `discord.js ^14.8.0` | 14.29.0 (2026-12-23; v15 only on `dev` tag) | Yes | Pin `^14.29.0` (three core flows re-run on it without problems), but see B22 before deploying. Fix A1–A4. Track v15. |
| `sequelize ^6.30.0` | 6.37.8 | Yes | `^6.37.8`. Floor is affected by GHSA-6457-6jrx-69cr (JSON-column cast SQLi, ≤ 6.37.7). The app has no JSON columns, so it's not exploitable here, but upgrade anyway. Stay on v6; v7 (`@sequelize/core`) is a separate migration and out of scope. |
| `mysql2 ^3.2.0` | 3.27.0 | Indirectly (Sequelize dialect) | `^3.27.0` (S1). |
| `undici ^5.21.0` | 8.14.1 | Yes (`request`) | **Remove**; use global `fetch` (S2). |
| `probe-image-size ^7.2.3` | 7.5.0 | Yes | **Remove**. Use Open Library's `cover_i` + `?default=false` instead of probing image dimensions (§4). If kept, ≥ 7.4 (floor is affected by GHSA-gjj5-9665-rwrc, ≤ 7.3.0). |
| `dotenv ^16.0.3` | 18.0.10 | Yes | **Remove** (A10). |
| `bufferutil ^4.0.7` | 4.2.0 | Optional peer of `ws` | Remove (marginal benefit for a small bot) or bump to `^4.2.0`. |
| `zlib-sync ^0.1.8` | 0.1.10 | Optional, only used if gateway compression is enabled (`@discordjs/ws` 1.2.3 `dist/index.js:573`) | Remove; compression isn't configured. Native build. |
| `utf-8-validate ^6.0.3` | 6.1.0 | No: `ws` 8.23 uses Node's `buffer.isUtf8` when available (`ws/lib/validation.js:139`) | **Remove**. |
| `erlpack github:discord/erlpack` | — | No: zero references in discord.js 14.28 / `@discordjs/*` | **Remove** (S9). |
| `discord-modals ^1.3.9` | 1.3.9, **deprecated on npm** | No (v13-era; discord.js 14 has native modals) | **Remove**. |
| `sqlite3 ^5.1.6` | 6.0.1 | No (dialect is `mysql`; `storage` at `database.js:15` is ignored) | **Remove** (removes the `tar`/`node-gyp` critical chain). |
| `image-size ^1.0.2`, `buffer-image-size ^0.6.4`, `languagedetect ^2.0.0`, `uuid ^9.0.0`, `url ^0.11.0`, `https ^1.0.0` | — | No | **Remove all**. Sequelize generates UUIDV4 itself. `url`/`https` shadow Node core modules. |
| — (missing) | `nodemon` 3.1.14 | Used by `watch:dev`/`debug` scripts but not declared | Replace with `node --watch` (built into Node ≥ 18.11), or add as a devDependency. |
| **Runtime: Node** (unspecified) | 24 LTS "Krypton" (maintenance until 2028-04-30), 26 LTS "Lithium" (active) | — | Add `"engines": { "node": ">=24" }` and `.nvmrc` (`24`). Node 18 reached EOL on 2025-04-30 and Node 20 on 2026-04-30. |

After the cleanup, runtime dependencies go from 18 to **3**: `discord.js`, `sequelize`, `mysql2`. Audited on 2026-12-25, that set has **0 critical, 0 high and 2 moderate** findings. Both moderates are one issue: `uuid` 8.x inside `sequelize` (GHSA-w5hq-g745-h8pq), which affects v3/v5/v6 generation, while Sequelize only calls v1 and v4. No fix exists within Sequelize 6; accept and document it.

### 2.5 Code quality and framework patterns

| ID | Location | Observation | Recommendation |
|---|---|---|---|
| Q1 | `src/index.js` (whole file) | 11 `client.on(Events.InteractionCreate)` listeners each filter on `customId`. Every interaction runs through all of them, which is why `defaultMaxListeners` was raised. | One dispatcher. Slash commands → `client.commands`; components/modals → a `Map` keyed by a **customId prefix** (`vote:first:<voteUid>`, `results:publish:<date>`). Each command module exports its own `components` handlers. This is the pattern in the discord.js guide's command/event handler sections. |
| Q2 | `src/index.js:45,1127` | State kept in module variables between interactions | Encode state in `customId` (≤ 100 chars) or in the DB. Never in process memory (fixes S8 and survives restarts). |
| Q3 | `src/index.js:443–467,768–792,870–894,975–999` and 6 command files | The same "build options from rows" and "month picker" code is copy-pasted ~10 times. Each copy builds an unused `bookObject` and calls `getDisplayName` for nothing. | `src/ui/selects.js` → `buildMonthSelect(rows, customId)` and `buildBookSelect(books, customId)`, with truncation to 100 chars and pagination/autocomplete beyond 25. |
| Q4 | `src/index.js:815–1105` | Three near-identical vote-step handlers | One parametric handler: `rank ∈ {first, second, third}`, next-rank derived, excluded IDs taken from the stored ballot. |
| Q5 | `src/index.js:202–282` | `getVoteResults` returns `[monthString, totalCount, ...records]` and callers index `results[0]`, `results[1]`, `results[2..]` | Return `{ month, totalBallots, standings: [...] }`; keep it a **pure function** of `(books, ballots)` so it is unit-testable. |
| Q6 | everywhere | `for (const k in array)` over arrays; `await x.then(...)` mixed with `await`; `if (x) return true; else return false` | `for…of`/`.map`, plain `await`, `return count > 0`. ESLint `no-restricted-syntax` (ForIn), `prefer-const`, `no-undef` (catches B1 and B8 at lint time), `no-cond-assign` (catches B3), `require-await`, `@typescript-eslint/no-floating-promises` or `promise/catch-or-return` (catches B6). |
| Q7 | `src/data/models/Votes.js:28` | Ballot stored as a JSON string in `MEDIUMTEXT`, parsed in a loop | Normalize: `ballot_entries(ballot_id, book_uid, rank)` with `UNIQUE(ballot_id, rank)` and `UNIQUE(ballot_id, book_uid)`, plus `ballots(guild_id, month, user_id)` `UNIQUE`. Tallying becomes one `GROUP BY` query. |
| Q8 | `src/data/models/Books.js:46`, `src/data/models/ChannelRef.js`, `src/data/models/Guilds.js` | Dead column (`Books.votes`), dead model (`ChannelRef` is synced but never queried), and `Guilds` is written but only read nowhere | Remove `ChannelRef` and `Books.votes`. Repurpose `Guilds` to hold per-guild settings (`botm_channel_id`, timezone), replacing `Channels.botm_channel_flag`. |
| Q9 | Models | No associations; `Botms` duplicates all `Books` columns | `Botms` becomes `(guild_id, month, book_uid FK → books, chosen_by, chosen_at)` with `UNIQUE(guild_id, month)`; `belongsTo(Books)`. Ratings become `ratings(botm_id, user_id, stars)` with `UNIQUE(botm_id, user_id)`, and the average is computed, not stored (fixes S6). |
| Q10 | `src/index.js` (45 `console.log`/`console.error` calls) | Debug dumps of whole model instances and user tags (e.g. 677, 761, 1206) | A small logger (`pino`, or `console` with levels behind `LOG_LEVEL`). Log IDs, not objects. |
| Q11 | `src/data/config/database.js:13–25` | Hard-coded dialect, fixed `-05:00` offset (wrong half the year under DST), dead `storage` option | A `src/config.js` that reads and **validates** env vars once (fail fast on a missing `DISCORD_TOKEN`/`DB_*`). Use `timezone: '+00:00'` and store UTC; month keys are `DATEONLY` anyway. |
| Q12 | `src/index.js:1484–1511` | `client.login()` happens before the DB is authenticated/synced; `main()` isn't awaited; no graceful shutdown | Order: load config → `db.authenticate()` → run migrations → `client.login()`. Handle `SIGTERM`/`SIGINT` → `client.destroy()` + `sequelize.close()`. |
| Q13 | `src/commands/utility/*.js`, `src/commands/fun/ping.js`, `src/commands/info/genre.js` | Tutorial scaffolding (`/user`, `/server`, `/ping`) and a stub (`/genre` always says "not set") | Remove them, or implement `/genre` properly. Fewer registered commands is less user confusion. |
| Q14 | `src/index.js:564,599,690,1350` | Hard-coded maintainer name in embed footers; `**bold**` in footers (footers don't render markdown **(unverified)**); `:first_place:` shortcodes in embed titles (bot-sent shortcodes may render literally **(unverified)**, Unicode 🥇 is safe) | Centralize embed construction in `src/ui/embeds.js`; take the footer text from config. |
| Q15 | repo root | Empty `README.md`; no tests (`"test"` exits 1); no lint; no CI; mixed snake/camel naming; no type checking | See Phase 4. |

---

## 3. Phased plan

Each phase leaves the bot deployable. The phases are ordered by risk reduction per unit of effort. Effort is a rough guide for one developer: **S** < ½ day, **M** ½–2 days, **L** > 2 days.

### Phase 0: Safety net (no code change; see B22 before deploying) · S

Do this before touching any logic.

| # | Task | Files | Done when |
|---|---|---|---|
| 0.1 | **Back up the production MySQL database** (`mysqldump`). Phases 1 and 3 include schema migrations. | — | Dump stored off-host. |
| 0.2 | Record what production actually runs: `node -v`, `npm ls --depth=0` on the host. This settles whether S1 is live. | — | Versions noted in the PR description. |
| 0.3 | Stop ignoring the lockfile: delete the `package-lock.json` line from `.gitignore`, then commit `package-lock.json`. Use `npm ci --omit=dev` on deploy (skips ESLint and TypeScript). | `.gitignore`, `package-lock.json` (new) | `npm ci` reproduces the tree. |
| 0.4 | Fix scripts and metadata: `"main": "src/index.js"`; `"start": "node --env-file=.env.prod src/index.js"`; `"dev": "node --watch --env-file=.env.test src/index.js"`; `"private": true`; `"engines": {"node": ">=24"}`; add `.nvmrc` with `24`. (Keep `dotenv` until 2.3 if you prefer to change less at once.) | `package.json`, `.nvmrc` (new) | `npm start` boots (fixes B19). |
| 0.5 | Add ESLint (flat config) with `no-undef`, `no-cond-assign`, `no-implicit-globals`, `no-restricted-syntax: ForInStatement`, `prefer-const`, plus a floating-promise rule. Run it, **don't fix yet**, and save the report. It should mechanically surface B1, B3, B6 and B8. | `eslint.config.js` (new), `package.json` (`devDependencies`, `"lint"` script) | Report attached to the Phase 1 PR. |
| 0.6 | Add `'use strict';` to the top of every `.js` file under `src/`, or wait for 0.5 lint to pass first. Strict mode turns the B8 implicit globals into immediate `ReferenceError`s, so do it **together with** 1.4, not before. | all `src/**/*.js` | — |

#### Phase 0 status (2026-12-17, branch `claude/phase-0-safety-net`)

| # | Status | Notes |
|---|---|---|
| 0.1 | **Open: maintainer** | Needs access to the production database host. |
| 0.2 | **Open: maintainer** | Needs access to the production host. |
| 0.3 | Done | `package-lock.json` generated on Node 24.24.0 / npm 11 and committed. It resolves within the existing `^` ranges (e.g. `discord.js` 14.28.1, `mysql2` 3.27.0, `sequelize` 6.37.8, `undici` 5.29.0), so a host still on 2023 installs gets the `mysql2` RCE fixes by running `npm ci`. **Caution (added 2026-12-25): that also moves discord.js past 14.12, which affects open votes; see B22.** Also verified on Node 22 / npm 10, where the native packages do compile. The lockfile also pins `erlpack` to commit `2a4c0e8` (partly mitigating S9). Verified: a clean `npm ci` works without GitHub SSH keys, and `discord.js`, `sequelize` and `mysql2` load on Node 24. `npm audit` matched Appendix A's latest-in-range result on 2026-12-17 (on 2026-12-25 the same lockfile gives 12: 1 critical, 7 high, 2 moderate, 2 low); Phase 1.1 clears it. |
| 0.4 | Done, with a deviation | Scripts keep `dotenv` + `NODE_ENV` (no change to how env files load); `--env-file` moves to Phase 2.3. Existing script names are kept and fixed: `start:prod` now runs `node` (before, it failed with `Permission denied`). `npm start` is added as an alias. `nodemon`, which was never declared, is replaced by `node --watch`. `"private": true`, `"engines": {"node": ">=24"}` and `.nvmrc` are added. With npm 11, install scripts for the 5 native packages are **not run** unless approved (`npm install-scripts`). The bot doesn't load any of them, which is more reason to remove them in 1.1. |
| 0.5 | Done | `eslint.config.js` + `jsconfig.json` (for type-aware rules); `npm run lint`. `no-implicit-globals` was dropped because it doesn't apply to CommonJS modules; `no-undef` catches those assignments instead. **Baseline: 110 problems (65 errors, 45 warnings)**: `prefer-const` 45, `no-undef` 20, `no-unused-vars` 17, `no-restricted-syntax` (for…in) 16, `no-floating-promises` 5, `no-cond-assign` 2, `no-constant-condition` 2, `no-useless-assignment` 2, `no-empty` 1. It confirms B1 (`src/index.js:365`), B3 (1354, 1358), B8 (121, 160, 316, 634, 662) and part of B6 (399, 411, 1474, plus 1486/1511). **Known gap:** `no-floating-promises` can't see `src/index.js:697`, `src/index.js:1364` or `src/commands/functions/suggest.js:58`, because those objects are union-typed or untyped in plain JS. Add JSDoc parameter types (e.g. `/** @param {import('discord.js').ChatInputCommandInteraction} interaction */`) during Phase 1 so the rule covers them. `npm run lint` exits non-zero until Phase 1. |
| 0.6 | Deferred to 1.4 | As planned. |

### Phase 1: Stop the bleeding (security and crashes) · M

| # | Task | Findings | Files |
|---|---|---|---|
| 1.1 | **Dependency purge and security bump.** Remove `erlpack`, `https`, `url`, `discord-modals`, `sqlite3`, `image-size`, `buffer-image-size`, `languagedetect`, `uuid`, `utf-8-validate`, `zlib-sync`, `bufferutil`. Bump `discord.js@^14.29.0`, `sequelize@^6.37.8`, `mysql2@^3.27.0`. **Do 2.4 now, as part of this phase:** it fixes B21, and `undici` 5.x has high-severity advisories with no 5.x fix, so the acceptance test below cannot pass while it stays. **Acceptance: `npm audit` reports 0 critical/high.** | S1, S2, S9 | `package.json`, `package-lock.json` |
| 1.2 | **Process-level safety net.** `process.on('unhandledRejection', err => log.error(err))` and `client.on(Events.Error, …)` so one bad interaction can't kill the bot. This is a backstop, not a fix. | S4 | `src/index.js` (top) |
| 1.3 | **Per-handler try/catch.** Until Phase 3 merges the listeners, wrap the body of each of the 10 component/modal listeners (`src/index.js:398, 425, 494, 579, 611, 709, 1109, 1166, 1203, 1384`) in try/catch with a `safeReply(interaction, msg)` helper that picks `reply`/`followUp`/`editReply` based on `replied`/`deferred` state. | S4 | `src/index.js`, new `src/util/safeReply.js` |
| 1.4 | **Crash fixes:** (a) delete the `/choosebotm` guard at 365–371 *and* the whole obsolete flow (424–576 + `src/commands/functions/chooseBotm.js`) → B1, B20. (b) `getDisplayName` → `async`, `guild.members.fetch(id).catch(() => null)`, return `member?.displayName ?? 'a former member'` (legacy rows may hold usernames, so a mention built from the raw value isn't safe; also skip the fetch unless the value is a snowflake) → B2, A5. (c) `i === 1`/`i === 2`, guard `secondPlace`/`thirdPlace` null → B3. (d) `getBotmChannel(...)[0]?.channel_id`; skip the lookup for buttons other than publish → B5. (e) `await` every `send`/`update`/`showModal` → B6. (f) guard the dispatcher's own error reply → B26. (g) declare `const`/`let` for `wMonths`, `entry`, `id`, `title_split` (unused, delete it), `imgDescObject` → B8. | B1–B3, B5, B6, B8, B20 | `src/index.js`, `src/commands/functions/suggest.js:58`, delete `src/commands/functions/chooseBotm.js` |
| 1.5 | **Fix `/getbotm` to read `Botms`.** Query `Botms.findOne({ where: { guild_id, date } })`. | B4 | `src/index.js:585` |
| 1.6 | **Remove `globalVoteResults`.** Put the month in the button customId (`results:publish:${date}`, `results:cancel`) and re-read `date` from `interaction.customId` in the button handler. | S8 | `src/index.js:45,1127,1146,1150,1203–1381` |
| 1.7 | **Tenant isolation.** Replace raw SQL in `vote.js:13` (and the deleted `chooseBotm.js`) with a guild-scoped Sequelize query, without a hard-coded schema: `Books.findAll({ attributes: ['date','month_string'], group: ['date','month_string'], where: { guild_id, date: { [Op.notIn]: literal-free subquery or second query } } })`. Two queries is fine at this scale. Scope `ratingDropdown` by `guild_id` (1456). | S7 | `src/commands/functions/vote.js`, `src/index.js:1456` |
| 1.8 | **Migration #1** (first use of the migration tool from A9; can be a hand-run SQL script if 3.6 isn't in yet): drop the global unique indexes on `botms.date` and `botms.month_string`; add `UNIQUE(guild_id, date)`. Update `src/data/models/Botms.js:18,23` to match. **Check for collisions first** (`SELECT date, COUNT(DISTINCT guild_id) …`). | S7 | `src/data/models/Botms.js`, `migrations/0001-botms-per-guild-unique.js` (new) |
| 1.9 | **Vote identity.** Key votes on `interaction.user.id` (all six sites in S5). **Migration #2:** add `user_id` column; backfill **only months still open for voting**, matching `name` or `name#0` to a current member's exact `username`. *Correction:* do **not** strip a real `#1234` discriminator and match on what is left, as first suggested: usernames were reassigned in the 2023 migration, so that can credit one person's vote to another. Leave those rows unattributed and list them. De-duplicate before adding the constraint, or it will fail. Add `UNIQUE(guild_id, date, user_id)`; replace find-then-create (732–762) with `findOrCreate`. | S5 | `src/index.js`, `src/data/models/Votes.js`, `migrations/0002-votes-user-id.js` (new) |
| 1.10 | **Rating integrity.** New `Ratings` model `(botm book_uid, guild_id, user_id, stars)` with a `UNIQUE(book_uid, user_id)` upsert; compute `AVG/COUNT` on read. Existing `avg_rating`/`num_ratings` can't be split per user: keep them as a "legacy" seed, or announce a reset (**product decision for the maintainer**). | S6 | `src/data/models/Ratings.js` (new), `src/index.js:1448–1480`, `src/data/models/Botms.js:48–57` |
| 1.11 | **Least-privilege intents and mentions.** `intents: [GatewayIntentBits.Guilds]`; `allowedMentions: { parse: [] }` on the client; at 1365 pass `allowedMentions: { parse: ['everyone'] }` to keep `@here`. Turn the privileged intents off in the Developer Portal afterwards. **Hard dependency: ship 1.4(b) first or together** (see S10). `parse: ['everyone']` also permits an injected `@everyone`, so 1.12 must land in the same release (S17). | S10, S12, A6 | `src/index.js:28–35,1364` |
| 1.12 | **Input validation in `/suggest`.** `setMaxLength(120)` on title, `80` on author and `255` on URL (*correction:* 255 for title and author would still overflow the 256-character embed title), and truncate select labels to 100; `setMaxLength(7)` on month (`suggest.js:17–46`). Validate month with `/^(0[1-9]\|1[0-2])\/\d{4}$/`. Pages: `Number.isInteger(+pages) && pages > 0`. URL: `new URL(grURL)` with `protocol === 'https:'` and hostname `goodreads.com` / `*.goodreads.com`. Validate and build the embed **before** `Books.create`. Then check existing rows against the same rules, since bad rows already stored keep failing. | S11, S16, S17, B23 | `src/commands/functions/suggest.js`, `src/index.js:120–136,646–652` |
| 1.13 | ~~Admin re-check in handlers.~~ **Dropped**, see S14. | — | — |
| 1.14 | **Contexts on `/getsuggestions`** (as an immediate patch: `.setDMPermission(false)`; Phase 2 converts all of them). | B7 | `src/commands/info/getSuggestions.js:7–10` |
| 1.15 | **Ballot correctness:** create the ballot on first choice, reset it on re-vote, refuse votes once a BOTM exists, clear the star menu after rating. | B24, B25, B27, S6 | `src/index.js:709–1106,1474` |

**Phase 1 exit criteria:** `npm audit --omit=dev` shows 0 critical/high (requires 2.4). ESLint `no-undef`/`no-cond-assign`/floating-promise rules pass on `src/index.js`. A manual smoke test of every command (checklist in Appendix B) passes, including "suggester has left the server" and "only 2 books in month".

#### Phase 1 status (2026-12-25, branch `claude/phase-1-security-crashes`)

**Code complete, not deployed.** Line numbers elsewhere in this document still refer to `885bcec`; `src/index.js` is now 835 lines (was 1,510).

| # | Status | Notes |
|---|---|---|
| 1.1, 2.4 | Done | 18 runtime dependencies are now 4 (`discord.js`, `sequelize`, `mysql2`, `dotenv`). `npm audit`: 0 critical, 0 high, 2 moderate (the accepted `uuid` issue, §2.4). Open Library lookups are in `src/services/openLibrary.js`; a failed lookup no longer blocks a suggestion. The `User-Agent` is a plain `bookclub-discord-bot`, with no project URL. |
| 1.2, 1.3 | Done | Every listener is registered through `onInteraction()`, which logs the error and tells the user. |
| 1.4, 0.6 | Done | `/choosebotm` and its handlers are deleted. `'use strict'` is on in all files. |
| 1.5 | Done, corrected | `Botms.submitted_by` holds the admin who published (B17), so reading only `Botms` would have credited the wrong person. The suggester is read from `Books`. |
| 1.6, 1.7, 1.14, 1.15 | Done | |
| 1.8, 1.9 | Done | `migrations/0001`–`0003`, run with `npm run migrate`. A 50-line runner (`src/data/migrator.js`) is used instead of Umzug, which would have added 5 moderate advisories through a CLI library. The bot refuses to start on a database with pending migrations. |
| 1.9 | Changed approach | No username backfill. Old ballots keep counting; when that person votes again, their old ballot is replaced. **This resolves B22**: the upgrade is safe while a vote is open. Someone who changed their username since casting an old ballot can still end up with two. |
| 1.10 | Done, one decision open | One rating per person in the new `ratings` table. Old averages are kept and blended in, so nothing is lost; someone who rated before the change can rate once more. |
| 1.11 | Done | Only the `Guilds` intent is requested. Turn off the three privileged intents in the Developer Portal **after** deploying, not before. |
| 1.12 | Done | Bad rows already stored no longer break anything: invalid links are dropped, long titles cut, and `0003` rebuilds `month_string` from the date. |
| 1.13 | Dropped | See S14. |

Also fixed because Phase 1 depended on it: B16 (choosing a new channel had no effect while the old one was still flagged), B13 (channels are synced only for `/setbotmchannel`), and publishing is now all-or-nothing: if the announcement can't be posted, the choice isn't saved and can be retried.

**Verified** by running the bot against MySQL 8.0 with only HTTP stubbed: 30 scenarios pass, and 9 deliberately reintroduced bugs were each caught. The migrations were tested on a database created by the old code, including an interrupted run, a second run, and the old code running on the new schema. **Not verified:** a live Discord connection or a live Open Library request.

**Deploy steps:** (1) back up the database; (2) stop the bot; (3) `npm ci --omit=dev`; (4) `npm run migrate`; (5) `npm start`; (6) try `/suggest`; (7) turn off the privileged intents. To roll back, redeploy the old code; the new schema works with it.

**Known limits left for Phase 3:** months with roughly 15 or more suggestions still exceed Discord's 2,000-character limit in `/getsuggestions` and `/voteresults` (3.5), which also blocks publishing for them. Month menus other than `/vote`, `/rate`, `/lock` and `/unlock` still fail past 25 months (3.4). Both now show an error instead of crashing the bot.

#### Added after Phase 1: locking (branch `claude/lock-voting-ratings`)

`/lock` and `/unlock` (admins only by default) stop or reopen voting or ratings for one month in one server. A lock is a row in the new `month_locks` table, which `db.sync()` creates on startup, so no migration is needed. Locks are checked when a choice is submitted as well as when the menu is built, so a menu that was already open can't get around one. Votes and ratings already recorded are kept, and a locked month can still be published.

#### Database evaluation (2026-12-25)

**Decided: move to SQLite in Phase 3 (task 3.6), using a maintained driver instead of Sequelize. MySQL stays until then.**

| Option | Fit | Why |
|---|---|---|
| MySQL (current) | Good | Works, and Phase 1 added the constraints that were missing. The cost is running and backing up a server. |
| SQLite, keeping Sequelize 6 | Poor | All 35 scenarios pass on it with only the connection config changed. But Sequelize 6 only supports the `sqlite3` package, whose README says it is deprecated and unmaintained, and which brings back a high-severity `tar` advisory. Sequelize 7 is still in alpha. |
| SQLite with `better-sqlite3` or `node:sqlite` | **Best on one machine** | One file, no server or password. `better-sqlite3` is maintained; `node:sqlite` is a release candidate in Node 24. Requires replacing about 30 Sequelize calls. The file must be on a local disk, not a network share, and backed up with `VACUUM INTO`, not copied while in use. |
| PostgreSQL | No gain | Another server to run, with nothing this bot needs that MySQL lacks. |
| Google Sheets, Notion | Poor | No unique constraints or transactions, which are what prevent double votes and half-published results. |

Changing how the data is stored matters more than changing the engine, on any of them: (1) one row per vote choice instead of JSON text in `votes.votes`; (2) one `months` row per server and month holding its status, locks and chosen book, replacing `month_locks`, the repeated `month_string`, and the copy of the book's details in `botms`.

### Phase 2: API and dependency modernization · S–M

| # | Task | Findings | Files |
|---|---|---|---|
| 2.1 | Replace every `ephemeral: true` with `flags: MessageFlags.Ephemeral` on `reply`/`deferReply`/`followUp`, and delete it from `update()` calls. | A1 | `src/index.js`, all `src/commands/**/*.js` |
| 2.2 | Delete `fetchReply: true`. | A2 | `src/index.js:1160,1444` |
| 2.3 | Replace `.setDMPermission(false)` with `.setContexts(InteractionContextType.Guild)` on all commands (effective for global registration only). Drop `dotenv` in favor of `--env-file` (already in 0.4 scripts). | A3, A10 | 10 files under `src/commands/`, `src/index.js:1`, `package.json` |
| 2.4 | **(Moved into Phase 1, see 1.1.) Rewrite `getBookDetails`** with global `fetch` + `AbortSignal.timeout(10_000)` + `res.ok` checks. Use the search result's `cover_i` → `https://covers.openlibrary.org/b/id/${cover_i}-L.jpg?default=false` instead of probing every ISBN's image (see §4 for why). Request `fields=key,title,author_name,cover_i,isbn,language` to shrink the payload. Fetch the description from `https://openlibrary.org${work.key}.json` (HTTPS). Send a descriptive `User-Agent`. If nothing is found, still save the suggestion without a cover, and cut descriptions to 4,096 characters. Then remove `undici` and `probe-image-size`. | S2, S13, B15 | `src/index.js:138–199` → `src/services/openLibrary.js` (new), `package.json` |
| 2.5 | `Events.GuildCreate` instead of the string literal. | A4 | `src/index.js:1502` |
| 2.6 | Move command registration into `src/deploy-commands.js` (an `npm run deploy:commands` script); remove `main()` from `ClientReady`/`guildCreate`. | A7 | `src/index.js:77–101,1486,1506`, `src/deploy-commands.js` (new), `package.json` |
| 2.7 | `/setbotmchannel` → `ChannelSelectMenuBuilder().setChannelTypes(ChannelType.GuildText)`. Store the result in `Guilds.botm_channel_id`, which also fixes B16. Then delete `setGuildChannels` (309–329, and its calls at 399, 616, 1116, 1505) and the `Channels`/`ChannelRef` models (migration #3: **first** copy each guild's flagged channel from `Channels` into `Guilds.botm_channel_id`, creating missing `Guilds` rows, since they are only written on join; then drop the tables. *Correction:* the first version dropped them without copying, losing every server's setting). Use `client.channels.fetch(id)` instead of `cache.get` (1207). | A8, B13, B16 | `src/commands/functions/setBotmChannel.js`, `src/data/models/Guilds.js`, delete `src/data/models/Channels.js` and `src/data/models/ChannelRef.js`, `src/index.js` |
| 2.8 | Add `deferUpdate()`/`deferReply()` before multi-query work in the vote, results, publish and suggestion handlers; use `editReply` afterwards. | B12 | `src/index.js` handlers |

#### Phase 2 status (2026-12-25, branch `claude/phase-2-modernize`)

**Code complete, not deployed.** Runtime dependencies are now `discord.js`, `sequelize` and `mysql2`.

| # | Status | Notes |
|---|---|---|
| 2.1, 2.3 | Done | A new lint rule, `@typescript-eslint/no-deprecated`, fails the build if a deprecated discord.js option comes back. It also found A12, which the audit missed; fixed. |
| 2.2, 2.4, 2.5 | Done in Phase 1 | |
| 2.3 (`dotenv`) | Done, changed approach | Uses `process.loadEnvFile()` in `src/util/loadEnv.js` rather than `--env-file`, which would only work when the bot is started through the npm scripts. Node reads `NAME=value` lines the same way, but not `NAME: value`, a leading byte-order mark, or `\"` inside double quotes. Missing required settings now stop the bot with a message naming them. |
| 2.6 | Done | `npm run deploy:commands` (or `:dev`). **The bot no longer registers commands when it starts**, so this must be run whenever commands change. |
| 2.7 | Done, changed approach | `migrations/0004` copies each server's channel into `guilds.botm_channel_id`. It does **not** drop `channels` and `channel_refs`: leaving them lets the previous version run on the same database, and they won't be carried over to SQLite. `/setbotmchannel` now warns if the bot can't post in the chosen channel. |
| 2.8 | Done | The vote, results, publish and rating handlers answer Discord before running any query. |

Also fixed: when two people pressed Publish at the same moment, the second was told the results were not published.

**Verified** against MySQL 8.0 with only HTTP stubbed: 39 scenarios pass, and 5 more deliberately introduced bugs were each caught. Migration `0004` was tested on a database created by the original code, half-finished, run twice, and with the previous branch running on the result. **Not verified:** a live Discord connection, including whether Discord accepts the new form and channel menu.

**Deploy steps, covering every phase so far:** (1) back up the database; (2) stop the bot; (3) `npm ci --omit=dev`; (4) `npm run migrate`; (5) `npm run deploy:commands`; (6) `npm start`; (7) try `/suggest` and `/setbotmchannel`; (8) turn off the privileged intents in the Developer Portal. After rolling back to a version from before Phase 2, its own startup restores its command list.

### Phase 3: Restructure (framework patterns) and move to SQLite · L

Target layout. Each new file replaces the line ranges noted:

```
src/
  index.js                    # bootstrap only: config → db → migrations → login → signals (≈40 lines)
  config.js                   # validated env (Q11)
  deploy-commands.js          # (2.6)
  db/
    index.js                  # opens the SQLite file, runs migrations (3.6)
    books.js  votes.js  months.js  ratings.js  guilds.js    # all queries live here, one function each
    migrations/0001-….sql …
  events/
    ready.js  guildCreate.js  interactionCreate.js          # single dispatcher (Q1)
  commands/
    suggest.js   (data + execute + modal handler ← index.js:611–706)
    vote.js      (data + execute + vote:* handlers ← index.js:709–1106)
    voteResults.js (+ results:* button handlers ← index.js:1109–1163, 1203–1381)
    getSuggestions.js (← index.js:1166–1200)
    getBotm.js   (← index.js:579–608)
    rate.js      (+ rate:* handlers ← index.js:1384–1481)
    setBotmChannel.js
  services/
    voting.js        # pure tally + tie-break (Q5, B14) ← index.js:202–282
    openLibrary.js   # (2.4)
    months.js        # parseMonth/formatMonth ← index.js:120–136
  ui/
    selects.js  embeds.js     # (Q3, Q14, B9, B11)
  util/
    safeReply.js  members.js  logger.js
```

| # | Task | Findings |
|---|---|---|
| 3.1 | **Single `interactionCreate` dispatcher**: `isChatInputCommand` → `client.commands`; `isMessageComponent`/`isModalSubmit` → handler looked up by `customId.split(':')[0]` from a registry each command module exports. One try/catch around everything with `safeReply`. Delete `defaultMaxListeners` (A11). | Q1, S4, A11 |
| 3.2 | **customId convention**: `<command>:<action>[:<arg>…]`, at most 100 chars. All cross-step state is carried there or in the DB. | Q2, S8 |
| 3.3 | **Vote flow as one parametric handler** (`vote:rank:<first\|second\|third>:<ballotId>`); excluded books read from the ballot, not from closure variables (the `firstChoiceUid` let-bindings at 711–713 never survive between interactions anyway). Reject votes for months that already have a BOTM. | Q4 |
| 3.4 | **>25 options**: replace month `StringSelectMenu`s with a slash option + **autocomplete** (`setAutocomplete(true)`, filter on input, return ≤ 25), or paginate with Prev/Next buttons. Truncate labels to 100 chars with `…`. | B9, B10 |
| 3.5 | **Long lists in embeds**: `/getsuggestions` and `/voteresults` render as embeds (≤ 25 fields, 1024 chars per field value, verified in builders `dist/index.js:158`) and paginate past that. | B11 |
| 3.6 | **Move to SQLite with a cleaner schema.** Replaces the earlier plan to restructure the tables in MySQL first, which would have meant migrating the data twice. Steps below. | Q7–Q9, B17 |
| 3.7 | **Tie-break rule** in `services/voting.js`: score → most first-place votes → most second-place → earliest `createdAt`. Show "tie broken by …" in the publish preview. Agree the rule with the club first. | B14 |
| 3.8 | Remove the tutorial commands (`src/commands/utility/user.js`, `src/commands/utility/server.js`, `src/commands/fun/ping.js`) and either implement or remove `src/commands/info/genre.js`. | Q13 |

#### 3.6 in detail: SQLite

**Ready to start** (confirmed 2026-12-25): the bot will run in its own Proxmox container with a local disk (`deploy/README.md`), and nothing else reads the MySQL database. Keep the database file in `/var/lib/bookclub-bot`, outside the code folder and writable by the service (`StateDirectory=` in `deploy/bookclub-bot.service`). The container backup then includes it.

Do this after 3.1–3.3, in this order:

1. **Move every query into `src/db/`**, still on MySQL. Handlers stop touching models directly, so the switch happens in one folder.
2. **Driver: `node:sqlite`**, built into Node, which would leave `discord.js` as the only runtime dependency. It is a release candidate in Node 24 and 26 and marked stable in Node's main branch. `better-sqlite3` is the fallback; its API is close, and version 13 installs without running a build script.
3. **Schema.** Discord IDs are `TEXT`, because they are too large for JavaScript numbers.
   - `guilds(guild_id, botm_channel_id)`
   - `books(book_id, guild_id, date, title, author, pages, url, image_url, suggested_by, created_at)`
   - `months(guild_id, date, voting_locked, ratings_locked, chosen_book_id, chosen_by, published_at)`, one row per server and month. Replaces `botms` and `month_locks`.
   - `vote_choices(guild_id, date, user_id, rank, book_id)`, unique per rank and per book within a ballot. Replaces the JSON in `votes`.
   - `ratings(book_id, user_id, stars)`, plus the old rating totals carried over on `books`.
4. **Publishing must not hold a transaction open while posting to Discord.** On MySQL each transaction has its own connection. With one SQLite connection, a vote cast during that wait joins the publish transaction and is **lost** if the announcement fails (reproduced with `node:sqlite`). Save the choice, post, and undo the choice if posting fails.
5. **One-time import**, `npm run import:mysql`: read from MySQL, write a new file in one transaction, then compare row counts and every month's results between the two before reporting success. Ballots without a `user_id` keep their username so they can still be replaced. MySQL is only read, so it remains the way back.
6. **Backups:** `npm run backup`, using SQLite's backup function. Copying the file while the bot is running isn't safe.
7. Remove `sequelize`, `mysql2` and the MySQL migrations once the new version has run for a while.

### Phase 4: Quality and operations · M

| # | Task | Files |
|---|---|---|
| 4.1 | **Unit tests** with `node:test` (no new dependency) for the pure modules: `services/months.js` (valid/invalid months incl. `13/2024`, `3/2024`), `services/voting.js` (scoring, ties, 1–2 book months, empty ballots), the rating average. Replace the `"test"` script. | `test/*.test.js` (new), `package.json` |
| 4.2 | **Integration tests** for suggesting, voting, publishing and rating. After 3.6 these can use an in-memory SQLite database, so CI needs no database server. | `test/integration/` |
| 4.3 | **CI** (GitHub Actions): `npm ci` → `npm run lint` → `npm test` → `npm audit --audit-level=high`. Plus **Dependabot** (`.github/dependabot.yml`, weekly npm and github-actions). | `.github/workflows/ci.yml`, `.github/dependabot.yml` (new) |
| 4.4 | **Logging**: replace `console.log` with `src/util/logger.js` (levels, no full model dumps, no user tags at info level). | Q10 |
| 4.5 | **README**: purpose, required env vars (`DISCORD_TOKEN`, `CLIENT_ID`, `GUILD_ID` optional, `DB_*`), required bot permissions (View Channel, Send Messages, Embed Links, Mention Everyone if `@here` is kept), `npm run deploy:commands`, how to run migrations. Add `.env.example` (no secrets), and widen `.gitignore` to `.env*` (S19). Document DB TLS (S18). Add a `LICENSE` file matching `"license": "ISC"`. | `README.md`, `.env.example`, `LICENSE` |
| 4.6 | Optional: Prettier, and `// @ts-check` + JSDoc with `checkJs` (cheap type safety without a TypeScript build). | `jsconfig.json` |

### Phase 5: Optional / later

- **discord.js v15.** As of 2026-12-17, npm `latest` is 14.28.1 and v15 exists only as `dev` builds. Once Phase 2 removes every `@deprecated` usage, the v15 jump should be mostly mechanical. Re-check its migration guide when it ships; this plan doesn't attempt it.
- **TypeScript** conversion, if the project grows.
- **Components V2** (`TextDisplay`/`Container`, present in builders 1.15) could give richer results layouts than embeds. Purely cosmetic.
- **Scheduled reminders** (e.g. a voting deadline) via a lightweight scheduler. A feature, not modernization.

---

## 4. External API notes (Open Library)

`getBookDetails` (`src/index.js:146–199`) currently:
1. calls `search.json` with `limit=1`;
2. for **each ISBN** of the first result, serially fetches the ISBN-keyed cover URL **twice** via `probe-image-size` to detect Open Library's tiny placeholder image;
3. calls the `/api/volumes/brief/isbn/…` endpoint over **plain HTTP** to find an English edition and description.

Recommended replacement (Phase 2.4): use `cover_i` from the search doc with `covers.openlibrary.org/b/id/<cover_i>-L.jpg?default=false`, check `res.ok`, and read the description from the Work record.

**Verified from Open Library's own source** (`internetarchive/openlibrary` @ `b9f32bb`, `openlibrary/coverstore/code.py:320–365`):
- With `?default=false`, a cover that doesn't exist returns **HTTP 404** instead of the placeholder image (`_serve_default`: `default.lower() != "false"` gates the placeholder; otherwise `Response(status_code=404)`). This makes the whole image-size probe (`probe-image-size`, `src/index.js:139–143,162–165`) unnecessary: `res.ok` is the test.
- `/b/id/<cover_id>` skips the lookup entirely (`cover_id = safeint(value)`) and gets cache-forever headers. `/b/isbn/<isbn>` does a DB lookup per request (`_query(category, key, normalized_isbn)`).

**Verified from the same source on 2026-12-25** (@ `f4ed280`). The first version guessed at a lower limit for ISBN lookups; the published config shows none:
- `search.json` returns no `isbn` unless asked for in `fields` (B21). `cover_i` **is** returned by default.
- Rate limits in `docker/nginx.conf:99–110`: covers 400 requests/min, APIs 180/min, per client, answered with HTTP 429. The same limit covers ISBN and ID lookups. The current loop makes 2 requests per ISBN in series, so the cost is mostly latency.
- Clients whose `User-Agent` contains a URL or email address count as identified and avoid a shared crawler limit (`docker/nginx.conf:75–97`). Use a project URL, not a personal address.
- `/api/volumes/brief/…` still exists (`openlibrary/fastapi/books.py:118–119`). The Works API is still the more direct source for `description`.
- **Still unverified:** a live request to openlibrary.org, which this environment can't reach. Production config can differ from the repository.

---

## Appendix A: Audit evidence

**`npm audit`, latest-in-range lockfile** (15 vulns: 1 critical, 6 high, 6 moderate, 2 low):
critical `tar` (via `sqlite3` → `node-gyp`); high `undici` (direct), `image-size` (direct), `sqlite3` (direct), `@fastify/busboy`, `cacache`, `node-gyp`; moderate `uuid` (direct), `sequelize` (via `uuid`), `glob`, `rimraf`, `make-fetch-happen`, `@npmcli/move-file`; low `@tootallnate/once`, `http-proxy-agent`.

**`npm audit`, floor-version lockfile** (21 vulns: 3 critical, 8 high, 8 moderate, 2 low): adds critical `mysql2` and `sequelize` (GHSA-6457-6jrx-69cr, GHSA-v8fg-2rw7-q452); high `probe-image-size` and `@mapbox/node-pre-gyp`; moderate `discord.js`/`@discordjs/rest`/`file-type`.

**Every advisory above traces to a package this plan removes or bumps in Phase 1.1 / 2.4, except `uuid` via `sequelize`** (moderate, not reachable; see §2.4). *Corrected 2026-12-25.*

**Unused dependencies:** `grep` for `require('<pkg>')` across `src/` finds 0 hits for 13 of the 18 declared packages. `mysql2` (loaded by Sequelize), `bufferutil` and `zlib-sync` (optional, loaded by `ws`/`@discordjs/ws`) are loaded indirectly.

## Appendix B: Manual smoke-test checklist (run after each phase)

1. `/suggest` with: valid input; month `13/2024`; month `3/2024`; non-Goodreads URL; 300-char title; a book Open Library can't find.
2. `/getsuggestions` for a month where one suggester **has left the server**; for a month with 15+ suggestions.
3. `/vote` for a month with 1, 2, 3 and 5 books; vote twice (the second ballot must overwrite); rename your account between votes (Phase 1.9+: still one ballot).
4. `/voteresults` → Publish, with no BOTM channel set; with 2 books; with a tie; two admins in different guilds at once.
5. `/getbotm` shows the **chosen** book.
6. `/rate` twice as the same user (Phase 1.10+: second rating replaces the first).
7. Any command in a DM with the bot.
8. `/suggest` with a malformed URL, and with extra text in the month field: both rejected **with no row saved**. With a 120-character title: accepted, and `/vote` still opens for that month.
9. Open `/vote`, abandon it, then check the total in `/voteresults`; re-vote changing only the first choice.
10. Remove the bot's *Send Messages* permission in the BOTM channel and publish: the bot must report the error and stay up.

## Appendix C: Open questions for the maintainer

1. Which Node version and `node_modules` are on the production host today (Phase 0.2)? This settles whether S1's critical advisories are live.
2. Is the bot multi-guild in practice, or one server? If one, S7/1.8 drop from High to Low, but the fix is still cheap.
3. Ratings reset vs. keep legacy averages (1.10).
4. Tie-break rule (3.7).
5. Keep `@here` on publish? It requires the *Mention Everyone* permission.
