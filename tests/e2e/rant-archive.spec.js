// @ts-check
// The rant archive, driven from live chat. Rumble builds its chat rows from
// templates it ships in every live page, and the sanitized watch capture
// carries them, so every row below is Rumble's own markup filled in the way
// its chat fills it.
const { test, expect } = require('./_fixtures');
const fs = require('fs');
const path = require('path');

const WATCH = fs.readFileSync(path.join(__dirname, '..', 'fixtures', 'platform', 'offline-watch.html'), 'utf8');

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

const archive = (serviceWorker, video) => serviceWorker.evaluate(async (key) => {
    const raw = (await chrome.storage.local.get(key))[key];
    return raw ? JSON.parse(raw) : [];
}, `rx_act:rx_rants_${video}`);

const rantsOf = async (serviceWorker, video) => (await archive(serviceWorker, video))
    .filter((entry) => !entry.kind).map((entry) => [entry.user, entry.price, entry.text]);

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
