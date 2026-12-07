// @ts-check
// Channel blocking, driven the way a person drives it: a right-click on a card
// followed by the menu entry, or the button on a card.
//
// The card shapes below are the ones Rumble serves. Public listings use
// <rum-video-thumbnail> with the creator in a `name` attribute and no channel
// link. The signed-in feed uses <rum-card-video> with a channel link whose slug
// is not the display name. Search uses article.video-item. The watch page's
// related list is one video link per card with the creator as plain text.
const { test, expect } = require('./_fixtures');

const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
const HEADER = '<header class="header" data-js="app_header"><nav id="main-menu"></nav></header>';

const publicCard = (fixture, name, id, title) => `
  <rum-video-thumbnail role="listitem" data-fixture="${fixture}" name="${name}" video-id="${id}"
    video-title="${title}" url="/v${fixture}${id}-clip.html">
    <section>
      <a rel="noopener" href="/v${fixture}${id}-clip.html"><img class="rum-video-thumbnail__image" src="${PIXEL}" alt=""></a>
      <rum-video-thumbnail-footer><footer><rum-text role="heading" title="${title}">${title}</rum-text></footer></rum-video-thumbnail-footer>
    </section>
  </rum-video-thumbnail>`;

const feedCard = (fixture, name, slug, id, title) => `
  <rum-card-video role="listitem" data-fixture="${fixture}" video-title="${title}" url="/v${fixture}${id}-clip.html">
    <rum-video-poster url="/v${fixture}${id}-clip.html">
      <a href="/v${fixture}${id}-clip.html"><img class="rum-video-thumbnail__image" src="${PIXEL}" alt=""></a>
    </rum-video-poster>
    <rum-card-video-details>
      <a href="/v${fixture}${id}-clip.html"><rum-text role="heading">${title}</rum-text></a>
      <a href="/c/${slug}">${name}</a>
    </rum-card-video-details>
  </rum-card-video>`;

const searchCard = (fixture, name, slug, id, title) => `
  <li class="video-listing-entry">
    <article class="video-item" data-fixture="${fixture}">
      <a class="video-item--a" href="/v${fixture}${id}-clip.html">
        <div class="video-item--img-wrapper"><img class="video-item--img" alt="${title}" src="${PIXEL}"></div>
      </a>
      <div class="video-item--info">
        <h3 class="video-item--title">${title}</h3>
        <address><a rel="author" class="video-item--by-a" href="/c/${slug}">${name}</a></address>
      </div>
    </article>
  </li>`;

const relatedCard = (fixture, name, id, title) => `
  <li class="mediaList-item" data-fixture="${fixture}">
    <a class="mediaList-link size-medium" href="https://rumble.com/v${fixture}${id}-clip.html?e9s=rel_v2_ep">
      <div class="mediaList-image-div size-medium"><img class="mediaList-image" src="${PIXEL}" alt="${title}"></div>
      <div class="mediaList-info">
        <section class="mediaList-by size-medium"><div><h4 class="mediaList-by-heading">${name}</h4></div></section>
        <h3 title="${title}" class="mediaList-heading size-medium">${title}</h3>
      </div>
    </a>
  </li>`;

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><title>Channel blocker fixture</title></head><body>${HEADER}${body}<div id="portal" data-js="portal"></div></body></html>`;

const PAGES = {
    '/': page(`<main>
        <h2 data-fixture="heading">Editor Picks</h2>
        ${publicCard('float', 'Creator Float', 301, 'Float One')}
        ${publicCard('float', 'Creator Float', 302, 'Float Two')}
        ${publicCard('alpha', 'Creator Alpha', 303, 'Alpha One')}
        ${feedCard('beta', 'Creator Beta', 'BetaOfficial', 304, 'Beta Feed')}
    </main>`),
    '/search/video': page(`<main><ol id="search-results">
        ${searchCard('float', 'Creator Float', 'FloatTV', 311, 'Float Search')}
        ${searchCard('alpha', 'Creator Alpha', 'AlphaChannel', 312, 'Alpha Search')}
    </ol></main>`),
    '/vwatch900-main.html': page(`<main class="nonconstrained" data-js="media_container">
        <h1 class="video-header-container__title">Watch Fixture</h1>
        <div id="videoPlayer"><video></video></div>
        <a class="media-by--a" href="/c/AlphaChannel"><div class="media-heading-name">Creator Alpha</div><span class="media-heading-num-followers">1.2M followers</span></a>
        <aside class="media-page-related-media-desktop-sidebar"><ul class="mediaList-list container related">
            ${relatedCard('float', 'Creator Float', 321, 'Float Related')}
            ${relatedCard('alpha', 'Creator Alpha', 322, 'Alpha Related')}
        </ul></aside>
    </main>`),
    '/c/FloatTV': page(`<main>
        <h1 class="channel-header--title">Creator Float</h1>
        ${publicCard('float', 'Creator Float', 331, 'Float Channel One')}
        ${publicCard('float', 'Creator Float', 332, 'Float Channel Two')}
        ${feedCard('beta', 'Creator Beta', 'BetaOfficial', 333, 'Beta Repost')}
    </main>`),
};

const BASE_SETTINGS = {
    schemaVersion: 2,
    adNuker: false,
    darkEnhance: false,
    theaterSplit: false,
    videoDownload: false,
    channelBlocker: true,
};

async function setup(context, serviceWorker, blockedChannels = []) {
    await serviceWorker.evaluate(async (settings) => {
        await chrome.storage.local.set({ rx_settings: settings });
    }, { ...BASE_SETTINGS, blockedChannels });
    await context.route('https://rumble.com/**', (route) => {
        const body = PAGES[new URL(route.request().url()).pathname];
        return body
            ? route.fulfill({ status: 200, contentType: 'text/html', body })
            : route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    });
    return context.newPage();
}

async function open(tab, path) {
    await tab.goto('https://rumble.com' + path, { waitUntil: 'domcontentloaded' });
    await tab.locator('#rx-settings-btn').waitFor({ state: 'attached', timeout: 15_000 });
}

const stored = (serviceWorker) => serviceWorker.evaluate(async () => (await rxGetSettings()).blockedChannels);

/**
 * Open the browser menu on `target` and choose "Block this channel from
 * feeds". The right-click is a real one; the menu choice calls the listener
 * Chromium would, with the fields Chromium fills in for that kind of target.
 */
async function blockFromMenu(tab, serviceWorker, target, linkUrl) {
    await target.click({ button: 'right' });
    await serviceWorker.evaluate(async ({ url, link }) => {
        const tabInfo = (await chrome.tabs.query({})).find((entry) => entry.url === url);
        if (!tabInfo?.id) throw new Error('fixture tab not found');
        const info = { menuItemId: 'rx-block-channel', pageUrl: url, frameId: 0, editable: false };
        if (link) info.linkUrl = link;
        await rxContextMenuClickListener(info, tabInfo);
    }, { url: tab.url(), link: linkUrl || '' });
}

test('choosing Block on a right-clicked card hides that channel on every listing without a reload', async ({ context, serviceWorker }) => {
    const tab = await setup(context, serviceWorker);
    await open(tab, '/');
    const float = tab.locator('[data-fixture="float"]');
    await expect(float).toHaveCount(2);
    await expect(float.first()).toBeVisible();

    // The creator's name on a public card is plain text, so Chromium reports a
    // page click with no link.
    await blockFromMenu(tab, serviceWorker, float.first().locator('rum-text'));

    await expect(float.first()).toBeHidden();
    await expect(float.nth(1)).toBeHidden();
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();
    await expect(tab.locator('[data-fixture="beta"]')).toBeVisible();
    await expect(tab.locator('.rx-toast')).toContainText('Creator Float');
    await expect.poll(() => stored(serviceWorker)).toEqual(['creator float']);
    // The tab's own write must not come back as a change made elsewhere.
    await expect(tab.locator('.rx-toast')).not.toContainText(/reload/i);

    await open(tab, '/');
    await expect(tab.locator('[data-fixture="float"]').first()).toBeHidden();
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();

    await open(tab, '/search/video?q=float');
    await expect(tab.locator('[data-fixture="float"]')).toBeHidden();
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();

    await open(tab, '/vwatch900-main.html');
    await expect(tab.locator('[data-fixture="float"]')).toBeHidden();
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();
});

test('a right-clicked channel link blocks by the name its cards show, and stored slugs still match linked cards', async ({ context, serviceWorker }) => {
    const tab = await setup(context, serviceWorker);
    await open(tab, '/');
    const beta = tab.locator('[data-fixture="beta"]');
    await expect(beta).toBeVisible();

    // The slug in the link (BetaOfficial) is not the name on the card.
    await blockFromMenu(tab, serviceWorker, beta.locator('a[href="/c/BetaOfficial"]'), 'https://rumble.com/c/BetaOfficial');
    await expect(beta).toBeHidden();
    await expect.poll(() => stored(serviceWorker)).toEqual(['creator beta']);

    // v3.61.0 and earlier stored the link's slug. Saving such a list from
    // another surface unblocks Beta here at once and blocks Float wherever a
    // card links to /c/FloatTV.
    await serviceWorker.evaluate(() => rxSetSettings({ blockedChannels: ['floattv'] }));
    await expect(beta).toBeVisible();
    await expect(tab.locator('.rx-toast')).not.toContainText(/reload/i);

    await open(tab, '/search/video?q=float');
    await expect(tab.locator('[data-fixture="float"]')).toBeHidden();
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();
});

test('a right-click on a watch page blocks the channel being watched, and a click on nothing says what to click', async ({ context, serviceWorker }) => {
    const tab = await setup(context, serviceWorker);
    await open(tab, '/vwatch900-main.html');
    await expect(tab.locator('[data-fixture="alpha"]')).toBeVisible();

    await blockFromMenu(tab, serviceWorker, tab.locator('h1.video-header-container__title'));
    await expect(tab.locator('[data-fixture="alpha"]')).toBeHidden();
    await expect(tab.locator('[data-fixture="float"]')).toBeVisible();
    await expect.poll(() => stored(serviceWorker)).toEqual(['creator alpha']);

    // A related card is one video link, so Chromium reports that link.
    await blockFromMenu(tab, serviceWorker, tab.locator('[data-fixture="float"] h3'), 'https://rumble.com/vfloat321-clip.html?e9s=rel_v2_ep');
    await expect(tab.locator('[data-fixture="float"]')).toBeHidden();
    await expect.poll(() => stored(serviceWorker)).toEqual(['creator alpha', 'creator float']);

    await open(tab, '/');
    await blockFromMenu(tab, serviceWorker, tab.locator('[data-fixture="heading"]'));
    await expect(tab.locator('.rx-toast')).toContainText(/right-click/i);
    await expect.poll(() => stored(serviceWorker)).toEqual(['creator alpha', 'creator float']);
});

test('card buttons block on search, and a blocked channel keeps its own page', async ({ context, serviceWorker }) => {
    const tab = await setup(context, serviceWorker, ['betaofficial']);
    await open(tab, '/search/video?q=alpha');
    const alpha = tab.locator('[data-fixture="alpha"]');
    await expect(alpha.locator('.rx-block-btn')).toHaveCount(1);
    await alpha.locator('.rx-block-btn').click();
    await expect(alpha).toBeHidden();
    await expect(tab.locator('[data-fixture="float"]')).toBeVisible();
    await expect.poll(() => stored(serviceWorker)).toEqual(['betaofficial', 'creator alpha']);

    await serviceWorker.evaluate(() => rxSetSettings({ blockedChannels: ['betaofficial', 'creator float'] }));
    await open(tab, '/c/FloatTV');
    const own = tab.locator('[data-fixture="float"]');
    await expect(own).toHaveCount(2);
    // Someone who opens a blocked channel's page went there on purpose.
    await expect(own.first()).toBeVisible();
    await expect(own.nth(1)).toBeVisible();
    await expect(own.locator('.rx-block-btn')).toHaveCount(0);
    // A repost from another blocked channel is still filtered.
    await expect(tab.locator('[data-fixture="beta"]')).toBeHidden();
});
