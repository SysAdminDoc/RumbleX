// @ts-check
// Lifecycle and performance budgets for the shared content core.
//
// A suite this size fails slowly: an observer that survives teardown, a
// listener added on every route change, a rescan that runs twice as often after
// each navigation. None of those break a feature, so feature tests do not see
// them; the page just gets heavier the longer someone browses. These tests run
// the shipped defaults through repeated in-app navigations and fail on any live
// handle or scan count that does not come back down.
const { test, expect, chromium } = require('@playwright/test');
const { BODY, ROUTE_BODIES, createHarnessPage } = require('./_harness');

// Installed before any feature runs. Counts what is still alive, not what was
// ever created: an observer until it disconnects, an interval until cleared,
// a timeout until it fires or is cleared, a frame until it runs, a listener
// until it is removed. Listeners on detached nodes are not counted, because
// the node going away takes the listener with it.
const TRACKER = () => {
    const live = {
        observers: new Set(),
        intervals: new Set(),
        // Pending timeout id to its requested delay.
        timeouts: new Map(),
        frames: new Set(),
        listeners: [],
    };
    const nativeSetTimeout = globalThis.setTimeout.bind(globalThis);
    const nativeClearTimeout = globalThis.clearTimeout.bind(globalThis);
    const nativeSetInterval = globalThis.setInterval.bind(globalThis);
    const nativeClearInterval = globalThis.clearInterval.bind(globalThis);
    const nativeRaf = globalThis.requestAnimationFrame.bind(globalThis);
    const nativeCaf = globalThis.cancelAnimationFrame.bind(globalThis);
    const nativeAdd = EventTarget.prototype.addEventListener;
    const nativeRemove = EventTarget.prototype.removeEventListener;
    const captureOf = (options) => (typeof options === 'boolean' ? options : !!options?.capture);

    EventTarget.prototype.addEventListener = function (type, listener, options) {
        const capture = captureOf(options);
        const once = typeof options === 'object' && !!options?.once;
        if (listener && !once && !live.listeners.some((entry) => entry.target === this && entry.type === type
            && entry.listener === listener && entry.capture === capture)) {
            live.listeners.push({ target: this, type, listener, capture });
        }
        return nativeAdd.call(this, type, listener, options);
    };
    EventTarget.prototype.removeEventListener = function (type, listener, options) {
        const capture = captureOf(options);
        live.listeners = live.listeners.filter((entry) => !(entry.target === this && entry.type === type
            && entry.listener === listener && entry.capture === capture));
        return nativeRemove.call(this, type, listener, options);
    };
    globalThis.setTimeout = (fn, delay, ...args) => {
        const id = nativeSetTimeout(() => {
            live.timeouts.delete(id);
            if (typeof fn === 'function') fn(...args);
        }, delay);
        live.timeouts.set(id, Number(delay) || 0);
        return id;
    };
    globalThis.clearTimeout = (id) => {
        live.timeouts.delete(id);
        return nativeClearTimeout(id);
    };
    globalThis.setInterval = (fn, delay, ...args) => {
        const id = nativeSetInterval(fn, delay, ...args);
        live.intervals.add(id);
        return id;
    };
    globalThis.clearInterval = (id) => {
        live.intervals.delete(id);
        return nativeClearInterval(id);
    };
    globalThis.requestAnimationFrame = (fn) => {
        const id = nativeRaf((time) => {
            live.frames.delete(id);
            fn(time);
        });
        live.frames.add(id);
        return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
        live.frames.delete(id);
        return nativeCaf(id);
    };
    const track = (Base) => Base && class extends Base {
        observe(...args) {
            live.observers.add(this);
            return super.observe(...args);
        }
        disconnect() {
            live.observers.delete(this);
            return super.disconnect();
        }
    };
    globalThis.MutationObserver = track(globalThis.MutationObserver);
    if (globalThis.IntersectionObserver) globalThis.IntersectionObserver = track(globalThis.IntersectionObserver);
    if (globalThis.ResizeObserver) globalThis.ResizeObserver = track(globalThis.ResizeObserver);

    // Router.onChange subscribers live in a plain array that none of the
    // wrappers above see, so a module that subscribed again on every
    // navigation would leak there unnoticed. Counted directly.
    globalThis.__rxLive = () => ({
        routerHandlers: typeof Router === 'undefined' ? 0 : Router._handlers.length,
        observers: live.observers.size,
        intervals: live.intervals.size,
        timeouts: live.timeouts.size,
        frames: live.frames.size,
        listeners: live.listeners.filter((entry) => entry.target === document
            || entry.target === window
            || !(entry.target instanceof Node)
            || entry.target.isConnected).length,
    });
    globalThis.__rxSleep = (ms) => new Promise((resolve) => nativeSetTimeout(resolve, ms));
    globalThis.__rxPaint = () => new Promise((resolve) => nativeRaf(() => nativeRaf(() => resolve())));
    // A navigation's follow-up work often waits on a short timer first (Exact
    // Counts makes its first pass 1.5 s after mounting, Watch Progress 1 s).
    // A pending timer leaves the live counts unchanged, so settling on those
    // alone sampled before it fired, and its scan was billed to whichever
    // later route was running by then: off by one in either lap, depending on
    // load. Settling also waits for timers of SHORT_TIMER_MS or less to fire.
    // Longer ones (a toast's 8 s dismissal) outlive the sample by design.
    const SHORT_TIMER_MS = 2000;
    globalThis.__rxShortTimers = () => [...live.timeouts.values()]
        .filter((delay) => delay <= SHORT_TIMER_MS).length;
    globalThis.__rxSettle = async (maxMs = 4000) => {
        const started = performance.now();
        let previous = JSON.stringify(globalThis.__rxLive());
        for (;;) {
            await globalThis.__rxPaint();
            await globalThis.__rxSleep(60);
            const current = JSON.stringify(globalThis.__rxLive());
            const quiet = current === previous && globalThis.__rxShortTimers() === 0;
            if (quiet || performance.now() - started > maxMs) return;
            previous = current;
        }
    };
};

async function withTrackedHarness(fn, arg) {
    const browser = await chromium.launch({ headless: true });
    try {
        const { context, page } = await createHarnessPage(browser);
        const errors = [];
        page.on('pageerror', (error) => errors.push(String(error?.stack || error)));
        await page.evaluate(TRACKER);
        const result = await page.evaluate(fn, { body: BODY, ...(arg || {}) });
        await context.close();
        return { result, errors };
    } finally {
        await browser.close();
    }
}

const ROUTES = ['/', '/vroute001-watch.html', '/search/video?q=fixture', '/c/fixture', '/subscriptions'];

// Twenty in-app navigations, the way Rumble does them: htmx swaps the page
// body, pushes history, and fires its swap and settle events. Each sample is
// taken once the frame-scheduled work of that navigation has run.
const NAVIGATE = async ({ body, routeBodies, routes, enabled }) => {
    const harness = globalThis.__RumbleXFeatureHarness;
    if (enabled) {
        Settings._cache = { ...Settings._defaults, schemaVersion: SCHEMA_VERSION };
        Settings._ready = true;
        Settings._pendingKeys = new Set();
    } else {
        harness.resetSettings();
    }
    // Start on the route that precedes the first measured route in the loop.
    // That makes lap one exercise the same feed-to-home transition as later
    // laps instead of under-counting work because it began on a watch page.
    const initialRoute = routes[routes.length - 1];
    document.body.innerHTML = routeBodies[initialRoute] || body;
    history.replaceState({}, '', initialRoute);
    Router.init();
    harness.featureRuntime.start();
    await globalThis.__rxPaint();
    const baseline = globalThis.__rxLive();
    const initErrors = [];
    for (const feature of harness.features) {
        try { feature.init(); } catch (error) { initErrors.push(`${feature.id}: ${error?.message || error}`); }
    }
    await globalThis.__rxSleep(400);
    RxPerfBudget.clear();
    const samples = [];
    let previous = {};
    for (let i = 0; i < 20; i += 1) {
        const route = routes[i % routes.length];
        document.body.innerHTML = routeBodies[route] || body;
        history.pushState({}, '', route);
        document.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
        document.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
        await globalThis.__rxPaint();
        await globalThis.__rxSleep(150);
        await globalThis.__rxSettle();
        const scans = RxPerfBudget.scans();
        const delta = {};
        for (const [module, count] of Object.entries(scans)) {
            if (count - (previous[module] || 0)) delta[module] = count - (previous[module] || 0);
        }
        previous = scans;
        samples.push({ i, route, ...globalThis.__rxLive(), scans: delta });
    }
    for (const feature of harness.features) {
        try { feature.destroy(); } catch {}
    }
    await globalThis.__rxSleep(50);
    const result = {
        baseline,
        samples,
        destroyed: globalThis.__rxLive(),
        initErrors,
        moduleIds: harness.features.map((feature) => feature.id),
        attributed: Object.keys(RxPerfBudget.scans()),
    };
    harness.featureRuntime.stop();
    return result;
};

const HANDLES = ['routerHandlers', 'observers', 'intervals', 'timeouts', 'frames', 'listeners'];
const handlesOf = (sample) => Object.fromEntries(HANDLES.map((field) => [field, sample[field]]));
const sum = (samples, field) => samples.reduce((total, sample) => total + sample[field], 0);
const scanTotals = (samples) => {
    const totals = {};
    for (const sample of samples) {
        for (const [module, count] of Object.entries(sample.scans)) totals[module] = (totals[module] || 0) + count;
    }
    return totals;
};

test('twenty route transitions return live handles to baseline and never multiply scan work', async () => {
    test.setTimeout(120_000);
    const { result, errors } = await withTrackedHarness(NAVIGATE, {
        routes: ROUTES,
        routeBodies: ROUTE_BODIES,
        enabled: true,
    });
    expect(errors).toEqual([]);
    expect(result.initErrors).toEqual([]);
    expect(result.samples).toHaveLength(20);

    // Positive control: the defaults really do mount work, and it really does
    // run on navigation, so the flat lines below are not an idle page.
    expect(result.samples[0].observers).toBeGreaterThan(10);
    expect(result.samples[0].listeners).toBeGreaterThan(result.baseline.listeners);
    expect(Object.keys(scanTotals(result.samples)).length).toBeGreaterThan(3);

    // Each route's fourth visit holds no more than its first did. A handle that
    // survives a navigation shows up here as a count that climbs every lap.
    const firstLap = result.samples.slice(0, ROUTES.length);
    const lastLap = result.samples.slice(-ROUTES.length);
    for (let index = 0; index < ROUTES.length; index += 1) {
        const first = firstLap[index];
        const last = lastLap[index];
        for (const field of ['routerHandlers', 'observers', 'intervals', 'listeners']) {
            expect(last[field], `${field} on ${last.route}: first visit ${first[field]}, fourth ${last[field]}`)
                .toBeLessThanOrEqual(first[field]);
        }
    }
    // Frames never queue up across navigations, and pending timers drain
    // rather than accumulate.
    expect(result.samples.every((sample) => sample.frames === 0)).toBe(true);
    expect(sum(lastLap, 'timeouts')).toBeLessThanOrEqual(sum(firstLap, 'timeouts'));

    // Scan work per lap stays flat per module. Work that doubled on every
    // navigation would be many times the first lap by the fourth, and a leak
    // adding even one scan per navigation would be fifteen over by then.
    // SCAN_JITTER covers what frame scheduling makes nondeterministic: a scan
    // runs once per frame that saw a mutation, so async DOM work (storage
    // reads, promise chains) that lands one frame or one sample later moves a
    // scan between routes or splits one into two. Measured drift is one or two
    // scans either way on an unchanged build, never growth.
    const SCAN_JITTER = 2;
    const firstScans = scanTotals(firstLap);
    const lastScans = scanTotals(lastLap);
    for (const [module, count] of Object.entries(lastScans)) {
        expect(count, `${module} ran ${firstScans[module] || 0} scans in the first lap and ${count} in the fourth`)
            .toBeLessThanOrEqual((firstScans[module] || 0) + SCAN_JITTER);
    }

    // Every scan is attributed to a module that exists.
    expect(result.attributed.filter((id) => !result.moduleIds.includes(id))).toEqual([]);

    // Teardown returns the page to what the router alone left behind.
    expect(result.destroyed).toEqual(result.baseline);
});

test('with every module switched off, navigation adds no handles and no scans at all', async () => {
    test.setTimeout(120_000);
    const { result, errors } = await withTrackedHarness(NAVIGATE, {
        routes: ROUTES,
        routeBodies: ROUTE_BODIES,
        enabled: false,
    });
    expect(errors).toEqual([]);
    expect(result.initErrors).toEqual([]);
    // A disabled module costs nothing: no observer, timer, frame or listener
    // beyond the router's own, on any route, and no scan.
    for (const sample of result.samples) {
        expect({ route: sample.route, ...handlesOf(sample) }).toEqual({ route: sample.route, ...result.baseline });
    }
    expect(scanTotals(result.samples)).toEqual({});
    expect(result.destroyed).toEqual(result.baseline);
});

test('route-scoped modules mount after an SPA transition and leave unsupported pages clean', async () => {
    const { result, errors } = await withTrackedHarness(async ({ routeBodies }) => {
        const harness = globalThis.__RumbleXFeatureHarness;
        harness.enable('hideRelatedSidebar');
        const feature = harness.features.find((candidate) => candidate.id === 'hideRelatedSidebar');

        document.body.innerHTML = routeBodies['/'];
        history.replaceState({}, '', '/');
        Router.init();
        harness.featureRuntime.start();
        feature.init();
        const onHomeInitially = !!document.querySelector('#rx-css-hideRelatedSidebar');

        document.body.innerHTML = routeBodies['/vroute001-watch.html'];
        history.pushState({}, '', '/vroute001-watch.html');
        document.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
        document.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
        await globalThis.__rxSleep(80);
        const onWatch = !!document.querySelector('#rx-css-hideRelatedSidebar');

        let sameUrlLifecycleCalls = 0;
        const originalInit = feature.init;
        const originalDestroy = feature.destroy;
        feature.init = function (...args) {
            sameUrlLifecycleCalls += 1;
            return originalInit.apply(this, args);
        };
        feature.destroy = function (...args) {
            sameUrlLifecycleCalls += 1;
            return originalDestroy.apply(this, args);
        };
        document.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
        document.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
        await globalThis.__rxSleep(80);
        feature.init = originalInit;
        feature.destroy = originalDestroy;

        document.body.innerHTML = routeBodies['/'];
        history.pushState({}, '', '/');
        document.dispatchEvent(new CustomEvent('htmx:afterSwap', { bubbles: true }));
        document.dispatchEvent(new CustomEvent('htmx:afterSettle', { bubbles: true }));
        await globalThis.__rxSleep(80);
        const backOnHome = !!document.querySelector('#rx-css-hideRelatedSidebar');

        feature.destroy();
        harness.featureRuntime.stop();
        return { routeScoped: feature._rxRouteScoped, onHomeInitially, onWatch, sameUrlLifecycleCalls, backOnHome };
    }, { routeBodies: ROUTE_BODIES });

    expect(errors).toEqual([]);
    expect(result).toEqual({
        routeScoped: true,
        onHomeInitially: false,
        onWatch: true,
        sameUrlLifecycleCalls: 0,
        backOnHome: false,
    });
});

test('frame-scheduled scans are attributed to their module, and only an opted-in report keeps slow ones', async () => {
    const { result, errors } = await withTrackedHarness(async ({ body }) => {
        const harness = globalThis.__RumbleXFeatureHarness;
        const busy = (ms) => {
            const until = performance.now() + ms;
            while (performance.now() < until) { /* hold the frame */ }
        };
        const run = async (optIn) => {
            document.body.innerHTML = body;
            history.replaceState({}, '', '/');
            harness.enable('exactCounts');
            Settings._cache.debugPerfBudget = optIn;
            RxPerfBudget.clear();
            const feature = harness.features.find((candidate) => candidate.id === 'exactCounts');
            const original = feature._processCards;
            feature._processCards = function (...args) {
                busy(25);
                return original.apply(this, args);
            };
            feature.destroy();
            feature.init();
            await globalThis.__rxPaint();
            document.body.appendChild(document.createElement('span'));
            await globalThis.__rxPaint();
            await globalThis.__rxPaint();
            feature.destroy();
            feature._processCards = original;
            return RxPerfBudget.report();
        };
        return { off: await run(false), on: await run(true) };
    });
    expect(errors).toEqual([]);

    // Attribution is always on: the module and its time are in the tally
    // whether or not the report is enabled.
    for (const report of [result.off, result.on]) {
        const entry = report.modules.find((row) => row.module === 'exactCounts');
        expect(entry, JSON.stringify(report.modules)).toBeTruthy();
        expect(entry.scans).toBeGreaterThan(0);
        expect(entry.maxMs).toBeGreaterThanOrEqual(20);
        expect(report.budgetMs).toBe(16);
    }
    // Only the opted-in run kept the individual slow scans.
    expect(result.off.slow).toEqual([]);
    expect(result.on.slow.length).toBeGreaterThan(0);
    expect(result.on.slow[0]).toMatchObject({ module: 'exactCounts', route: 'home' });
    expect(result.on.slow[0].ms).toBeGreaterThanOrEqual(20);
    expect(typeof result.on.slow[0].key).toBe('string');
});
