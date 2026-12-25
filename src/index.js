'use strict';

require('dotenv').config({ path: `./.env.${process.env.NODE_ENV}` });
require('events').EventEmitter.defaultMaxListeners = 15;

const { Client, 
    Collection,
    Events,
    GatewayIntentBits,
    REST,
    Routes,
    ActionRowBuilder,
    StringSelectMenuBuilder,
    EmbedBuilder,
    ButtonBuilder, 
    ButtonStyle,
    MessageFlags,
} = require('discord.js');

const fs = require('node:fs');
const path = require('node:path');
const { Op } = require("sequelize");
const { findBook } = require('./services/openLibrary.js');
const { formatMonth } = require('./services/months.js');
const { isLocked, setLocked } = require('./services/locks.js');
const { validateSuggestion } = require('./services/suggestionInput.js');
const { safeReply } = require('./util/safeReply.js');
const { MAX_EMBED_TITLE, MAX_EMBED_DESCRIPTION, MAX_SELECT_LABEL, truncate, webUrlOrNull } = require('./util/text.js');

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const GUILD_ID = process.env.GUILD_ID;

const client = new Client ({
    intents: [GatewayIntentBits.Guilds],
    // Titles, authors and names come from users, so nothing pings unless a message opts in.
    allowedMentions: { parse: [] },
});

// Last resort: log and keep running. Handlers are expected to deal with their own errors.
process.on('unhandledRejection', err => console.error('Unhandled rejection:', err));
client.on(Events.Error, err => console.error('Client error:', err));

const db = require(`./data/config/database.js`);
const Books = require("./data/models/Books.js");
const Guilds = require("./data/models/Guilds.js");
const Botms = require("./data/models/Botms.js");
const Votes = require("./data/models/Votes.js");
const Channels = require("./data/models/Channels.js");
const Ratings = require("./data/models/Ratings.js");
require("./data/models/ChannelRef.js");
const { pendingMigrations } = require('./data/migrator.js');

// Create array for commands
const commands = [];

// Creating a collection for commands in client
client.commands = new Collection();

// Grabbing Folders in /commands
const foldersPath = path.join(__dirname, 'commands');
const commandFolders = fs.readdirSync(foldersPath);

const rest = new REST({ version: '10' }).setToken(TOKEN);

for (const folder of commandFolders) {
    //Grabbing Files in /commands/<folder>
    const commandsPath = path.join(foldersPath, folder);
    const commandFiles = fs.readdirSync(commandsPath).filter(file => file.endsWith('.js'));

    for (const file of commandFiles) {
        const filePath = path.join(commandsPath, file);
        const command = require(filePath);
        // Set a new item in the Collection with the key as the command name and the value as the exported module
        if ('data' in command && 'execute' in command) {
            commands.push(command.data.toJSON());
            client.commands.set(command.data.name, command);
        } else {
            console.log(`[WARNING] The command at ${filePath} is missing a required "data" or "execute" property.`);
        }
    }
};

// main function
async function main() {
    try {
        if (!GUILD_ID) {
            console.log(`Registering ${commands.length} global commands...`)
            const data = await rest.put (
                Routes.applicationCommands(CLIENT_ID), {
                    body: commands
                },
            );
            console.log(`Successfully registered ${data.length}/${commands.length} application commands globally!`);
        } else {
            console.log(`Registering ${commands.length} guild commands...`)
            const data = await rest.put(
                Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), {
                    body: commands
                },
            );
            console.log(`Successfully registered ${data.length}/${commands.length} application commands for development guild!`);
            console.log(`Logged in as ${client.user.tag}!`);
        }
    } catch (err) {
        console.log(err);
    }
};

// Adds Guild to Guild table if it doesn't already exist
async function guildCheck(guildObj) {

    try {
        await Guilds.upsert({
            guild_id: guildObj.id,
            guild_name: guildObj.name,
            guild_owner: guildObj.ownerId,
            num_members: guildObj.memberCount,
            guild_locale: guildObj.preferredLocale
        });
    } catch (err) {
        console.log(err);
    }
};

// Calculates voting results
async function getVoteResults(books) {
    const date = books[0].date;
    const results = [formatMonth(date)];

    const ballots = await Votes.findAll({
        where: {
            date: date,
            guild_id: books[0].guild_id
        },
        raw: true
    });

    // Opening the vote menu used to save an empty ballot. Those are not votes.
    const allVotes = ballots
        .map(ballot => JSON.parse(ballot.votes ?? '{}'))
        .filter(picks => Object.keys(picks).length > 0);

    const getKey = (obj,val) => Object.keys(obj).find(key => obj[key] === val);

    const score = (obj) => {
        const first = obj.firstVotes * 3;
        const second = obj.secondVotes * 2;
        const third = obj.thirdVotes;
        const total = first + second + third;

        return total;
    }

    for (const book of books) {
        const book_vote_record = {};
        book_vote_record.book_uid = book.book_uid;
        book_vote_record.title = book.title;
        book_vote_record.author = book.author;
        book_vote_record.month_string = book.month_string;
        book_vote_record.firstVotes = 0;
        book_vote_record.secondVotes = 0;
        book_vote_record.thirdVotes = 0;

        for (const picks of allVotes) {
            switch (getKey(picks, book.book_uid)) {
                case undefined:
                    break;

                case "first":
                    book_vote_record.firstVotes++;
                    break;

                case "second":
                    book_vote_record.secondVotes++;
                    break;

                case "third":
                    book_vote_record.thirdVotes++;
                    break;

                default:
                    break;
            }
        }

        book_vote_record.score = score(book_vote_record);
        results.push(book_vote_record);
    }
    
    // Sort the results
    results.sort((a, b) => {
        return b.score - a.score;
    })

    results.splice(1, 0, allVotes.length);

    // Return the results
    return results;
}

// Checks if a Book of the Month has already been chosen for that month
async function doesBotmExist(date, guildId) {
    return (await Botms.count({ where: { date: date, guild_id: guildId } })) > 0;
}

// Why a month can't be voted on, or null if voting is open
async function getVotingClosedMessage(date, guildId) {
    if (await doesBotmExist(date, guildId)) return `Voting for ${formatMonth(date)} has closed.`;
    if (await isLocked('voting', guildId, date)) return `Voting for ${formatMonth(date)} is locked.`;
    return null;
}

// Set Guild Channels
async function setGuildChannels(guild) {
    for (const channel of guild.channels.cache.values()) {
        await Channels.upsert({
            channel_id: channel.id,
            guild_id: guild.id,
            channel_name: channel.name,
            channel_type: channel.type
        })
    }
}

// Get the ID of the Book of the Month channel, or undefined if none has been set
async function getBotmChannelId(guild) {
    const botmChannel = await Channels.findOne({
        where: {
            guild_id: guild.id,
            botm_channel_flag: true
        },
        raw: true
    })
    return botmChannel?.channel_id;
}

// Get a member's display name. Works for people who have since left the server.
async function getDisplayName(userId, guild) {
    // Rows from before user IDs were stored hold a username instead
    if (!/^\d{17,20}$/.test(userId)) return userId;

    const member = await guild.members.fetch(userId).catch(() => null);
    return member?.displayName ?? 'a former member';
}

// Combines the ratings table with the totals saved before it existed
async function getRatingSummary(botm) {
    const ratings = await Ratings.findAll({ where: { book_uid: botm.book_uid }, raw: true });
    const oldCount = botm.num_ratings ?? 0;
    const count = oldCount + ratings.length;
    const total = (botm.avg_rating ?? 0) * oldCount + ratings.reduce((sum, rating) => sum + rating.stars, 0);

    return { count, average: Math.round((total / count) * 100) / 100 };
}

// Saves a user's ballot for a month, replacing any earlier one
async function saveBallot({ guildId, date, user, picks }) {
    const votes = JSON.stringify(picks);
    const [ballot, created] = await Votes.findOrCreate({
        where: { guild_id: guildId, date: date, user_id: user.id },
        defaults: { month_string: formatMonth(date), user: user.tag, votes }
    });
    if (!created) await ballot.update({ user: user.tag, votes });

    // Ballots used to be keyed on user.tag, which was "name#0" before discord.js 14.12.
    // Remove this person's old one, or they would be counted twice.
    await Votes.destroy({
        where: {
            guild_id: guildId,
            date: date,
            user_id: null,
            user: { [Op.in]: [user.tag, `${user.username}#0`] }
        }
    });
}

function buildBookSelect(customId, placeholder, books) {
    return new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
            .setCustomId(customId)
            .setPlaceholder(placeholder)
            .addOptions(books.map(book => ({
                label: truncate(`${book.title} by ${book.author}`, MAX_SELECT_LABEL),
                value: book.book_uid
            }))),
    );
}

/**
 * Registers an interaction listener. An error in a listener would otherwise be an
 * unhandled rejection, so it is logged here and the user is told.
 *
 * @param {(interaction: import('discord.js').Interaction) => Promise<unknown>} handler
 */
function onInteraction(handler) {
    client.on(Events.InteractionCreate, async interaction => {
        try {
            await handler(interaction);
        } catch (err) {
            console.error(err);
            await safeReply(interaction, 'Something went wrong. Please try again.');
        }
    });
}

// Executes commands
onInteraction(async interaction => {

    if (!interaction.isChatInputCommand()) return;

    const command = client.commands.get(interaction.commandName);

    if (!command) {
        console.error(`No command matching ${interaction.commandName} was found.`);
        return;
    }

    // This menu is built from the channels table, so bring that up to date first
    if (interaction.commandName === 'setbotmchannel') {
        await setGuildChannels(interaction.guild);
    }

    await command.execute(interaction);
});

// /SETBOTMCHANNEL - Handles choosing the channel for Book of the Month announcements
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu() || interaction.customId !== 'botmChannelSelect') return;

    const channelId = interaction.values[0];
    const guildId = interaction.guild.id;

    await Channels.update({ botm_channel_flag: false }, { where: { guild_id: guildId } });
    await Channels.update({ botm_channel_flag: true }, { where: { channel_id: channelId, guild_id: guildId } });

    await interaction.update({
        content: `Book of the Month channel is set to: <#${channelId}>`,
        components: []
    });
})

// /LOCK and /UNLOCK - Handles choosing the month to lock or unlock
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu()) return;

    const [action, kind] = interaction.customId.split(':');
    if (action !== 'lock' && action !== 'unlock') return;
    if (kind !== 'voting' && kind !== 'ratings') return;

    const date = interaction.values[0].split('//')[1];
    await setLocked(kind, interaction.guild.id, date, action === 'lock');

    const name = kind === 'voting' ? 'Voting' : 'Rating';
    await interaction.update({
        content: `${name} for ${formatMonth(date)} is now ${action === 'lock' ? 'locked' : 'open'}.`,
        components: []
    });
});

// /GETBOTM - Handles selecting a month to grab the Book of the Month's information
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu() || interaction.customId !== 'botmMonthSelect') return;

    const date = interaction.values[0].split('//')[1];
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const botm = await Botms.findOne({ where: { date: date, guild_id: interaction.guild.id }, raw: true });
    if (!botm) {
        return await interaction.editReply({ content: `No book has been chosen for ${formatMonth(date)}.` });
    }

    // Botms.submitted_by is the admin who published the results. The person who
    // suggested the book is on the suggestion itself.
    const suggestion = await Books.findByPk(botm.book_uid, { raw: true });
    const suggestedBy = await getDisplayName((suggestion ?? botm).submitted_by, interaction.guild);

    const bookEmbed = new EmbedBuilder()
        .setColor(0x0099FF)
        .setTitle(truncate(`${botm.title} by ${botm.author}`, MAX_EMBED_TITLE))
        .setURL(webUrlOrNull(botm.grUrl))
        .addFields(
            {name: 'Page Count', value: `${botm.pages}`}
        )
        .setImage(webUrlOrNull(botm.img_url))
        .setFooter({
            text: `**Powered by ${client.user.username}** - built by Alex Crouch`
        })

    await interaction.editReply({
        content: `The book for ${formatMonth(date)} was suggested by ${suggestedBy}`,
        embeds: [bookEmbed]
    })
})

// /SUGGEST - Handles the pop-up when suggesting a book
onInteraction(async interaction => {
    if (!interaction.isModalSubmit() || interaction.customId !== 'suggestBookModal') return;

    // Get the data entered by the user
    const { error, value: input } = validateSuggestion({
        month: interaction.fields.getTextInputValue('monthInput'),
        title: interaction.fields.getTextInputValue('titleInput'),
        author: interaction.fields.getTextInputValue('authorInput'),
        pages: interaction.fields.getTextInputValue('pageInput'),
        url: interaction.fields.getTextInputValue('grInput')
    });

    if (error) {
        return await interaction.reply({ content: error, flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const monthString = formatMonth(input.date);
    const details = await findBook(input.title, input.author);

    // Build the message before saving, so that nothing is saved if it can't be shown
    const suggestionEmbed = new EmbedBuilder()
        .setColor(0x0099FF)
        .setTitle(truncate(`${input.title} by ${input.author}`, MAX_EMBED_TITLE))
        .setURL(input.url)
        .setAuthor({ name: `${interaction.user.username} suggested a book for ${monthString}!`, iconURL: `${interaction.user.displayAvatarURL()}` })
        .setDescription(truncate(details.description || 'No description found.', MAX_EMBED_DESCRIPTION))
        .addFields(
            {name: 'Page Count', value: `${input.pages}`}
        )
        .setImage(details.image)
        .setFooter({
            text: `**Powered by ${client.user.username}** - built by Alex Crouch`
        })

    await Books.create({
        guild_id: interaction.guild.id,
        date: input.date,
        month_string: monthString,
        title: input.title,
        author: input.author,
        pages: input.pages,
        grUrl: input.url,
        submitted_by: interaction.user.id,
        img_url: details.image
    });

    let message = `You suggested ${input.title} by ${input.author} for ${monthString}`;
    if (!details.found) {
        message += `\nOpen Library didn't have a cover or description for it.`;
    }

    try {
        await interaction.channel.send({ embeds: [suggestionEmbed] });
    } catch (err) {
        console.error(err);
        message += `\nYour suggestion is saved, but I couldn't post it in this channel. An admin may need to check my permissions.`;
    }

    await interaction.editReply({ content: message });
});

// The three steps of a ballot, by the menu that submits them
const VOTE_STEPS = {
    voteFirstSelect: { rank: 'first', earlier: [], next: { customId: 'voteSecondSelect', placeholder: 'Please select your SECOND choice:' } },
    voteSecondSelect: { rank: 'second', earlier: ['first'], next: { customId: 'voteThirdSelect', placeholder: 'Please select your THIRD choice:' } },
    voteThirdSelect: { rank: 'third', earlier: ['first', 'second'], next: null }
};

// /VOTE - Handles choosing a month to vote for - displays options for First Choice
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu() || interaction.customId !== 'voteMonthSelect') return;

    const date = interaction.values[0].split('//')[1];
    const guildId = interaction.guild.id;

    const closedMessage = await getVotingClosedMessage(date, guildId);
    if (closedMessage) {
        return await interaction.update({ content: closedMessage, components: [] });
    }

    const books = await Books.findAll({ where: { date: date, guild_id: guildId }, raw: true });
    if (books.length === 0) {
        return await interaction.update({
            content: `There are no books for this month to vote for. Not sure how you got here. Please try again or try suggesting a book.`,
            components: []
        });
    }

    await interaction.update({
        content: "",
        components: [buildBookSelect('voteFirstSelect', 'Please select your FIRST choice:', books)]
    });
});

// /VOTE - Handles each choice - records it, then displays options for the next one
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu() || !Object.hasOwn(VOTE_STEPS, interaction.customId)) return;

    const step = VOTE_STEPS[interaction.customId];
    const guildId = interaction.guild.id;
    // Menus sent before this version also had a ballot ID after the book ID
    const bookUid = interaction.values[0].split('//')[0];

    const book = await Books.findOne({ where: { book_uid: bookUid, guild_id: guildId }, raw: true });
    if (!book) {
        return await interaction.update({ content: 'That book is no longer available. Please use /vote to start again.', components: [] });
    }

    const date = book.date;
    const closedMessage = await getVotingClosedMessage(date, guildId);
    if (closedMessage) {
        return await interaction.update({ content: closedMessage, components: [] });
    }

    // Keep only the choices made before this step. A first choice starts a new
    // ballot, so choices from an earlier vote can't end up mixed in.
    const picks = {};
    if (step.earlier.length > 0) {
        const ballot = await Votes.findOne({ where: { guild_id: guildId, date: date, user_id: interaction.user.id }, raw: true });
        const saved = JSON.parse(ballot?.votes ?? '{}');
        for (const rank of step.earlier) picks[rank] = saved[rank];

        const chosen = Object.values(picks);
        if (chosen.includes(undefined) || chosen.includes(bookUid)) {
            return await interaction.update({ content: 'This menu is out of date. Please use /vote to start again.', components: [] });
        }
    }
    picks[step.rank] = bookUid;
    await saveBallot({ guildId, date, user: interaction.user, picks });

    const books = await Books.findAll({ where: { date: date, guild_id: guildId }, raw: true });

    if (step.next) {
        const remaining = books.filter(other => !Object.values(picks).includes(other.book_uid));
        if (remaining.length > 0) {
            return await interaction.update({
                content: "",
                components: [buildBookSelect(step.next.customId, step.next.placeholder, remaining)]
            });
        }
        return await interaction.update({
            content: `There are no books left to vote for. Thank you for voting! If you vote again for ${formatMonth(date)}, you will overwrite your current picks.`,
            components: []
        });
    }

    const describe = uid => {
        const pick = books.find(other => other.book_uid === uid);
        return pick ? `${pick.title} by ${pick.author}` : 'a book that is no longer available';
    };

    await interaction.update({
        content: `Thank you for voting! Your votes have been recorded! If you vote again for ${formatMonth(date)}, you will overwrite your current picks.

Here are your picks for ${formatMonth(date)}:

**FIRST**: ${describe(picks.first)}
**SECOND**: ${describe(picks.second)}
**THIRD**: ${describe(picks.third)}`,
        components: []
    });
});

// /VOTERESULTS - Handles when a user wants to see the voting results for a specific month
onInteraction(async interaction => {
    if (interaction.isStringSelectMenu() && (interaction.customId === 'resultsMonthSelect')) {
        const date = interaction.values[0].split('//')[1];
        const dateString = formatMonth(date);
        let resultString = `Here are the voting results for ${dateString}:
         `;

        const books = await Books.findAll({
            where: {
                date: date,
                guild_id: interaction.guild.id
            },
            raw: true
        });
        const results = await getVoteResults(books);
        for (const result of results.slice(2)) {
            resultString = `${resultString}
**${result.title} by ${result.author}**
    First Choice Votes: ${result.firstVotes}
    Second Choice Votes: ${result.secondVotes}
    Third Choice Votes: ${result.thirdVotes}
    Total Score: ${result.score}
    `;
        }
        resultString = `${resultString}
${results[1]} total vote(s).`

        const buttonRow = new ActionRowBuilder()
            .addComponents(
                    new ButtonBuilder()
                        .setCustomId(`results:publish:${date}`)
                        .setLabel('Publish Results!')
                        .setStyle(ButtonStyle.Success),
                    new ButtonBuilder()
                        .setCustomId('results:cancel')
                        .setLabel('No')
                        .setStyle(ButtonStyle.Danger)
            )

        await interaction.update({
            content: `${resultString}
            
Would you like to publish these results to everyone?`,
            components: [buttonRow]
        })
    }
});

// /GETSUGGESTIONS - Handles returning a list of Book suggestions based on selected month
onInteraction(async interaction => {
    if (!interaction.isStringSelectMenu() || interaction.customId !== 'suggestMonthSelect') return;

    const date = interaction.values[0].split('//')[1];
    // Looking up names can take longer than the 3 seconds Discord allows for a first response
    await interaction.deferUpdate();

    const bookList = await Books.findAll({ where: { date: date, guild_id: interaction.guild.id }, raw: true });

    let resultString = `Here are all the book suggestions for ${formatMonth(date)}:
`;

    for (const book of bookList) {
        const url = webUrlOrNull(book.grUrl);
        resultString = `${resultString}
**${book.title} by ${book.author}**
    Suggested by ${await getDisplayName(book.submitted_by, interaction.guild)}
    Page Count: ${book.pages}
    ${url ? `[Goodreads Link](<${url}>)` : 'No valid link'}
    `;
    }

    await interaction.editReply({
        content: `${resultString}`,
        components: [],
    })
})

// Publish Results Button - Handles when an admin wants to publish results to the server
onInteraction(async interaction => {
    if (!interaction.isButton()) return;

    const [scope, action, date] = interaction.customId.split(':');
    if (scope !== 'results') return;

    const guild = interaction.guild;
    const respond = note => ({ content: `${interaction.message.content}\n\n${note}`, components: [] });

    if (action === 'cancel') {
        return await interaction.update(respond('***You did not publish these results.***'));
    }
    if (action !== 'publish') return;

    if (await doesBotmExist(date, guild.id)) {
        return await interaction.update(respond('***A book has already been picked for this month.*** Please select a different month'));
    }

    const channelId = await getBotmChannelId(guild);
    if (!channelId) {
        return await interaction.update(respond('***Error: You need to set a Book of the Month channel.*** Please use **/setbotmchannel** to do so'));
    }

    await interaction.update(respond('***Publishing...***'));

    const books = await Books.findAll({ where: { date: date, guild_id: guild.id }, raw: true });
    const [monthString, totalVotes, ...standings] = await getVoteResults(books);
    if (totalVotes === 0) {
        return await interaction.editReply(respond('***Nobody has voted for this month yet, so nothing was published.***'));
    }

    const [first, ...runnersUp] = standings
        .slice(0, 3)
        .map(result => books.find(book => book.book_uid === result.book_uid));

    // Build the whole announcement before saving anything
    const publishEmbed = new EmbedBuilder()
        .setColor(0x0099FF)
        .setTitle(truncate(`:first_place: ***${first.title} by ${first.author}***`, MAX_EMBED_TITLE))
        .setAuthor({ name: `${interaction.user.username} just posted the results for ${monthString}!!`, iconURL: `${interaction.user.displayAvatarURL()}`})
        .addFields(
            {name: 'Pages', value: `${first.pages}`, inline: true},
            {name: `Suggested by`, value: await getDisplayName(first.submitted_by, guild), inline: true},
        )
        .setURL(webUrlOrNull(first.grUrl))
        .setImage(webUrlOrNull(first.img_url))
        .setFooter({
            text: `**Powered by ${client.user.username}** - built by Alex Crouch`});

    const medals = [':second_place:', ':third_place:'];
    for (const [index, book] of runnersUp.entries()) {
        publishEmbed.addFields({
            name: truncate(`${medals[index]} ${book.title} by ${book.author}`, MAX_EMBED_TITLE),
            value: `- suggested by ${await getDisplayName(book.submitted_by, guild)}`,
            inline: false
        });
    }

    // Save the choice only if the announcement goes out, so that a failure can be retried
    try {
        await db.transaction(async transaction => {
            await Botms.create({
                book_uid: first.book_uid,
                guild_id: first.guild_id,
                date: first.date,
                month_string: monthString,
                title: first.title,
                author: first.author,
                pages: first.pages,
                grUrl: first.grUrl,
                submitted_by: interaction.user.id,
                img_url: first.img_url
            }, { transaction });

            const channel = await client.channels.fetch(channelId);
            await channel.send({
                content: `@here
**Hey Everyone! THE RESULTS ARE IN for ${monthString}!**
                `,
                embeds: [publishEmbed],
                allowedMentions: { parse: ['everyone'] } // for @here
            });
        });
    } catch (err) {
        console.error(err);
        return await interaction.editReply(respond(`***The results were not published.*** I couldn't post in <#${channelId}>. Check that I can view the channel, send messages and embed links there, or pick another one with **/setbotmchannel**. Then try again.`));
    }

    await interaction.editReply(respond('***Published!***'));
})

// /RATE - Handles the user rating a Book of the Month selection
onInteraction(async interaction => {
    if (interaction.isStringSelectMenu() && (interaction.customId === 'rateMonthSelect')) {
        const date_ts = interaction.values[0].split('//')[1];
        const guild = interaction.guild;

        const bookToRate = await Botms.findOne({
            where: {
                guild_id: guild.id,
                date: date_ts
            }
        });

        if (!bookToRate) {
            return await interaction.update({ content: 'There is no Book of the Month to rate for that month.', components: [] });
        }

        if (await isLocked('ratings', guild.id, date_ts)) {
            return await interaction.update({ content: `Rating for ${formatMonth(date_ts)} is locked.`, components: [] });
        }

        const starSelect = [
        {
            label: '0.5 star', 
            value: `0.5//${bookToRate.book_uid}`
        }, {
            label: '1 star', 
            value: `1//${bookToRate.book_uid}`
        }, {
            label: '1.5 stars', 
            value: `1.5//${bookToRate.book_uid}`
        }, {
            label: '2 stars', 
            value: `2//${bookToRate.book_uid}`
        }, {
            label: '2.5 stars', 
            value: `2.5//${bookToRate.book_uid}`
        }, {
            label: '3 stars', 
            value: `3//${bookToRate.book_uid}`
        }, {
            label: '3.5 stars', 
            value: `3.5//${bookToRate.book_uid}`
        }, {
            label: '4 stars', 
            value: `4//${bookToRate.book_uid}`
        }, {
            label: '4.5 stars', 
            value: `4.5//${bookToRate.book_uid}`
        }, {
            label: '5 stars', 
            value: `5//${bookToRate.book_uid}`
        }
        ];

        const starRow = new ActionRowBuilder()
            .addComponents(
                new StringSelectMenuBuilder()
                    .setCustomId('ratingDropdown')
                    .setPlaceholder('Number of Stars')
                    .addOptions(starSelect),
        );

        await interaction.update({
            content: `Would you like to rate **${bookToRate.title} by ${bookToRate.author}**?`,
            components: [starRow]
        })
    }

    if (interaction.isStringSelectMenu() && (interaction.customId === 'ratingDropdown')) {

        const [stars, bookId] = interaction.values[0].split('//');

        const book = await Botms.findOne({
            where: {
                book_uid: bookId,
                guild_id: interaction.guild.id
            },
            raw: true
        })

        if (!book) {
            return await interaction.update({ content: 'That book is no longer available to rate.', components: [] });
        }

        if (await isLocked('ratings', interaction.guild.id, book.date)) {
            return await interaction.update({ content: `Rating for ${formatMonth(book.date)} is locked.`, components: [] });
        }

        // One rating per person: rating again replaces the earlier one
        await Ratings.upsert({
            book_uid: book.book_uid,
            user_id: interaction.user.id,
            guild_id: interaction.guild.id,
            stars: Number(stars)
        });
        const { average, count } = await getRatingSummary(book);

        await interaction.update({
            content: `You have successfully rated ${book.title} by ${book.author} **${stars} stars**!
Average Rating: **${average} stars!**
**${count}** total readers have rated this book.`,
            components: []
        });
    }
})

// Registers commands once connected to Client
client.once(Events.ClientReady, main);

client.on(Events.GuildCreate, async guild => {
    try {
        console.log(`the client joined Guild: ${guild.name}`);
        await guildCheck(guild);
        await setGuildChannels(guild);
        await main();
    } catch (err) {
        console.error(err);
    }
});

// Gets the database ready, then logs in to servers
async function start() {
    await db.authenticate();
    console.log("Connection to database has been established successfully.");

    const pending = await pendingMigrations();
    if (pending.length > 0) {
        throw new Error(`The database is not up to date (${pending.join(', ')}). Back it up, then run "npm run migrate" (or "npm run migrate:dev").`);
    }
    await db.sync();
    console.log("Tables synced!");

    await client.login(TOKEN);
}

start().catch(err => {
    console.error(err);
    process.exit(1);
});
