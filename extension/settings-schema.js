// RumbleX shared settings schema. This file is the canonical source for
// defaults and trust-boundary normalization across content, options, popup,
// background profile/Gist restores, and the generated userscript.
'use strict';

(() => {
    if (globalThis.RumbleXSettingsSchema) return;

    const SCHEMA_VERSION = 4;
    // One privacy allowlist serves the page runtime, context-menu service
    // worker, generated userscripts, and tests. Playback/navigation parameters
    // must never be added here.
    const TRACKING_QUERY_KEYS = Object.freeze([
        'e9s', 'ref', 'referrer', 'src',
        'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
        'campaign', 'mtm_source', 'mtm_medium', 'mtm_campaign',
        'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'igshid', '_ga', 'yclid',
    ]);
    // One canonical palette registry feeds the site runtime, popup, full
    // settings editor, injected settings panel, tests, and generated
    // userscripts. Keeping labels and preview swatches beside the actual
    // colours prevents the pickers from drifting away from what the page
    // renders.
    const THEMES = Object.freeze({
        catppuccin: Object.freeze({
            label: 'Catppuccin Mocha',
            base: '#1e1e2e', mantle: '#181825', crust: '#11111b',
            surface0: '#313244', surface1: '#45475a', surface2: '#585b70',
            text: '#cdd6f4', subtext: '#a6adc8', subtext0: '#6c7086',
            accent: '#89b4fa', green: '#a6e3a1', red: '#f38ba8',
            yellow: '#f9e2af', peach: '#fab387', brand: '#89b4fa',
            selectionBg: 'rgba(137,180,250,0.25)',
            hoverBg: 'rgba(49,50,68,0.3)',
        }),
        youtube: Object.freeze({
            label: 'YouTubify',
            base: '#0f0f0f', mantle: '#0f0f0f', crust: '#0f0f0f',
            surface0: '#272727', surface1: '#3f3f3f', surface2: '#535353',
            text: '#f1f1f1', subtext: '#aaaaaa', subtext0: '#717171',
            accent: '#3ea6ff', green: '#2ba640', red: '#ff0000',
            yellow: '#ffb84d', peach: '#ff8c42', brand: '#ff0000',
            selectionBg: 'rgba(62,166,255,0.25)',
            hoverBg: 'rgba(255,255,255,0.1)',
        }),
        midnight: Object.freeze({
            label: 'Midnight AMOLED',
            base: '#000000', mantle: '#000000', crust: '#000000',
            surface0: '#111111', surface1: '#1a1a1a', surface2: '#2a2a2a',
            text: '#e4e4e7', subtext: '#a1a1aa', subtext0: '#71717a',
            accent: '#818cf8', green: '#4ade80', red: '#f87171',
            yellow: '#fbbf24', peach: '#fb923c', brand: '#818cf8',
            selectionBg: 'rgba(129,140,248,0.25)',
            hoverBg: 'rgba(255,255,255,0.06)',
        }),
        rumbleGreen: Object.freeze({
            label: 'Rumble Green',
            base: '#141c0f', mantle: '#0f1509', crust: '#0a0f06',
            surface0: '#1e2a14', surface1: '#2a3a1e', surface2: '#3a4f2a',
            text: '#d6e8c4', subtext: '#a8c490', subtext0: '#6e8f56',
            accent: '#85c742', green: '#85c742', red: '#e55c5c',
            yellow: '#d4a843', peach: '#c98042', brand: '#85c742',
            selectionBg: 'rgba(133,199,66,0.25)',
            hoverBg: 'rgba(30,42,20,0.5)',
        }),
        oledGreen: Object.freeze({
            label: 'OLED Green',
            base: '#000000', mantle: '#000000', crust: '#000000',
            surface0: '#0a0f06', surface1: '#11170c', surface2: '#1b2412',
            text: '#e7f1dc', subtext: '#a8c490', subtext0: '#6e8f56',
            accent: '#85c742', green: '#85c742', red: '#e55c5c',
            yellow: '#d4a843', peach: '#c98042', brand: '#85c742',
            selectionBg: 'rgba(133,199,66,0.28)',
            hoverBg: 'rgba(133,199,66,0.08)',
        }),
        aurora: Object.freeze({
            label: 'Aurora',
            base: '#111827', mantle: '#0b1220', crust: '#070d18',
            surface0: '#1f2a44', surface1: '#2f3d5c', surface2: '#435577',
            text: '#e6f1ff', subtext: '#b2c2d6', subtext0: '#7f93ad',
            accent: '#67e8f9', green: '#5eead4', red: '#fb7185',
            yellow: '#fde68a', peach: '#fdba74', brand: '#67e8f9',
            selectionBg: 'rgba(103,232,249,0.22)',
            hoverBg: 'rgba(103,232,249,0.08)',
        }),
        ember: Object.freeze({
            label: 'Solar Ember',
            base: '#211814', mantle: '#17100e', crust: '#0d0908',
            surface0: '#35231d', surface1: '#50342a', surface2: '#6d493a',
            text: '#fff1e6', subtext: '#d4b9a8', subtext0: '#a17f6d',
            accent: '#f59e0b', green: '#84cc16', red: '#fb7185',
            yellow: '#fbbf24', peach: '#fb923c', brand: '#f59e0b',
            selectionBg: 'rgba(245,158,11,0.22)',
            hoverBg: 'rgba(245,158,11,0.09)',
        }),
    });
    const THEME_IDS = Object.freeze(Object.keys(THEMES));
    const DEFAULTS = Object.freeze({
        adNuker: true,
        theaterSplit: true,
        feedCleanup: true,
        darkEnhance: true,
        hideReposts: true,
        wideLayout: true,
        videoDownload: true,
        splitRatio: 75,
        // Theater Split's remembered layout, kept separately for live streams
        // and recorded videos: { live: { ratio, open }, vod: { ratio, open } }.
        // splitRatio is where both start and what an empty object returns to.
        theaterLayout: {},
        // A channel's own Theater layout, stored with its per-channel playback
        // preferences, wins over theaterLayout when this is on.
        theaterChannelLayout: false,
        hiddenCategories: [],
        logoToFeed: true,
        hidePremium: true,
        speedController: true,
        scrollVolume: true,
        defaultMaxVolume: false,
        autoMaxQuality: true,
        watchProgress: true,
        channelBlocker: true,
        autoTheater: false,
        liveChatEnhance: true,
        videoTimestamps: true,
        screenshotBtn: true,
        watchHistory: true,
        autoplayBlock: true,
        searchHistory: true,
        miniPlayer: true,
        videoStats: true,
        timeRemaining: false,
        loopControl: true,
        quickBookmark: true,
        commentNav: true,
        commentDrafts: true,
        rantHighlight: true,
        relatedFilter: true,
        resultsFilter: true,
        exactCounts: true,
        shareTimestamp: true,
        shortsFilter: true,
        chatAutoScroll: true,
        autoExpand: true,
        notifEnhance: true,
        quickSave: true,
        theme: 'catppuccin',
        playbackSpeed: 1.0,
        blockedChannels: [],
        // v1.8.0 additions
        fullTitles: true,
        titleFont: false,
        titleNormalizer: false,
        titleNormalizerMode: 'sentence',
        uniqueChatters: true,
        chatUserBlock: true,
        chatSpamDedup: true,
        chatExport: true,
        rantPersist: true,
        commentSort: true,
        popoutChat: true,
        keywordFilter: true,
        autoplayScheduler: false,
        chapters: true,
        sponsorBlock: true,
        // Large below-player workspaces stay opt-in. The compact Player Tools
        // disclosure remains available by default without pushing the native
        // watch actions and description below a stack of RumbleX panels.
        videoClips: false,
        liveDVR: false,
        subtitleSidecar: false,
        // Read Rumble's own caption tracks off the embed payload. One extra
        // request per watch page, on an endpoint the downloader already calls.
        subtitleNativeTracks: true,
        transcripts: false,
        audioOnly: true,
        batchDownload: false,
        blockedChatters: [],
        blockedKeywords: [],
        sponsorSegments: {},
        autoplayQueue: [],
        // v1.9.0 — Rumble Enhancement Suite port
        // Interactive modules
        autoHideHeader: false,
        autoHideNavSidebar: false,
        autoLike: false,
        autoLoadComments: true,
        fullWidthPlayer: false,
        ambientPlayer: false,
        adaptiveLiveLayout: true,
        commentBlocking: true,
        siteThemeSync: false,
        siteTheme: 'system',
        blockedCommenters: [],
        // Main Page Layout (CSS hide-X toggles — all default OFF)
        widenSearchBar: false,
        hideUploadIcon: false,
        hideHeaderAd: false,
        hideProfileBacksplash: false,
        hideFeaturedBanner: false,
        hideEditorPicks: false,
        hideTopLiveCategories: false,
        hidePremiumRow: false,
        hideHomepageAd: false,
        hideForYouRow: false,
        hideGamingRow: false,
        hideFinanceRow: false,
        hideLiveRow: false,
        hideFeaturedPlaylistsRow: false,
        hideSportsRow: false,
        hideViralRow: false,
        hidePodcastsRow: false,
        hideLeaderboardRow: false,
        hideVlogsRow: false,
        hideNewsRow: false,
        hideScienceRow: false,
        hideMusicRow: false,
        hideEntertainmentRow: false,
        hideCookingRow: false,
        hideFooter: false,
        // Video Page Layout
        hideRelatedOnLive: false,
        hideRelatedSidebar: false,
        widenContent: false,
        hideVideoDescription: false,
        hidePausedVideoAds: false,
        // Player Controls
        hideRewindButton: false,
        hideFastForwardButton: false,
        hideCCButton: false,
        hideAutoplayButton: false,
        hideTheaterButton: false,
        hidePipButton: false,
        hideFullscreenButton: false,
        hidePlayerRumbleLogo: false,
        hidePlayerGradient: false,
        // Video Buttons
        hideLikeDislikeButton: false,
        hideShareButton: false,
        hideRepostButton: false,
        hideEmbedButton: false,
        hideSaveButton: false,
        hideCommentButton: false,
        hideReportButton: false,
        hidePremiumJoinButtons: false,
        // Comments
        moveReplyButton: false,
        hideCommentReportLink: false,
        // Chat
        cleanLiveChat: false,

        // ── v2.0.0 — Schema v2, Core Engine, Settings Superset ──
        schemaVersion: SCHEMA_VERSION,
        // Core & theming
        denseMode: true,
        reducedMotion: false,
        glassIntensity: 'medium',
        accentColor: 'rumbleGreen',
        legacyKeyboardNav: false,
        debugSelectorTelemetry: false,
        // v3.20.0 — Per-feature error log ring buffer (Observability workstream)
        // Default OFF; when ON, feature init failures land in rx_error_log
        // for export via the options page. Local-only — never shipped remotely.
        debugErrorLog: false,
        // Per-module frame-scan budget. The tallies are always kept in memory;
        // this keeps the scans that ran past one frame and lets Options export
        // them. Local-only, never shipped remotely.
        debugPerfBudget: false,
        // Layout & UI cleanup
        hideThumbnails: false,
        hideThumbnailsFeeds: false,
        hideThumbnailsRelated: false,
        realFramePreviews: false,
        compactAccountPagination: false,
        homeCleanupPreset: 'none',
        pageDensity: 'dense',
        // Player
        qualityMode: 'best',
        // Resolution bounds for AutoMaxQuality. 'auto' means "no bound".
        qualityCeiling: 'auto',
        qualityFloor: 'auto',
        stallRecovery: true,
        perChannelVolumeMemory: false,
        autoplayBlockMode: 'relatedEndpointAndPlayer',
        clipExportFormat: 'mp4',
        // 'localOnly' keeps SponsorBlock segments on this device. 'community'
        // also looks segments up on, and sends them to, a SponsorBlock-
        // compatible server the user runs. Nothing is requested until the
        // address below is filled in; no address ships with RumbleX.
        segmentSkipMode: 'localOnly',
        segmentServerUrl: '',
        // The private userID the user's server keys submissions by. Made only
        // when the user presses Generate (or types one), and treated as a
        // credential: left out of ordinary exports.
        segmentSubmitterId: '',
        // Per-category skip behavior: 'auto' | 'once' | 'notice'. Absent
        // categories fall back to auto-skip.
        sponsorCategoryBehavior: {},
        sponsorSkipUndo: true,
        // Cumulative seconds skipped, shown in the panel. Local only.
        sponsorTimeSaved: 0,
        // Drop locally-marked segments from downloads. Off by default: it
        // changes the bytes you get, so it has to be asked for.
        sponsorTrimDownloads: false,
        // Downloads & archives
        downloadManagerEnabled: true,
        downloadQualityPreference: 'best',
        downloadIncludeMetadata: true,
        downloadIncludeThumbnail: false,
        downloadLiveStreams: false,
        downloadShorts: true,
        downloadConcurrency: 2,
        downloadProbeCacheTtlHours: 24,
        downloadMuxerEngine: 'mediabunnyWebCodecs',
        audioExtractionMode: 'browserIfSupported',
        externalPlayerEnabled: false,
        externalPlayerTemplate: '',
        channelArchiveEnabled: false,
        channelArchiveFilterClips: false,
        channelArchiveMaxItems: 50,
        // v3.21.0 — Max-height cap for channel archive downloads.
        // Allowed: 'best' | '2160' | '1440' | '1080' | '720' | '480' | '360'.
        // The discoverer picks the highest direct-MP4 quality at or below this height.
        channelArchiveMaxHeight: 'best',
        // v3.24.0 — Subfolder name (relative to user's default Downloads folder).
        // Sanitized SW-side: alphanumerics + ` _-.` only; '..' segments stripped.
        channelArchiveSubfolder: 'RumbleX',
        // v3.19.0 — In-page "Archive channel" button on /c/<slug> + /user/<slug>
        channelArchiveButton: true,
        // Feed, filtering & moderation
        shortsFilterScope: 'everywhere',
        blockedChannelsMeta: [],
        blockedKeywordsMode: 'literal',
        filterPreviewBadges: true,
        politicsFilterPreset: 'off',
        remoteCosmeticRules: false,
        remoteCosmeticRulesChannel: 'stable',
        // Live chat & rants
        chatMentionHighlight: true,
        chatHighlightKeywords: [],
        chatHighlightSound: false,
        chatMentionAutocomplete: true,
        chatNicknames: {},
        chatReadability: false,
        chatFontScale: 100,
        chatShowDeleted: false,
        chatClickToMention: true,
        chatParticipantsList: false,
        chatUsernameColors: 'deterministic',
        chatTimedMutes: true,
        chatMuteDurations: [15, 30, 60, 240],
        rantStatsPanel: true,
        rantExportFormat: 'csvJson',
        rantTierFilter: 0,
        rantStickyHighValue: true,
        multiStreamViewer: false,
        // Comments
        commentThreadView: false,
        commentSearch: false,
        commentMuteDurations: [1440, 10080],
        commentExport: false,
        // Automation, creator & integrations
        bulkUnsubscribeEnabled: false,
        bulkUnsubscribeDryRun: true,
        channelNotifierEnabled: false,
        // Which events the notifier raises, once the master switch above is on.
        channelNotifierLive: true,
        channelNotifierUploads: true,
        discordWebhookUrl: '',
        rssExportEnabled: false,
        creatorMode: false,
        // Rumble's Live Stream API, read into the Creator Program panel while
        // it is on screen. Off until the creator turns it on and adds a URL.
        liveStreamApiMetrics: false,
        // Created at rumble.com/account/livestream-api. It carries the
        // account's API key, so it is a secret: never sent to the page, never
        // in an ordinary export.
        liveStreamApiUrl: '',
        uploaderMetadataFill: false,
        studioSceneTools: false,
        obsAlertExport: false,
        // Privacy, data & backup
        stripTrackingParams: true,
        privacyReport: true,
        activeProfileId: 'default',
        backupHistory: true,
        backupHistoryLimit: 10,
        encryptedGistSync: false,
        // v3.17.0 — Encrypted Gist Sync credentials. Token is a GitHub PAT
        // with the `gist` scope. Gist ID is set once on first push (or filled
        // manually if syncing from an existing gist). Passphrase is NEVER
        // stored — user enters it on every push/pull.
        encryptedGistSyncToken: '',
        encryptedGistSyncId: '',

        // ── v3.1.0 — Rumble Shorts (Feb 2026) + Wallet (Jan 2026) ──
        disableShortsFeed: false,    // redirects /shorts → /subscriptions when ON
        hideWalletTipButton: false,  // hides per-creator tip jar button

        // ── v3.5.0 — chrome.contextMenus integration ──
        contextMenusEnabled: true,

        // ── v3.7.0 — chrome.sidePanel integration ──
        // Default OFF; users opt in from the popup. Once on, clicking the
        // toolbar icon opens the persistent side panel instead of the popup.
        sidePanelEnabled: false,

        // ── v3.9.0 — Channel Notifier ──
        // Array of channel objects: { url, name, lastSeenVideoId, lastChecked,
        //   isLive, etag }. Populated through the options-page UI.
        watchedChannels: [],
        // Poll interval in minutes. chrome.alarms enforces a 1-minute floor in
        // Chrome MV3 — anything lower is silently clamped.
        channelNotifierIntervalMin: 30,

        // ── v3.26.0 — File System Access folder picker (BatchDownload) ──
        // Display label of the most recently picked folder. Empty string means
        // "no folder picked, use chrome.downloads.download() default path".
        // The actual FileSystemDirectoryHandle is NOT JSON-serializable and is
        // persisted separately in IndexedDB (db: rx-fs-access, store: handles).
        // Chrome / Edge only; Firefox MV2 ignores the setting and uses the
        // chrome.downloads path unconditionally.
        batchDownloadFolderName: '',

        // ── v3.26.0 — Offline resilience for Channel Archive queue ──
        // When ON (default), the archive-queue alarm tick short-circuits while
        // navigator.onLine is false so jobs aren't burned on guaranteed-fail
        // network ops. Resumes automatically on the first online tick.
        archiveQueuePauseOnOffline: true,
    });
    const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
    const SECRET_SETTING_KEYS = Object.freeze([
        'discordWebhookUrl',
        'encryptedGistSyncToken',
        'encryptedGistSyncId',
        'liveStreamApiUrl',
        'segmentSubmitterId',
    ]);
    const SECRET_SETTING_KEY_SET = new Set(SECRET_SETTING_KEYS);
    const DIAGNOSTIC_SECRET_KEY_RE = /(?:authorization|cookie|credential|password|passphrase|secret|bearer|webhook|access[_-]?token|refresh[_-]?token|api[_-]?key|private[_-]?key|signature|signed[_-]?url|github[_-]?pat)/i;
    const STRING_ARRAYS = new Set([
        'blockedChannels', 'blockedChatters', 'blockedKeywords', 'blockedCommenters',
    ]);
    const ENUM_VALUES = Object.freeze({
        theme: THEME_IDS,
        siteTheme: ['system', 'dark', 'light'],
        glassIntensity: ['low', 'medium', 'high'],
        homeCleanupPreset: ['none', 'focused', 'minimal', 'custom'],
        pageDensity: ['dense', 'normal', 'showcase'],
        qualityMode: ['best', 'lowest', 'manual', 'bandwidthSaver'],
        qualityCeiling: ['auto', '2160', '1440', '1080', '720', '480', '360'],
        qualityFloor: ['auto', '2160', '1440', '1080', '720', '480', '360'],
        autoplayBlockMode: ['off', 'relatedEndpointAndPlayer', 'playerOnly'],
        clipExportFormat: ['mp4', 'webm', 'manifestOnly'],
        segmentSkipMode: ['localOnly', 'community'],
        downloadQualityPreference: ['best', '1080p', '720p', '480p', 'lowest', 'askInline'],
        downloadMuxerEngine: ['muxjs', 'mediabunnyWebCodecs'],
        audioExtractionMode: ['off', 'browserIfSupported', 'companion', 'external'],
        channelArchiveMaxHeight: ['best', '2160', '1440', '1080', '720', '480', '360'],
        shortsFilterScope: ['everywhere', 'feedOnly', 'searchOnly', 'off'],
        blockedKeywordsMode: ['literal', 'regex', 'wildcard'],
        politicsFilterPreset: ['off', 'reduce', 'hide'],
        remoteCosmeticRulesChannel: ['stable', 'preview'],
        chatUsernameColors: ['off', 'deterministic', 'tiered'],
        titleNormalizerMode: ['sentence', 'title'],
        rantExportFormat: ['csvJson', 'csv', 'json'],
    });
    const NUMERIC_BOUNDS = Object.freeze({
        splitRatio: [20, 95], playbackSpeed: [0.1, 4],
        downloadConcurrency: [1, 8], downloadProbeCacheTtlHours: [0, 168],
        channelArchiveMaxItems: [1, 500], rantTierFilter: [0, 1_000_000],
        backupHistoryLimit: [1, 50], channelNotifierIntervalMin: [1, 1440],
    });
    const HIDDEN_CATEGORIES = new Set([
        'editor-picks', 'shorts', 'continue-watching', 'top-live',
        'premium-videos', 'personal-recommendations', 'reposts',
        'gaming', 'finance', 'live-videos', 'featured-playlists',
        'sports', 'viral', 'podcasts', 'leaderboard', 'vlogs',
        'news', 'science', 'music', 'entertainment', 'cooking',
    ]);
    // Extended beyond SponsorBlock's original five. These segments are marked
    // locally by the person watching, so the taxonomy is theirs to choose;
    // `spoiler`, `loudNoise` and `flashingLights` are the three most-requested
    // additions upstream and the last one is an accessibility need, not a
    // preference.
    const SPONSOR_CATEGORIES = new Set([
        'sponsor', 'intro', 'outro', 'selfpromo', 'interaction',
        'spoiler', 'loudNoise', 'flashingLights',
    ]);
    const SPONSOR_BEHAVIORS = new Set(['auto', 'once', 'notice']);
    // RumbleX categories a stock SponsorBlock server also knows. These are the
    // only ones looked up on or sent to the user's segment server; the
    // RumbleX-only categories above stay on this device.
    const SEGMENT_SERVER_CATEGORIES = Object.freeze(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro']);

    function isPlainObject(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
        const proto = Object.getPrototypeOf(value);
        return proto === Object.prototype || proto === null;
    }

    function safeString(value, max = 2_000) {
        return typeof value === 'string'
            ? value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, max)
            : null;
    }

    function cloneSafe(value, depth = 0) {
        if (depth > 8) return undefined;
        if (value == null || typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
        if (typeof value === 'string') return value.slice(0, 20_000);
        if (Array.isArray(value)) {
            if (value.length > 10_000) return undefined;
            const out = [];
            for (const item of value) {
                const safe = cloneSafe(item, depth + 1);
                if (safe !== undefined) out.push(safe);
            }
            return out;
        }
        if (!isPlainObject(value)) return undefined;
        const out = {};
        for (const [key, child] of Object.entries(value)) {
            if (FORBIDDEN_KEYS.has(key) || Object.keys(out).length >= 2_000) continue;
            const safe = cloneSafe(child, depth + 1);
            if (safe !== undefined) out[key] = safe;
        }
        return out;
    }

    function safeRumbleUrl(value) {
        const text = safeString(value, 2_000);
        if (!text) return null;
        try {
            const parsed = new URL(text);
            return parsed.protocol === 'https:' && /(^|\.)rumble\.com$/i.test(parsed.hostname)
                ? parsed.href
                : null;
        } catch { return null; }
    }

    // The channel notifier POSTs a Discord-shaped `{ content }` payload, so any
    // non-Discord destination is already broken at the protocol level. Treating
    // this as a free string let a crafted backup, snapshot, or Gist pull install
    // an arbitrary outbound endpoint for followed-channel activity.
    function safeWebhookUrl(value) {
        const text = safeString(value, 500);
        if (!text) return null;
        try {
            const parsed = new URL(text);
            if (parsed.protocol !== 'https:') return null;
            if (parsed.username || parsed.password) return null;
            if (!/^(?:(?:canary|ptb)\.)?discord(?:app)?\.com$/i.test(parsed.hostname)) return null;
            if (!/^\/api\/webhooks\/[^/]+\/[^/]+$/.test(parsed.pathname)) return null;
            return parsed.origin + parsed.pathname;
        } catch { return null; }
    }

    // Rumble's Live Stream API URL: HTTPS, Rumble's own host, the API path and
    // a key, rebuilt from those parts so nothing else rides along. Rumble does
    // not publish the exact path, only that the URL is made on the account's
    // Live Stream API page, so anything under /-livestream-api/ is accepted.
    function safeLiveStreamApiUrl(value) {
        const text = safeString(value, 600);
        if (!text) return null;
        try {
            const parsed = new URL(text);
            if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null;
            if (!/^(?:www\.)?rumble\.com$/i.test(parsed.hostname)) return null;
            if (!/^\/-livestream-api\/[A-Za-z0-9_-]{1,60}$/.test(parsed.pathname)) return null;
            const key = parsed.searchParams.get('key');
            if (!key || !/^[A-Za-z0-9_.~-]{8,300}$/.test(key)) return null;
            return `https://rumble.com${parsed.pathname}?key=${encodeURIComponent(key)}`;
        } catch { return null; }
    }

    // The address of a SponsorBlock-compatible server the user runs, reduced
    // to scheme, host, port and an optional path prefix. Credentials, a query
    // or a fragment make it invalid rather than being quietly dropped, so what
    // is stored is exactly what gets contacted. SponsorBlock's own public
    // servers (ajay.app, ajay.pw) are refused: derived Rumble keys must never
    // be sent there, whatever a backup or a typo says.
    function safeSegmentServerUrl(value) {
        const text = safeString(value, 400);
        if (!text) return null;
        const trimmed = text.trim();
        if (!trimmed || /[?#\s\\]/.test(trimmed)) return null;
        try {
            const parsed = new URL(trimmed);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
            if (parsed.username || parsed.password) return null;
            const host = parsed.hostname.toLowerCase().replace(/\.+$/, '');
            if (!host) return null;
            if (/(?:^|\.)ajay\.(?:app|pw)$/.test(host)) return null;
            const path = parsed.pathname.replace(/\/+$/, '');
            if (!/^(?:\/[A-Za-z0-9._~%-]+)*$/.test(path)) return null;
            const out = parsed.origin + path;
            return out.length <= 200 ? out : null;
        } catch { return null; }
    }

    // A stock server wants a userID of at least 30 characters. Generated ids
    // are 36 base64url characters; anything outside this shape is refused.
    function safeSegmentSubmitterId(value) {
        return typeof value === 'string' && /^[A-Za-z0-9_-]{30,64}$/.test(value) ? value : null;
    }

    function redactPathSegment(segment) {
        if (!segment) return '';
        let decoded = segment;
        try { decoded = decodeURIComponent(segment); } catch {}
        if (/^(?:embedJS|u[0-4]|hls-vod|playlist(?:\.m3u8)?|master(?:\.m3u8)?|manifest(?:\.m3u8)?|video|videos|clip|clips)$/i.test(decoded)) {
            return decoded;
        }
        const extension = decoded.match(/\.(?:m3u8|mp4|webm|m4a|ts|tar|json)$/i)?.[0] || '';
        return '[redacted]' + extension;
    }

    // Shared export boundary for reports and diagnostics. URL paths are
    // intentionally treated as secret-bearing because Discord webhooks and
    // signed media links both put usable credentials in path segments.
    function redactUrl(raw) {
        const value = String(raw || '').slice(0, 4096);
        try {
            const parsed = new URL(value);
            if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '[redacted-url]';
            const path = parsed.pathname.split('/').map(redactPathSegment).join('/');
            const rawQueryKeys = parsed.searchParams.size === 1 && parsed.searchParams.has('params')
                ? String(parsed.searchParams.get('params') || '').split(',')
                : [...parsed.searchParams.keys()];
            const queryKeys = [...new Set(rawQueryKeys)]
                .map((key) => key === '[redacted]' || DIAGNOSTIC_SECRET_KEY_RE.test(key)
                    ? '[redacted]'
                    : key.replace(/[^a-z0-9_.-]/gi, '').slice(0, 32))
                .filter(Boolean)
                .slice(0, 12);
            const query = queryKeys.length ? '?params=' + encodeURIComponent(queryKeys.join(',')) : '';
            return parsed.origin + (path || '/') + query;
        } catch {
            return '[redacted-url]';
        }
    }

    function sanitizeDiagnosticText(raw, max = 1200) {
        let value = String(raw || '').slice(0, Math.max(0, Number(max) || 0));
        value = value.replace(/https?:\/\/[^\s<>"')]+/gi, (url) => redactUrl(url));
        value = value.replace(/\b(?:bearer\s+)[a-z0-9._~+\/-]+=*/gi, 'Bearer [redacted]');
        value = value.replace(/\b(authorization|cookie|password|passphrase|secret|webhook|access[_-]?token|refresh[_-]?token|api[_-]?key|signature)\s*[:=]\s*[^\s,;]+/gi, '$1=[redacted]');
        value = value.replace(/\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+\b/gi, '[redacted-token]');
        value = value.replace(/\b(?:github_pat_|gh[pousr]_)[a-z0-9_=-]+\b/gi, '[redacted-token]');
        value = value.replace(/\b[a-z0-9+\/_=-]{48,}\b/gi, '[redacted-token]');
        return value;
    }

    function sanitizeDiagnosticValue(value, key = '', depth = 0) {
        if (DIAGNOSTIC_SECRET_KEY_RE.test(key)) return '[redacted]';
        if (depth > 5) return '[truncated]';
        if (value == null || typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value === 'string') {
            if (/url$/i.test(key) || /^(?:url|href|src)$/i.test(key)) return redactUrl(value);
            return sanitizeDiagnosticText(value);
        }
        if (Array.isArray(value)) {
            return value.slice(0, 30).map((item) => sanitizeDiagnosticValue(item, key, depth + 1));
        }
        if (typeof value === 'object') {
            const out = {};
            for (const [childKey, childValue] of Object.entries(value).slice(0, 40)) {
                const safeKey = sanitizeDiagnosticText(childKey, 80);
                out[safeKey] = sanitizeDiagnosticValue(childValue, childKey, depth + 1);
            }
            return out;
        }
        return sanitizeDiagnosticText(value);
    }

    // Settings that leave extension-local storage exclude credentials unless a
    // user explicitly asks for a credential-bearing file backup. Remote Gist
    // sync always uses the default and therefore never encrypts its own token,
    // target id, or Discord webhook into the remote payload.
    function sanitizeSettingsForTransport(input, { includeCredentials = false } = {}) {
        const normalized = normalizeStored(input, DEFAULTS);
        const out = {};
        for (const [key, value] of Object.entries(normalized)) {
            if (!includeCredentials && SECRET_SETTING_KEY_SET.has(key)) continue;
            const safe = cloneSafe(value);
            if (safe !== undefined) out[key] = safe;
        }
        return out;
    }

    function normalizeDurations(value) {
        return Array.isArray(value)
            ? [...new Set(value.filter((item) => Number.isFinite(item))
                .map((item) => Math.round(item))
                .filter((item) => item >= 1 && item <= 525_600))].slice(0, 50)
            : null;
    }

    function migrate(input) {
        if (!isPlainObject(input)) return {};
        const current = Number(input.schemaVersion) || 0;
        if (current >= SCHEMA_VERSION) return input;
        const out = { ...input };
        if ('keyboardNav' in out && !('legacyKeyboardNav' in out)) {
            out.legacyKeyboardNav = !!out.keyboardNav;
        }
        delete out.keyboardNav;
        // v3 - `bookmarks` and `settingsProfiles` were schema keys that nothing
        // ever read. The real collections live in their own storage buckets
        // (`rx_bookmarks`, `rx_settings_profiles`), so these two only ever
        // rendered decorative controls in Options. Drop them explicitly so an
        // upgraded profile is cleaned deterministically.
        delete out.bookmarks;
        delete out.settingsProfiles;
        // v4 - the default muxer engine moved from mux.js to Mediabunny. Every
        // save persists the whole cache, so an existing install carries
        // `muxjs` explicitly and a default change alone would never reach it.
        // Rewrite the old default; a deliberate choice is indistinguishable
        // from a persisted default here, and the engine dispatch still falls
        // back to mux.js automatically wherever WebCodecs is unavailable, so
        // the worst case for someone who did choose mux.js is that the
        // fallback returns them to it.
        if (current < 4 && out.downloadMuxerEngine === 'muxjs') {
            out.downloadMuxerEngine = 'mediabunnyWebCodecs';
        }
        out.schemaVersion = SCHEMA_VERSION;
        return out;
    }

    function normalize(input, defaults = DEFAULTS) {
        if (!isPlainObject(input) || !isPlainObject(defaults)) return {};
        const out = {};
        for (const [key, value] of Object.entries(input)) {
            if (!Object.hasOwn(defaults, key) || FORBIDDEN_KEYS.has(key)) continue;
            const expected = defaults[key];
            if (key === 'hiddenCategories') {
                if (Array.isArray(value)) out[key] = [...new Set(value.filter((item) => HIDDEN_CATEGORIES.has(item)))];
                continue;
            }
            if (STRING_ARRAYS.has(key)) {
                if (Array.isArray(value)) {
                    out[key] = [...new Set(value.map((item) => safeString(item, 500)).filter(Boolean))].slice(0, 2_000);
                }
                continue;
            }
            if (key === 'discordWebhookUrl') {
                const webhook = safeWebhookUrl(value);
                out[key] = webhook || '';
                continue;
            }
            if (key === 'liveStreamApiUrl') {
                out[key] = safeLiveStreamApiUrl(value) || '';
                continue;
            }
            if (key === 'segmentServerUrl') {
                out[key] = safeSegmentServerUrl(value) || '';
                continue;
            }
            if (key === 'segmentSubmitterId') {
                out[key] = safeSegmentSubmitterId(value) || '';
                continue;
            }
            if (key === 'autoplayQueue') {
                if (Array.isArray(value)) out[key] = [...new Set(value.map(safeRumbleUrl).filter(Boolean))].slice(0, 500);
                continue;
            }
            if (key === 'watchedChannels') {
                if (!Array.isArray(value)) continue;
                out[key] = value.slice(0, 500).flatMap((item) => {
                    if (!isPlainObject(item)) return [];
                    const url = safeRumbleUrl(item.url);
                    const name = safeString(item.name, 300);
                    if (!url) return [];
                    return [{
                        url,
                        name: name || url,
                        lastSeenVideoId: safeString(item.lastSeenVideoId, 120),
                        isLive: !!item.isLive,
                        lastChecked: Number.isFinite(item.lastChecked) && item.lastChecked >= 0
                            ? Math.round(item.lastChecked)
                            : null,
                    }];
                });
                continue;
            }
            if (key === 'chatMuteDurations' || key === 'commentMuteDurations') {
                const durations = normalizeDurations(value);
                if (durations) out[key] = durations;
                continue;
            }
            // A restored profile must not be able to invent categories or
            // behaviors; anything unrecognized is dropped rather than carried.
            // Local aliases for chat names. Bounded on both sides so a crafted
            // restore cannot smuggle in a huge map or unprintable text.
            if (key === 'chatNicknames') {
                if (!isPlainObject(value)) continue;
                const nicks = {};
                for (const [who, alias] of Object.entries(value).slice(0, 500)) {
                    const name = safeString(who, 80);
                    const label = safeString(alias, 40);
                    if (name && label) nicks[name.toLowerCase()] = label;
                }
                out[key] = nicks;
                continue;
            }
            // Only the two kinds and the two fields. The ratio stays inside
            // the range the divider itself allows, so a restored backup cannot
            // open Theater with the video or the panel squeezed to nothing.
            if (key === 'theaterLayout') {
                if (!isPlainObject(value)) continue;
                const kinds = (source) => {
                    const layout = {};
                    for (const kind of ['live', 'vod']) {
                        const entry = source[kind];
                        if (!isPlainObject(entry)) continue;
                        const clean = {};
                        const ratio = Number(entry.ratio);
                        if (Number.isFinite(ratio)) clean.ratio = Math.round(Math.min(80, Math.max(30, ratio)));
                        if (typeof entry.open === 'boolean') clean.open = entry.open;
                        if (Object.keys(clean).length) layout[kind] = clean;
                    }
                    return layout;
                };
                const layout = kinds(value);
                // Per-channel layouts: channel slugs as Rumble writes them in
                // /c/<slug> and /user/<slug>, lower-cased, at most 200.
                if (isPlainObject(value.channels)) {
                    const channels = {};
                    for (const [slug, entry] of Object.entries(value.channels).slice(0, 200)) {
                        const safeSlug = String(slug).toLowerCase();
                        if (!/^[a-z0-9._-]{1,80}$/.test(safeSlug) || !isPlainObject(entry)) continue;
                        const clean = kinds(entry);
                        if (Object.keys(clean).length) channels[safeSlug] = clean;
                    }
                    if (Object.keys(channels).length) layout.channels = channels;
                }
                out[key] = layout;
                continue;
            }
            if (key === 'sponsorCategoryBehavior') {
                if (!isPlainObject(value)) continue;
                const behavior = {};
                for (const [category, mode] of Object.entries(value).slice(0, 64)) {
                    if (SPONSOR_CATEGORIES.has(category) && SPONSOR_BEHAVIORS.has(mode)) behavior[category] = mode;
                }
                out[key] = behavior;
                continue;
            }
            if (key === 'sponsorSegments') {
                if (!isPlainObject(value)) continue;
                const segments = {};
                for (const [videoId, list] of Object.entries(value).slice(0, 1_000)) {
                    if (!/^v[a-z0-9]+$/i.test(videoId) || !Array.isArray(list)) continue;
                    const safeList = list.slice(0, 200).flatMap((segment) => {
                        if (!isPlainObject(segment)) return [];
                        const start = Number(segment.start);
                        const end = Number(segment.end);
                        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > 604_800) return [];
                        return [{
                            start,
                            end,
                            category: SPONSOR_CATEGORIES.has(segment.category) ? segment.category : 'sponsor',
                        }];
                    });
                    if (safeList.length) segments[videoId] = safeList;
                }
                out[key] = segments;
                continue;
            }
            if (key === 'schemaVersion') {
                out[key] = SCHEMA_VERSION;
                continue;
            }
            if (ENUM_VALUES[key]) {
                if (ENUM_VALUES[key].includes(value)) out[key] = value;
                continue;
            }
            if (NUMERIC_BOUNDS[key]) {
                if (typeof value !== 'number' || !Number.isFinite(value)) continue;
                const [min, max] = NUMERIC_BOUNDS[key];
                out[key] = Math.min(max, Math.max(min, value));
                continue;
            }
            const safe = cloneSafe(value);
            if (safe === undefined) continue;
            if (Array.isArray(expected)) {
                if (Array.isArray(safe)) out[key] = safe;
            } else if (expected && typeof expected === 'object') {
                if (isPlainObject(safe)) out[key] = safe;
            } else if (typeof safe === typeof expected) {
                out[key] = safe;
            }
        }
        return out;
    }

    // Keys that are declared and persisted but that no runtime code reads yet.
    //
    // Every one of these once rendered a fully live control in the Options page,
    // so a user could flip it, see it save, and get no behavior change — the
    // toggle silently did nothing. That is a trust defect, not a cosmetic one.
    // Options renders anything listed here as explicitly "not implemented yet"
    // and refuses to pretend otherwise, and `scripts/check-settings-consumers.js`
    // asserts this list matches the real set of unread keys exactly, in both
    // directions. Wiring a key to real behavior means deleting it from here; the
    // guard fails until you do, and it also fails if a key stops being read.
    const UNIMPLEMENTED = Object.freeze({
        // Appearance preferences the theme engine does not consult.
        glassIntensity: 'Theme engine applies a fixed glass treatment.',
        accentColor: 'Theme engine applies the active theme accent.',
        // Playback preferences with no consumer.

        // Download and export preferences the download pipeline ignores.
        clipExportFormat: 'Clip export always writes MP4.',
        downloadQualityPreference: 'Downloader always offers every rendition.',
        downloadLiveStreams: 'Live-stream downloads are gated by page state, not this key.',
        downloadShorts: 'Shorts downloads are gated by page state, not this key.',

        // Channel archive preferences. The archive queue reads
        // channelArchiveMaxHeight and channelArchiveSubfolder, but not these.
        channelArchiveEnabled: 'Archive availability follows channelArchiveButton.',
        channelArchiveFilterClips: 'Archive queue does not filter clips.',
        channelArchiveMaxItems: 'Archive queue uses its own internal cap.',

        // Feed and filter preferences with no consumer.
        shortsFilterScope: 'Shorts filtering applies everywhere unconditionally.',
        blockedChannelsMeta: 'Channel blocks carry no expiry or reason metadata.',
        filterPreviewBadges: 'Filtered cards are hidden outright, never badged.',
        politicsFilterPreset: 'No preset keyword bundles are shipped.',
        remoteCosmeticRulesChannel: 'Remote cosmetic rules use a single channel.',

        // Chat features that were never built.
        chatTimedMutes: 'Not built.',
        chatMuteDurations: 'Configures the unbuilt timed-mute feature.',

        // Rant features that were never built.
        rantStickyHighValue: 'Not built.',

        // Comment features that were never built.
        commentThreadView: 'Not built.',
        commentSearch: 'Not built.',
        commentMuteDurations: 'Configures the unbuilt comment-mute feature.',

        // Creator and multi-view features that were never built.
        multiStreamViewer: 'Not built.',
        uploaderMetadataFill: 'Not built.',
        studioSceneTools: 'Not built.',
        obsAlertExport: 'Not built.',
    });

    function normalizeStored(input, defaults = DEFAULTS) {
        return normalize(migrate(input), defaults);
    }

    Object.defineProperty(globalThis, 'RumbleXSettingsSchema', {
        value: Object.freeze({
            SCHEMA_VERSION,
            DEFAULTS,
            THEMES,
            THEME_IDS,
            migrate,
            normalize,
            normalizeStored,
            safeRumbleUrl,
            safeWebhookUrl,
            safeLiveStreamApiUrl,
            safeSegmentServerUrl,
            safeSegmentSubmitterId,
            SEGMENT_SERVER_CATEGORIES,
            SECRET_SETTING_KEYS,
            TRACKING_QUERY_KEYS,
            redactUrl,
            sanitizeDiagnosticText,
            sanitizeDiagnosticValue,
            sanitizeSettingsForTransport,
            UNIMPLEMENTED,
        }),
        configurable: false,
        enumerable: false,
        writable: false,
    });
})();
