// @ts-check
// SponsorBlock "community" mode against a SponsorBlock-compatible server the
// user runs. The server here is a local stub that follows the stock server's
// contract: CORS headers and preflight, a hash-prefix lookup route that
// answers 404 when it has nothing, 11-character videoIDs and 30-character
// userIDs on submit, 409 for a repeat, and stored submissions that later
// lookups return. Everything else is the real extension in a real browser.
const http = require('http');
const crypto = require('crypto');
const { test, expect } = require('./_fixtures');

const SERVER_CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'];
const SUBMITTER = 'stub-submitter-0123456789-abcdefghij';

const sha256Hex = (text) => crypto.createHash('sha256').update(text, 'utf8').digest('hex');
// The derivation the feature promises: base64url(SHA-256("rumble:" + id)),
// first 11 characters, and a lookup by the first 4 hex characters of the
// key's own SHA-256.
const keyFor = (videoId) => crypto.createHash('sha256').update(`rumble:${videoId}`, 'utf8').digest('base64url').slice(0, 11);
const prefixFor = (key) => sha256Hex(key).slice(0, 4);

function sendText(res, status, text) {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(text);
}

function sendJson(res, status, value) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(value));
}

function validSubmittedSegment(item) {
    return item && Array.isArray(item.segment) && item.segment.length === 2
        && typeof item.segment[0] === 'number' && typeof item.segment[1] === 'number'
        && item.segment[0] >= 0 && item.segment[1] > item.segment[0]
        && SERVER_CATEGORIES.includes(item.category)
        && (item.actionType === undefined || item.actionType === 'skip');
}

async function startStub() {
    const requests = [];
    /** @type {Map<string, any[]>} videoID -> stored segments */
    const store = new Map();
    const server = http.createServer((req, res) => {
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
            const url = new URL(req.url || '/', 'http://stub.invalid');
            requests.push({ method: req.method, url: req.url, path: url.pathname, headers: { ...req.headers }, body });
            res.setHeader('Access-Control-Allow-Origin', '*');
            if (req.method === 'OPTIONS') {
                res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE');
                const asked = req.headers['access-control-request-headers'];
                if (asked) res.setHeader('Access-Control-Allow-Headers', asked);
                res.writeHead(204);
                res.end();
                return;
            }
            const lookup = url.pathname.match(/^\/api\/skipSegments\/([0-9a-f]{4,32})$/);
            if (req.method === 'GET' && lookup) {
                let categories = ['sponsor'];
                let actionTypes = ['skip'];
                try {
                    if (url.searchParams.has('categories')) categories = JSON.parse(url.searchParams.get('categories') || '');
                    if (url.searchParams.has('actionTypes')) actionTypes = JSON.parse(url.searchParams.get('actionTypes') || '');
                } catch {
                    sendText(res, 400, 'Bad parameters');
                    return;
                }
                const out = [];
                for (const [videoID, segments] of store) {
                    const hash = sha256Hex(videoID);
                    if (!hash.startsWith(lookup[1])) continue;
                    const matching = segments.filter((s) => categories.includes(s.category) && actionTypes.includes(s.actionType));
                    if (!matching.length) continue;
                    out.push({
                        videoID,
                        hash,
                        segments: matching.map(({ segment, category, actionType, UUID, votes, locked, videoDuration, description }) => ({
                            segment, category, actionType, UUID, votes, locked, videoDuration, description,
                        })),
                    });
                }
                if (!out.length) sendText(res, 404, 'Not Found');
                else sendJson(res, 200, out);
                return;
            }
            if (req.method === 'POST' && url.pathname === '/api/skipSegments') {
                let data;
                try { data = JSON.parse(body); } catch {
                    sendText(res, 400, 'Invalid JSON');
                    return;
                }
                if (typeof data?.videoID !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(data.videoID)) {
                    sendText(res, 400, 'Invalid videoID');
                    return;
                }
                if (typeof data.userID !== 'string' || data.userID.length < 30) {
                    sendText(res, 400, 'userID must be at least 30 characters long');
                    return;
                }
                if (!Array.isArray(data.segments) || !data.segments.length || !data.segments.every(validSubmittedSegment)) {
                    sendText(res, 400, 'Invalid segments');
                    return;
                }
                const existing = store.get(data.videoID) || [];
                const repeat = data.segments.some((s) => existing.some((e) => e.category === s.category
                    && e.segment[0] === s.segment[0] && e.segment[1] === s.segment[1]));
                if (repeat) {
                    sendText(res, 409, 'Sponsors has already been submitted before.');
                    return;
                }
                const added = data.segments.map((s) => ({
                    segment: s.segment,
                    category: s.category,
                    actionType: 'skip',
                    UUID: sha256Hex(`${data.videoID}${s.segment.join(',')}${s.category}${data.userID}`) + '7',
                    userID: data.userID,
                    votes: 0,
                    locked: 0,
                    videoDuration: Number(data.videoDuration) || 0,
                    description: '',
                }));
                store.set(data.videoID, existing.concat(added));
                sendJson(res, 200, added.map(({ UUID, category, segment }) => ({ UUID, category, segment })));
                return;
            }
            sendText(res, 404, 'Not Found');
        });
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
    const address = /** @type {import('net').AddressInfo} */ (server.address());
    return {
        base: `http://127.0.0.1:${address.port}`,
        requests,
        store,
        close: () => new Promise((resolve) => server.close(() => resolve(undefined))),
    };
}

// A videoID other than `key` whose hash starts with the same 4 hex characters,
// so the prefix route returns both and the extension has to pick its own.
function collidingKey(key) {
    const prefix = prefixFor(key);
    for (let i = 0; i < 5_000_000; i += 1) {
        const candidate = crypto.createHash('sha256').update(`decoy:${i}`).digest('base64url').slice(0, 11);
        if (candidate !== key && prefixFor(candidate) === prefix) return candidate;
    }
    throw new Error('no prefix collision found');
}

const watchPage = (title) => `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title></head><body>
<header class="header" data-js="app_header"><nav id="main-menu"></nav></header>
<main class="nonconstrained" data-js="media_container">
  <h1 class="video-header-container__title">${title}</h1>
  <div id="videoPlayer"><video></video><div class="video-player-seekbar" style="height:6px"></div></div>
  <div class="media-description-section"><p class="media-description">Fixture description.</p></div>
</main>
<div id="portal" data-js="portal"></div>
</body></html>`;

const BASE_SETTINGS = {
    schemaVersion: 2,
    adNuker: false,
    darkEnhance: false,
    theaterSplit: false,
    videoDownload: false,
    watchProgress: false,
    speedController: false,
    autoMaxQuality: false,
    miniPlayer: false,
    scrollVolume: false,
    sponsorBlock: true,
};

async function seed(serviceWorker, settings) {
    await serviceWorker.evaluate(async (value) => {
        await chrome.storage.local.set({ rx_settings: value });
    }, { ...BASE_SETTINGS, ...settings });
}

async function routeRumble(context) {
    await context.route('https://rumble.com/**', (route) => {
        const path = new URL(route.request().url()).pathname;
        return /^\/v[a-z0-9]+-/.test(path)
            ? route.fulfill({ status: 200, contentType: 'text/html', body: watchPage('Segment server fixture') })
            : route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });
}

async function openWatch(context, videoId) {
    const tab = await context.newPage();
    await tab.goto(`https://rumble.com/${videoId}-segment-fixture.html`, { waitUntil: 'domcontentloaded' });
    await tab.locator('.rx-sb-panel').waitFor({ state: 'attached', timeout: 15_000 });
    return tab;
}

// A real <video> with no source refuses currentTime writes, so give the
// player a silent 8 kHz WAV long enough to hold the segments.
async function loadSilentMedia(tab, seconds) {
    return tab.evaluate(async (length) => {
        const rate = 8000;
        const samples = rate * length;
        const buffer = new ArrayBuffer(44 + samples);
        const view = new DataView(buffer);
        const ascii = (offset, text) => { for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i)); };
        ascii(0, 'RIFF');
        view.setUint32(4, 36 + samples, true);
        ascii(8, 'WAVE');
        ascii(12, 'fmt ');
        view.setUint32(16, 16, true);
        view.setUint16(20, 1, true);
        view.setUint16(22, 1, true);
        view.setUint32(24, rate, true);
        view.setUint32(28, rate, true);
        view.setUint16(32, 1, true);
        view.setUint16(34, 8, true);
        ascii(36, 'data');
        view.setUint32(40, samples, true);
        new Uint8Array(buffer, 44).fill(128);
        const video = /** @type {HTMLVideoElement} */ (document.querySelector('video'));
        video.muted = true;
        const ready = new Promise((resolve, reject) => {
            video.addEventListener('loadedmetadata', () => resolve(video.duration), { once: true });
            video.addEventListener('error', () => reject(new Error('fixture media failed to load')), { once: true });
        });
        video.src = URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
        return ready;
    }, seconds);
}

test('nothing reaches a segment server unless community mode and an address are both set', async ({ context, serviceWorker }) => {
    const stub = await startStub();
    try {
        await routeRumble(context);

        // Address and submitter id filled in, but the mode left at its default.
        await seed(serviceWorker, { segmentServerUrl: stub.base, segmentSubmitterId: SUBMITTER });
        let tab = await openWatch(context, 'vsbquiet');
        await expect(tab.locator('.rx-sb-title')).toHaveText('SponsorBlock (local)');
        await expect(tab.locator('.rx-sb-send')).toHaveCount(0);
        await expect(tab.locator('.rx-sb-server-status')).toHaveCount(0);
        expect(await serviceWorker.evaluate(() => rxSegmentServerLookup('vsbquiet'))).toEqual({ ok: false, reason: 'disabled' });
        await tab.close();

        // Community mode with no address.
        await seed(serviceWorker, { segmentSkipMode: 'community', segmentSubmitterId: SUBMITTER });
        tab = await openWatch(context, 'vsbquiet');
        await expect(tab.locator('.rx-sb-title')).toHaveText('SponsorBlock (local)');
        await expect(tab.locator('.rx-sb-send')).toHaveCount(0);
        expect(await serviceWorker.evaluate(() => rxSegmentServerLookup('vsbquiet'))).toEqual({ ok: false, reason: 'not-configured' });
        expect(await serviceWorker.evaluate(() => rxSegmentServerSubmit('vsbquiet', 0, [{ start: 1, end: 2, category: 'sponsor' }])))
            .toEqual({ ok: false, reason: 'not-configured' });
        // Give any stray request time to land before counting.
        await tab.waitForTimeout(1500);
        expect(stub.requests).toEqual([]);
    } finally {
        await stub.close();
    }
});

test('community mode looks a video up by hash prefix only and the player skips the server segment', async ({ context, serviceWorker }) => {
    const stub = await startStub();
    try {
        const videoId = 'vsbfix';
        const key = keyFor(videoId);
        stub.store.set(key, [
            { segment: [10, 40], category: 'sponsor', actionType: 'skip', UUID: 'a'.repeat(64) + '7', votes: 3, locked: 0, videoDuration: 60, description: '' },
            // A hostile or broken entry the extension must drop.
            { segment: [30, 20], category: 'sponsor', actionType: 'skip', UUID: 'b'.repeat(64) + '7', votes: 0, locked: 0, videoDuration: 60, description: '' },
        ]);
        // Same 4-hex prefix, different video: must never be applied here.
        stub.store.set(collidingKey(key), [
            { segment: [45, 55], category: 'sponsor', actionType: 'skip', UUID: 'c'.repeat(64) + '7', votes: 0, locked: 0, videoDuration: 60, description: '' },
        ]);
        await routeRumble(context);
        await seed(serviceWorker, { segmentSkipMode: 'community', segmentServerUrl: stub.base });

        const tab = await openWatch(context, videoId);
        await expect(tab.locator('.rx-sb-server-status')).toHaveText('Segments from your server: 1');
        await expect(tab.locator('.rx-sb-title')).toHaveText('SponsorBlock (local + your server)');
        const serverRows = tab.locator('.rx-sb-item.is-server');
        await expect(serverRows).toHaveCount(1);
        await expect(serverRows.first()).toContainText('0:10 → 0:40');
        await expect(serverRows.first().locator('.rx-sb-tag')).toHaveText('Server');
        // No submitter id, so nothing to send with.
        await expect(tab.locator('.rx-sb-send')).toHaveCount(0);

        const gets = stub.requests.filter((r) => r.method === 'GET');
        expect(gets).toHaveLength(1);
        expect(gets[0].path).toBe(`/api/skipSegments/${prefixFor(key)}`);
        expect(gets[0].url).not.toContain(videoId);
        expect(gets[0].url).not.toContain(key);
        const query = new URL(gets[0].url, 'http://stub.invalid').searchParams;
        expect(JSON.parse(query.get('categories') || '[]')).toEqual(SERVER_CATEGORIES);
        expect(JSON.parse(query.get('actionTypes') || '[]')).toEqual(['skip']);
        expect(query.has('service')).toBe(false);
        expect(gets[0].headers.cookie).toBeUndefined();
        expect(gets[0].headers.referer).toBeUndefined();

        const duration = await loadSilentMedia(tab, 60);
        expect(duration).toBeGreaterThan(55);
        await tab.evaluate(() => { /** @type {HTMLVideoElement} */ (document.querySelector('video')).currentTime = 15; });
        await expect.poll(() => tab.evaluate(() => /** @type {HTMLVideoElement} */ (document.querySelector('video')).currentTime))
            .toBeGreaterThanOrEqual(39.9);
        await expect(tab.locator('.rx-sb-notice')).toContainText('Skipped sponsor');
        await expect(tab.locator('.rx-sb-markers .rx-sb-segment.is-server')).toHaveCount(1);

        // The decoy video's segment shares the prefix but is not this video's.
        await tab.evaluate(() => { /** @type {HTMLVideoElement} */ (document.querySelector('video')).currentTime = 47; });
        await tab.waitForTimeout(600);
        const after = await tab.evaluate(() => /** @type {HTMLVideoElement} */ (document.querySelector('video')).currentTime);
        expect(after).toBeGreaterThanOrEqual(46.9);
        expect(after).toBeLessThan(50);

        // Time saved counts the server skip; the local segment store is untouched.
        await expect.poll(() => serviceWorker.evaluate(async () => (await rxGetSettings()).sponsorTimeSaved)).toBeGreaterThanOrEqual(25);
        expect(await serviceWorker.evaluate(async (id) => (await rxGetSettings()).sponsorSegments?.[id], videoId)).toBeUndefined();
        // The lookup is cached, so a second ask does not hit the server again.
        expect((await serviceWorker.evaluate((id) => rxSegmentServerLookup(id), videoId)).cached).toBe(true);
        expect(stub.requests.filter((r) => r.method === 'GET')).toHaveLength(1);
    } finally {
        await stub.close();
    }
});

test('sending local segments posts the derived key, the submitter id and only shared categories', async ({ context, serviceWorker }) => {
    const stub = await startStub();
    try {
        const videoId = 'vsbsend';
        const key = keyFor(videoId);
        await routeRumble(context);
        await seed(serviceWorker, {
            segmentSkipMode: 'community',
            segmentServerUrl: stub.base,
            segmentSubmitterId: SUBMITTER,
            sponsorSegments: {
                [videoId]: [
                    { start: 5, end: 9, category: 'sponsor' },
                    { start: 12, end: 14, category: 'spoiler' },
                    { start: 20, end: 25, category: 'intro' },
                ],
            },
        });

        const first = await openWatch(context, videoId);
        await expect(first.locator('.rx-sb-server-status')).toHaveText('Your server has no segments for this video');
        const send = first.locator('.rx-sb-send');
        await expect(send).toHaveText('Send to my server');
        await send.click();
        await expect(first.locator('.rx-sb-server-status')).toHaveText('Sent to your server: 2');
        await expect(first.locator('.rx-toast')).toContainText('Sent to your server: 2');

        const posts = stub.requests.filter((r) => r.method === 'POST');
        expect(posts).toHaveLength(1);
        expect(posts[0].path).toBe('/api/skipSegments');
        expect(posts[0].headers['content-type']).toContain('application/json');
        expect(posts[0].headers.cookie).toBeUndefined();
        expect(posts[0].headers.referer).toBeUndefined();
        const body = JSON.parse(posts[0].body);
        expect(body.videoID).toBe(key);
        expect(body.videoID).toHaveLength(11);
        expect(posts[0].body).not.toContain(videoId);
        expect(body.userID).toBe(SUBMITTER);
        expect(body.userAgent).toMatch(/^RumbleX\/\d+\.\d+\.\d+$/);
        expect(body.videoDuration).toBe(0);
        expect(body).not.toHaveProperty('service');
        expect(body.segments).toEqual([
            { segment: [5, 9], category: 'sponsor', actionType: 'skip', description: '' },
            { segment: [20, 25], category: 'intro', actionType: 'skip', description: '' },
        ]);

        // The same segments again: the server answers 409 and the panel says so.
        await send.click();
        await expect(first.locator('.rx-sb-server-status')).toHaveText('Your server already has these segments');
        expect(stub.requests.filter((r) => r.method === 'POST')).toHaveLength(2);
        await first.close();

        // A second tab with no local copy gets them back from the server.
        await serviceWorker.evaluate(async (id) => {
            const { rx_settings: current } = await chrome.storage.local.get('rx_settings');
            const segments = { ...(current.sponsorSegments || {}) };
            delete segments[id];
            await chrome.storage.local.set({ rx_settings: { ...current, sponsorSegments: segments } });
        }, videoId);
        const second = await openWatch(context, videoId);
        await expect(second.locator('.rx-sb-server-status')).toHaveText('Segments from your server: 2');
        const rows = second.locator('.rx-sb-item.is-server');
        await expect(rows).toHaveCount(2);
        await expect(rows.nth(0)).toContainText('0:05 → 0:09');
        await expect(rows.nth(0).locator('.rx-sb-category')).toHaveText('sponsor');
        await expect(rows.nth(1)).toContainText('0:20 → 0:25');
        await expect(rows.nth(1).locator('.rx-sb-category')).toHaveText('intro');

        for (const request of stub.requests) {
            expect(request.url).not.toContain(videoId);
            if (request.method === 'GET') {
                expect(request.path).toBe(`/api/skipSegments/${prefixFor(key)}`);
                expect(request.url).not.toContain(key);
            }
        }
    } finally {
        await stub.close();
    }
});

test('options refuse SponsorBlock public hosts and bad ids, generate an id on click and test the saved server', async ({ context, serviceWorker, extensionId }) => {
    const stub = await startStub();
    try {
        // Hostile values written straight to storage never become a destination.
        await seed(serviceWorker, {
            segmentSkipMode: 'community',
            segmentServerUrl: 'https://sponsor.ajay.app',
            segmentSubmitterId: 'too-short',
        });
        const normalized = await serviceWorker.evaluate(async () => {
            const settings = await rxGetSettings();
            return { url: settings.segmentServerUrl, id: settings.segmentSubmitterId };
        });
        expect(normalized).toEqual({ url: '', id: '' });
        expect(await serviceWorker.evaluate(() => rxSegmentServerLookup('vsbfix'))).toEqual({ ok: false, reason: 'not-configured' });
        for (const host of ['https://ajay.pw', 'http://sponsor.ajay.app:80/api', 'https://SPONSOR.AJAY.APP.']) {
            expect(await serviceWorker.evaluate((value) => RumbleXSettingsSchema.safeSegmentServerUrl(value), host)).toBeNull();
        }
        await seed(serviceWorker, {});

        const page = await context.newPage();
        await page.goto(`chrome-extension://${extensionId}/pages/options.html`);
        // A caller cannot name the server: the message schema has no field for it.
        expect(await page.evaluate(() => chrome.runtime.sendMessage({ action: 'segmentServerLookup', videoId: 'vsbfix', server: 'http://127.0.0.1:1' })))
            .toMatchObject({ ok: false, reason: 'invalid-payload' });

        await page.locator('#open-settings-modal-btn').click();
        await page.locator('#settings-search').fill('segment server');
        const modeCard = page.locator('.settings-item[data-key="segmentSkipMode"]');
        const urlCard = page.locator('.settings-item[data-key="segmentServerUrl"]');
        const idCard = page.locator('.settings-item[data-key="segmentSubmitterId"]');
        await expect(modeCard).toBeVisible();
        await expect(modeCard.locator('select[name="segmentSkipMode"] option')).toHaveText(['Only on this device', 'Share with my own server']);
        await expect(idCard.locator('input[name="segmentSubmitterId"]')).toHaveValue('');

        await modeCard.locator('select[name="segmentSkipMode"]').selectOption('community');
        const urlInput = urlCard.locator('input[name="segmentServerUrl"]');
        for (const refused of ['https://sponsor.ajay.app', 'https://ajay.pw', 'http://user:pw@192.168.1.50:8080', 'http://192.168.1.50:8080/?x=1']) {
            await urlInput.fill(refused);
            await expect(urlCard).toHaveClass(/is-invalid/);
        }
        await urlInput.fill(stub.base);
        await expect(urlCard).not.toHaveClass(/is-invalid/);

        const idInput = idCard.locator('input[name="segmentSubmitterId"]');
        await idInput.fill('too-short');
        await expect(idCard).toHaveClass(/is-invalid/);
        await idCard.locator('.settings-item-action').filter({ hasText: 'Generate' }).click();
        await expect(idInput).toHaveValue(/^[A-Za-z0-9_-]{36}$/);
        await expect(idCard).not.toHaveClass(/is-invalid/);
        const generated = await idInput.inputValue();

        // Testing an unsaved draft would test the wrong server.
        const testButton = urlCard.locator('.settings-item-action').filter({ hasText: 'Test connection' });
        await testButton.click();
        await expect(urlCard.locator('.settings-item-action-result')).toHaveText('Save your changes first. The test uses the saved address.');
        expect(stub.requests).toEqual([]);

        await page.locator('#settings-save-btn').click();
        await expect(page.locator('#settings-modal-status')).toContainText('Settings saved');
        await expect.poll(() => serviceWorker.evaluate(async () => {
            const settings = await rxGetSettings();
            return [settings.segmentSkipMode, settings.segmentServerUrl, settings.segmentSubmitterId];
        })).toEqual(['community', stub.base, generated]);

        await testButton.click();
        await expect(urlCard.locator('.settings-item-action-result')).toHaveText('Connected. Your server answered.');
        const gets = stub.requests.filter((r) => r.method === 'GET');
        expect(gets).toHaveLength(1);
        expect(gets[0].path).toMatch(/^\/api\/skipSegments\/[0-9a-f]{4}$/);

        // A server that is down reads as unreachable, not as connected.
        await stub.close();
        await serviceWorker.evaluate(() => rxSegmentServerCache.clear());
        await testButton.click();
        await expect(urlCard.locator('.settings-item-action-result')).toHaveText('Could not reach your server. Check the address and that the server is running.');
    } finally {
        await stub.close().catch(() => {});
    }
});
