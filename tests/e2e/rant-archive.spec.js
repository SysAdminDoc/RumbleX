// @ts-check
// The rant archive, driven from live chat. Rumble builds rant, gifted-sub and
// incoming-raid rows from templates it ships in every live page, and the
// sanitized watch capture carries them, so every row below is Rumble's own
// markup filled in the way its chat fills it.
const { test, expect } = require('./_fixtures');
const fs = require('fs');
const path = require('path');

const WATCH = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'platform', 'offline-watch.html'), 'utf8');
// The capture's own numeric id, which Rumble's Live Stream API uses for gifts.
const WATCH_NUMERIC_ID = 778373919;

async function openWatch(context, video) {
    const page = await context.newPage();
    await page.route('**/*', (route) => {
        const request = route.request();
        if (request.isNavigationRequest() && request.url().startsWith('https://rumble.com/')) {
            return route.fulfill({ status: 200, contentType: 'text/html', body: WATCH });
        }
        return route.abort();
    });
    await page.goto(`https://rumble.com/${video}-stream.html`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#rx-settings-btn', { state: 'attached', timeout: 15_000 });
    return page;
}

async function reload(page) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#rx-settings-btn', { state: 'attached', timeout: 15_000 });
}

const addRant = (page, user, price, text) => page.evaluate((rant) => {
    const row = document.createElement('li');
    row.className = 'chat-history--row js-chat-history-item';
    row.appendChild(document.querySelector('template[data-js="chat_rant_template"]').content.cloneNode(true));
    row.querySelector('.chat-history--rant').setAttribute('data-level', '2');
    row.querySelector('.chat-history--rant-username').textContent = rant.user;
    row.querySelector('.chat-history--rant-price').textContent = rant.price;
    row.querySelector('.chat-history--rant-text').textContent = rant.text;
    document.getElementById('chat-history-list').appendChild(row);
}, { user, price, text });

const addGift = (page, user, count) => page.evaluate((gift) => {
    const row = document.getElementById('js-template-gift-message').content.cloneNode(true);
    row.querySelector('.js-chat-gift__author-name').textContent = gift.user;
    row.querySelector('.js-chat-gift__author-link').setAttribute('href', '/user/' + gift.user);
    row.querySelector('.js-chat-gift__gift-count').textContent = String(gift.count);
    document.getElementById('chat-history-list').appendChild(row);
}, { user, count });

const addRaid = (page, name, url) => page.evaluate((raid) => {
    const row = document.getElementById('js-template-incoming-raid-message').content.cloneNode(true);
    row.querySelector('[data-js="raid_owner_name"]').textContent = raid.name;
    row.querySelector('[data-js="raid_owner_url"]').setAttribute('href', raid.url);
    document.getElementById('chat-history-list').appendChild(row);
}, { name, url });

const archive = (serviceWorker, video) => serviceWorker.evaluate(async (key) => {
    const raw = (await chrome.storage.local.get(key))[key];
    return raw ? JSON.parse(raw) : [];
}, `rx_act:rx_rants_${video}`);

const rantsOf = async (serviceWorker, video) => (await archive(serviceWorker, video))
    .filter((entry) => !entry.kind).map((entry) => [entry.user, entry.price, entry.text]);
const giftsOf = async (serviceWorker, video) => (await archive(serviceWorker, video))
    .filter((entry) => entry.kind === 'gift').map((entry) => [entry.user, entry.gifts]);
const raidsOf = async (serviceWorker, video) => (await archive(serviceWorker, video))
    .filter((entry) => entry.kind === 'raid').map((entry) => [entry.user, entry.url]);

const tabIdOf = (serviceWorker, page) => serviceWorker.evaluate(async (url) => {
    const tab = (await chrome.tabs.query({})).find((entry) => entry.url === url);
    if (!tab?.id) throw new Error('fixture tab not found');
    return tab.id;
}, page.url());

/** Totals and CSV as the content script computes them for the open video. */
async function archiveSummary(serviceWorker, page) {
    return serviceWorker.evaluate(async (id) => {
        const [execution] = await chrome.scripting.executeScript({
            target: { tabId: id },
            world: 'ISOLATED',
            func: () => {
                const entries = RantPersist._cached;
                return { totals: RantArchive.totals(entries), csv: RantArchive.toCsv(entries).split('\n') };
            },
        });
        return execution.result;
    }, await tabIdOf(serviceWorker, page));
}

/** The registry keys whose stable selector matches something on the page. */
async function stableSelectors(serviceWorker, page, keys) {
    return serviceWorker.evaluate(async ({ id, names }) => {
        const [execution] = await chrome.scripting.executeScript({
            target: { tabId: id },
            world: 'ISOLATED',
            func: (list) => list.filter((key) => {
                const entry = Selectors._map[key];
                return !!entry && !!document.querySelector(entry.stable);
            }),
            args: [names],
        });
        return execution.result;
    }, { id: await tabIdOf(serviceWorker, page), names: keys });
}

/** What a Creator Program poll does with a gift Rumble's API reports. */
async function reportApiGift(serviceWorker, page, gift) {
    await serviceWorker.evaluate(async ({ id, value }) => {
        await chrome.scripting.executeScript({
            target: { tabId: id },
            world: 'ISOLATED',
            func: (reported) => { RxLiveObserved.merge({ gifts: { recent: [reported] } }); },
            args: [value],
        });
    }, { id: await tabIdOf(serviceWorker, page), value: gift });
    // The store writes behind a short delay. Wait for it before leaving the page.
    await expect.poll(() => serviceWorker.evaluate(async () => (await chrome.storage.local.get('rx_act:rx_live_api_observed'))['rx_act:rx_live_api_observed'] || ''))
        .toContain(`"purchasedBy":"${gift.purchasedBy}"`);
}

test('an archived rant keeps its message, and two rants at one price stay two', async ({ context, serviceWorker }) => {
    const video = 'vranttext';
    const page = await openWatch(context, video);

    await addRant(page, 'RantFan', '$5', 'first rant');
    await addRant(page, 'RantFan', '$5', 'a second one');

    await expect.poll(() => rantsOf(serviceWorker, video)).toEqual([
        ['RantFan', '$5', 'first rant'],
        ['RantFan', '$5', 'a second one'],
    ]);
});

test('gifted subs and raids in live chat are saved once each, apart from rants', async ({ context, serviceWorker }) => {
    const video = 'vchatevents';
    const raid = ['Raider One', 'https://rumble.com/c/RaiderOne'];
    const page = await openWatch(context, video);

    await addRant(page, 'RantFan', '$5', 'first rant');
    await addGift(page, 'GiftGiver', 5);
    await addRaid(page, ...raid);

    await expect.poll(() => giftsOf(serviceWorker, video)).toEqual([['GiftGiver', 5]]);
    await expect.poll(() => raidsOf(serviceWorker, video)).toEqual([raid]);
    await expect.poll(() => rantsOf(serviceWorker, video)).toEqual([['RantFan', '$5', 'first rant']]);

    // Rumble replays recent chat when it reconnects. The same rows again are
    // the same gift and the same raid. A purchase of another size is new.
    await addGift(page, 'GiftGiver', 5);
    await addRaid(page, ...raid);
    await addGift(page, 'GiftGiver', 2);
    await expect.poll(() => giftsOf(serviceWorker, video)).toEqual([['GiftGiver', 5], ['GiftGiver', 2]]);
    expect(await raidsOf(serviceWorker, video)).toEqual([raid]);

    // Gifts and raids are counted on their own and never pad the rant count.
    const summary = await archiveSummary(serviceWorker, page);
    expect(summary.totals).toMatchObject({ count: 1, amount: 5, supporters: 1, gifts: 7, raids: 1 });
    expect(summary.csv[0]).toBe('user,price,amount,level,text,timestamp,kind,gifts');
    expect(summary.csv.filter((line) => line.startsWith('RantFan,$5,5,2,first rant,') && line.endsWith(',rant,'))).toHaveLength(1);
    expect(summary.csv.filter((line) => /^GiftGiver,,0,,,[^,]+,gift,[52]$/.test(line))).toHaveLength(2);
    expect(summary.csv.filter((line) => /^Raider One,,0,,,[^,]+,raid,$/.test(line))).toHaveLength(1);

    // The hooks live in the selector registry, on their stable entries.
    const hooks = ['gift.author', 'gift.count', 'gift.description', 'raid.item', 'raid.owner', 'raid.ownerLink'];
    expect(await stableSelectors(serviceWorker, page, hooks)).toEqual(hooks);
});

test('a gift Rumble\'s API also reported is one gift, whichever arrives first', async ({ context, serviceWorker }) => {
    const video = 'vgiftboth';
    const page = await openWatch(context, video);
    const apiGift = (purchasedBy, totalGifts) => ({ purchasedBy, totalGifts, giftType: 'subs', remainingGifts: 0, videoId: WATCH_NUMERIC_ID });

    // API first: a poll saw g1's five subs, and the watch page files them
    // when it loads. Then the same gift shows in chat.
    await reportApiGift(serviceWorker, page, apiGift('g1', 5));
    await reload(page);
    await expect.poll(() => giftsOf(serviceWorker, video)).toEqual([['g1', 5]]);
    await addGift(page, 'G1', 5);

    // Chat first: g2's three subs show in chat before any poll reports them.
    await addGift(page, 'g2', 3);
    await expect.poll(() => giftsOf(serviceWorker, video)).toEqual([['g1', 5], ['g2', 3]]);
    await reportApiGift(serviceWorker, page, apiGift('g2', 3));
    // g3 is new, which shows the next load did read what the API reported.
    await reportApiGift(serviceWorker, page, apiGift('g3', 1));
    await reload(page);
    await expect.poll(() => giftsOf(serviceWorker, video)).toEqual([['g1', 5], ['g2', 3], ['g3', 1]]);
});

test('Options shows gifted subs and raids beside the rant totals and exports them', async ({ context, serviceWorker, extensionId }) => {
    const video = 'voptionsevents';
    const page = await openWatch(context, video);
    await addRant(page, 'RantFan', '$5', 'first rant');
    await addGift(page, 'GiftGiver', 5);
    await addGift(page, 'OtherGiver', 2);
    await addRaid(page, 'Raider One', 'https://rumble.com/c/RaiderOne');

    // The options page reads the copy the background keeps.
    await expect.poll(async () => {
        const mirror = await serviceWorker.evaluate(async () => (await chrome.storage.local.get('rx_rant_stats_mirror')).rx_rant_stats_mirror);
        return (mirror?.videos?.[video]?.rants || []).map((entry) => entry.kind || 'rant').sort();
    }, { timeout: 15_000 }).toEqual(['gift', 'gift', 'raid', 'rant']);

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/pages/options.html`);
    const totals = options.locator('#rant-stats-totals');
    await expect(totals).toContainText('1 rant ');
    await expect(totals).toContainText('7 gifted subs');
    await expect(totals).toContainText('1 raid');
    const row = options.locator('#rant-stats-list li');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('1 rant ');
    await expect(row).toContainText('7 gifted subs');
    await expect(row).toContainText('1 raid');

    const [download] = await Promise.all([
        options.waitForEvent('download'),
        options.evaluate(() => document.getElementById('rant-stats-export-csv-btn').click()),
    ]);
    const csv = fs.readFileSync(await download.path(), 'utf8').split('\n');
    expect(csv[0]).toBe('videoId,videoTitle,videoUrl,ts,tier,price,priceUsd,user,text,kind,gifts');
    expect(csv.filter((line) => line.endsWith(',RantFan,first rant,rant,'))).toHaveLength(1);
    expect(csv.filter((line) => line.endsWith(',GiftGiver,,gift,5') || line.endsWith(',OtherGiver,,gift,2'))).toHaveLength(2);
    expect(csv.filter((line) => line.endsWith(',Raider One,,raid,'))).toHaveLength(1);
});
