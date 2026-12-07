// RumbleX platform adapter - browser extension runtime
'use strict';

(() => {
    const ext = globalThis.browser || globalThis.chrome;
    const manifest = ext.runtime.getManifest();

    function callAsync(target, method, ...args) {
        const fn = target?.[method];
        if (typeof fn !== 'function') return Promise.reject(new Error(`Extension API is unavailable: ${method}`));
        // Firefox/browser and modern Chromium expose promises. Firefox MV2's
        // chrome namespace is callback-only, so normalize both without
        // issuing the operation twice.
        if (globalThis.browser && ext === globalThis.browser) {
            try { return Promise.resolve(fn.apply(target, args)); } catch (error) { return Promise.reject(error); }
        }
        return new Promise((resolve, reject) => {
            const callback = (value) => {
                const error = ext.runtime?.lastError;
                if (error) reject(new Error(error.message || String(error)));
                else resolve(value);
            };
            try {
                const result = fn.apply(target, [...args, callback]);
                if (result && typeof result.then === 'function') result.then(resolve, reject);
            } catch (error) { reject(error); }
        });
    }

    const storage = Object.freeze({
        get(keys) {
            return callAsync(ext.storage.local, 'get', keys);
        },
        set(values) {
            return callAsync(ext.storage.local, 'set', values);
        },
        async patchSettings(patch, generation) {
            const message = { action: 'patchSettings', data: patch };
            if (Number.isInteger(generation) && generation >= 0) message.generation = generation;
            const response = await callAsync(ext.runtime, 'sendMessage', message);
            if (!response?.success) {
                const error = new Error(response?.error || 'Settings update failed');
                error.code = response?.reason || 'storage';
                error.generation = response?.generation;
                throw error;
            }
            return response.settings;
        },
        async importSettings(settings) {
            const response = await callAsync(ext.runtime, 'sendMessage', { action: 'importSettings', data: settings });
            if (!response?.success) throw new Error(response?.error || 'Settings import failed');
            return response.settings;
        },
        remove(keys) {
            return callAsync(ext.storage.local, 'remove', keys);
        },
        onChanged(listener) {
            if (typeof listener !== 'function') return () => {};
            const wrapped = (changes, areaName) => {
                if (areaName === 'local') listener(changes);
            };
            ext.storage.onChanged.addListener(wrapped);
            return () => ext.storage.onChanged.removeListener?.(wrapped);
        },
    });

    async function assetText(path) {
        const response = await fetch(ext.runtime.getURL(path));
        if (!response.ok) throw new Error(`Bundled asset failed (${response.status}): ${path}`);
        return response.text();
    }

    async function sendMessage(message) {
        return callAsync(ext.runtime, 'sendMessage', message);
    }

    function onMessage(listener) {
        if (typeof listener !== 'function') return () => {};
        ext.runtime.onMessage.addListener(listener);
        return () => ext.runtime.onMessage.removeListener?.(listener);
    }

    globalThis.RumbleXPlatform = Object.freeze({
        kind: 'extension',
        version: manifest.version,
        capabilities: Object.freeze({
            persistentBackground: true,
            managedDownloads: true,
            packagedAssets: true,
            mediabunny: true,
            muxjs: true,
            externalMessages: true,
            requestBlocking: true,
            requestBlockingMode: manifest.manifest_version === 2 ? 'firefox-webrequest' : 'chromium-dnr',
            requestBlockingRules: 7,
            streamingFileSave: typeof globalThis.showSaveFilePicker === 'function',
            // The service worker holds the CDN host permissions; a content
            // script does not, whatever the manifest declares. Probes route
            // through it so they do not depend on the CDN CORS headers.
            proxiedMediaProbe: true,
            // Activity (history, progress, bookmarks, rant archives) lives in
            // extension storage, not in rumble.com's localStorage, so clearing
            // the site's data does not take it along.
            activityStorage: true,
            // SponsorBlock 'community' mode talks to the user's own segment
            // server through the background worker, which a userscript lacks.
            segmentServer: true,
        }),
        storage,
        fetch: (...args) => fetch(...args),
        assetText,
        assetUrl: (path) => ext.runtime.getURL(path),
        sendMessage,
        onMessage,
        getManifest: () => manifest,
        t: (key) => ext.i18n?.getMessage?.(key) || '',
        migrateLegacySettings: async () => null,
    });
})();
