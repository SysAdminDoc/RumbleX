// RumbleX v3.62.0 - Options Page
// Standalone settings management via chrome.storage.local (rx_settings key).
// Mirrors Astra Deck's settings page pattern: dirty-draft workflow with
// search, group nav, stats overview, and export/import/reset.
(function () {
    'use strict';

    const RXSettingsSchema = globalThis.RumbleXSettingsSchema;
    if (!RXSettingsSchema) throw new Error('RumbleX settings schema is missing');
    const RXGithubPermission = globalThis.RumbleXGithubPermission;
    if (!RXGithubPermission) throw new Error('RumbleX GitHub permission gate is missing');

    const BRAND_NAME = 'RumbleX';
    const STORAGE_KEY = 'rx_settings';

async function requestSettingsAction(action, data) {
const message = data === undefined ? { action } : { action, data };
const response = await chrome.runtime.sendMessage(message);
if (!response?.success) throw new Error(response?.error || 'Settings update failed');
return response;
}

async function writeSettings(action, data) {
return (await requestSettingsAction(action, data)).settings;
}

const patchStoredSettings = (patch) => writeSettings('patchSettings', patch);
const replaceStoredSettings = (settings) => writeSettings('saveSettings', settings);
async function importStoredSettings(settings, { localData = null, mirrorProvided = false, mirror = null } = {}) {
const response = await chrome.runtime.sendMessage({
    action: 'importSettings',
    data: settings,
    ...(localData && Object.keys(localData).length ? { localData } : {}),
    ...(mirrorProvided ? { mirror } : {}),
});
if (!response?.success) throw new Error(response?.error || 'Settings import failed');
return response;
}
const applyWelcomeSettings = (patch) => writeSettings('applyWelcomeSettings', patch);
async function resetStoredSettings() {
const response = await chrome.runtime.sendMessage({ action: 'resetSettings' });
if (!response?.success) {
const error = new Error(response?.error || 'Settings reset failed');
error.partial = response?.partial === true;
throw error;
}
return response;
}
    // Mirrors RX_EXTENSION_STORAGE_RESET_KEYS in content.js. The two lists are
    // held in sync by `npm run test:local-storage-keys`, which fails if either
    // side drifts — this page cannot import from the content runtime.
    const EXTENSION_STORAGE_RESET_KEYS = [
        'rx_popup_ui',
        'rx_rant_stats_mirror',
        'rx_probe_cache',
        'rx_settings_profiles',
        'rx_archive_queue',
        'rx_download_diagnostics',
        'rx_download_recovery',
        'rx_welcome_seen',
        'rx_activity_premigration',
        'rx_activity_migration_journal',
    ];
    // Extension-storage keys worth carrying in a backup. Deliberately narrower
    // than the reset list: rx_probe_cache is a CDN probe cache that rebuilds
    // itself and would only bloat the file, while the rant mirror is the only
    // record of rants across every video the user has watched.
    const EXTENSION_STORAGE_BACKUP_KEYS = ['rx_rant_stats_mirror'];
    // Mirrors RX_ACTIVITY_PREFIX in content.js: every activity item that moved
    // out of rumble.com's localStorage is stored under this prefix.
    const ACTIVITY_PREFIX = 'rx_act:';
    const GROUP_MESSAGE_KEYS = {
        all: 'groupAll',
        core: 'groupCore',
        'ad-blocking': 'groupAdBlocking',
        'video-player': 'groupVideoPlayer',
        'video-page': 'groupVideoPage',
        'video-buttons': 'groupVideoButtons',
        'main-page': 'groupMainPage',
        layout: 'groupNavigation',
        'theme-layout': 'groupThemeLayout',
        downloads: 'groupDownloads',
        history: 'groupHistory',
        'comments-chat': 'groupChat',
        'feed-controls': 'groupFeedControls',
        automation: 'groupAutomation',
        creator: 'groupCreator',
        integrations: 'groupIntegrations',
        privacy: 'groupPrivacy',
        advanced: 'groupAdvanced',
    };

    function i18n(key, fallback = '') {
        if (!key) return fallback;
        const testMessages = globalThis.__RUMBLEX_TEST_I18N;
        if (testMessages && typeof testMessages[key] === 'string') return testMessages[key] || fallback;
        try {
            return chrome.i18n?.getMessage?.(key) || fallback;
        } catch {
            return fallback;
        }
    }

    function applyI18n(root = document) {
        try {
            const uiLanguage = chrome.i18n?.getUILanguage?.();
            if (uiLanguage) document.documentElement.lang = uiLanguage;
        } catch {}
        root.querySelectorAll('[data-i18n]').forEach((el) => {
            el.textContent = i18n(el.dataset.i18n, el.textContent);
        });
        root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
            el.setAttribute('placeholder', i18n(el.dataset.i18nPlaceholder, el.getAttribute('placeholder') || ''));
        });
        root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
            el.setAttribute('aria-label', i18n(el.dataset.i18nAriaLabel, el.getAttribute('aria-label') || ''));
        });
        root.querySelectorAll('[data-i18n-title]').forEach((el) => {
            el.setAttribute('title', i18n(el.dataset.i18nTitle, el.getAttribute('title') || ''));
        });
    }

    function groupLabel(groupOrId, fallback = 'Advanced') {
        const id = typeof groupOrId === 'string' ? groupOrId : groupOrId?.id;
        const knownGroup = typeof groupOrId === 'string' ? GROUPS.find((group) => group.id === id) : null;
        const label = typeof groupOrId === 'string' ? knownGroup?.label : groupOrId?.label;
        return i18n(GROUP_MESSAGE_KEYS[id], label || fallback);
    }

    // Canonical defaults are shared with content, popup, and background.
    const DEFAULTS = RXSettingsSchema.DEFAULTS;

    // Keys that persist but that no runtime code reads yet. Rendering these as
    // ordinary live controls is what made them a trust defect: the switch moved,
    // the value saved, and nothing happened. See settings-schema.js.
    const UNIMPLEMENTED = RXSettingsSchema.UNIMPLEMENTED || {};

    // Per-key metadata: group + human label + description
    const META = {
        adNuker: { group: 'ad-blocking', label: 'Ad Nuker', desc: 'DOM cleanup for ad containers, pause overlays, and premium nags after the network shield runs' },
        feedCleanup: { group: 'ad-blocking', label: 'Feed Cleanup', desc: 'Remove premium promos from feeds' },
        hideReposts: { group: 'ad-blocking', label: 'Hide Reposts', desc: 'Hide reposted videos from feeds' },
        hidePremium: { group: 'ad-blocking', label: 'Hide Premium', desc: 'Hide premium/PPV videos from feeds' },
        shortsFilter: { group: 'ad-blocking', label: 'Shorts Filter', desc: 'Hide Shorts from all feeds' },
        sponsorBlock: { group: 'ad-blocking', label: 'SponsorBlock', desc: 'Local per-video segments with auto-skip' },

        theaterSplit: { group: 'video-player', label: 'Theater Split', desc: 'Fullscreen video with scroll-to-reveal side panel' },
        autoTheater: { group: 'video-player', label: 'Auto Theater', desc: 'Auto-enter native theater mode on load' },
        speedController: { group: 'video-player', label: 'Speed Control', desc: 'Persistent playback speed with live detection' },
        scrollVolume: { group: 'video-player', label: 'Scroll Volume', desc: 'Mouse wheel volume + middle-click mute' },
        defaultMaxVolume: { group: 'video-player', label: 'Default Max Volume', desc: 'Start videos at 100% volume' },
        autoMaxQuality: { group: 'video-player', label: 'Auto Max Quality', desc: 'Auto-select highest resolution on load' },
        autoplayBlock: { group: 'video-player', label: 'Autoplay Block', desc: 'Prevent auto-play of next video' },
        loopControl: { group: 'video-player', label: 'Loop Control', desc: 'Legacy loop engine; no watch-page launcher' },
        miniPlayer: { group: 'video-player', label: 'Mini Player', desc: 'Floating draggable video when scrolling away' },
        legacyKeyboardNav: { group: 'core', label: 'Keyboard Nav (legacy)', desc: 'YouTube-style hotkeys (J/K/L, F, M, 0-9). Off by default in v2 — visible controls preferred.' },
        videoStats: { group: 'video-player', label: 'Video Stats', desc: 'Legacy stats engine; no watch-page launcher' },
        timeRemaining: { group: 'video-player', label: 'Time Remaining', desc: 'Show time left at the current speed and the clock time it ends' },
        chapters: { group: 'video-player', label: 'Chapters', desc: 'Parse description timestamps + seekbar markers' },
        autoplayScheduler: { group: 'video-player', label: 'Autoplay Queue', desc: 'Queue Rumble URLs, auto-advance at end' },
        playbackSpeed: { group: 'video-player', label: 'Playback Speed', desc: 'Saved playback rate (0.25-3x)' },

        darkEnhance: { group: 'theme-layout', label: 'Site Theme', desc: 'Apply the selected palette across Rumble, Theater, and RumbleX controls' },
        wideLayout: { group: 'theme-layout', label: 'Wide Layout', desc: 'Full-width responsive grid on home & subs' },
        logoToFeed: { group: 'theme-layout', label: 'Logo to Feed', desc: 'Rumble logo navigates to Subscriptions' },
        autoExpand: { group: 'theme-layout', label: 'Auto Expand', desc: 'Auto-expand descriptions & comments' },
        notifEnhance: { group: 'theme-layout', label: 'Notif Enhance', desc: 'Themed notification dropdown + bell pulse' },
        fullTitles: { group: 'theme-layout', label: 'Full Titles', desc: 'Remove title truncation on video cards' },
        titleFont: { group: 'theme-layout', label: 'Title Font', desc: 'Unbold + normalize title typography' },
        titleNormalizer: { group: 'theme-layout', label: 'Title Normalizer', desc: 'Calm ALL-CAPS, emoji spray and repeated !!! in video titles; original stays on hover' },
        titleNormalizerMode: { group: 'theme-layout', label: 'Title Normalizer Style', desc: 'sentence | title. How a shouty title is re-cased.' },
        theme: { group: 'theme-layout', label: 'Theme', desc: 'Choose the site palette. Preview swatches are available in the popup and in-page settings.' },
        splitRatio: { group: 'theme-layout', label: 'Split Ratio', desc: 'Default video width % for Theater Split (30-80). Live streams and recorded videos start here, then each remembers where you leave the divider.' },
        theaterLayout: { group: 'theme-layout', label: 'Theater Layout Memory', desc: 'Where the divider sits and whether Theater was left open, kept separately for live streams (live) and recorded videos (vod). Reset it to send both back to the Split Ratio default with Theater open.' },
        theaterChannelLayout: { group: 'theme-layout', label: 'Per-Channel Theater Layout', desc: 'Keep a separate Theater layout for each channel. A channel\'s own layout wins over the live and recorded defaults, and resetting Theater Layout Memory clears it too.' },

        videoDownload: { group: 'downloads', label: 'Video Download', desc: 'Download direct MP4, bounded HLS-to-MP4, or stream TS directly to disk' },
        audioOnly: { group: 'downloads', label: 'Audio-Only Download', desc: 'Save the audio-only stream Rumble publishes as .m4a, with no conversion, on videos that have one. Videos without one say so instead of saving a video file.' },
        videoClips: { group: 'downloads', label: 'Video Clips', desc: 'Mark In/Out and export clip as MP4' },
        liveDVR: { group: 'downloads', label: 'Live DVR', desc: 'Save the last N seconds of a live stream' },
        batchDownload: { group: 'downloads', label: 'Batch Download', desc: 'Multi-select thumbnails from feeds' },
        screenshotBtn: { group: 'downloads', label: 'Screenshot', desc: 'Legacy frame capture; no watch-page launcher' },
        shareTimestamp: { group: 'downloads', label: 'Share @ Time', desc: 'Legacy timed-link engine; no watch-page launcher' },
        subtitleSidecar: { group: 'downloads', label: 'Subtitle Sidecar', desc: 'Load local SRT/VTT and overlay captions' },
        subtitleNativeTracks: { group: 'downloads', label: "Rumble's Own Captions", desc: 'Load the creator-uploaded caption track when the video has one.' },
        transcripts: { group: 'downloads', label: 'Transcripts', desc: 'Clickable transcript panel synced to player' },

        watchProgress: { group: 'history', label: 'Watch Progress', desc: 'Save/resume position + red progress bars' },
        watchHistory: { group: 'history', label: 'Watch History', desc: 'Local browsable watch history with search' },
        searchHistory: { group: 'history', label: 'Search History', desc: 'Recent searches dropdown on search input' },
        quickBookmark: { group: 'history', label: 'Bookmarks', desc: 'Save videos locally for later (200 max)' },
        quickSave: { group: 'history', label: 'Quick Save', desc: 'Watch Later button on thumbnail hover' },

        liveChatEnhance: { group: 'comments-chat', label: 'Chat Enhance', desc: '@mention highlights without an extra filter row' },
        chatAutoScroll: { group: 'comments-chat', label: 'Chat Scroll', desc: 'Smart auto-scroll with pause on scroll-up' },
        uniqueChatters: { group: 'comments-chat', label: 'Unique Chatters', desc: 'Session counts without a watch-page bar' },
        chatUserBlock: { group: 'comments-chat', label: 'User Block', desc: 'Per-user chat hide (click "block")' },
        chatSpamDedup: { group: 'comments-chat', label: 'Spam Dedup', desc: 'Hide recently-repeated identical messages' },
        chatExport: { group: 'comments-chat', label: 'Chat Export', desc: 'Legacy export engine; no chat-header button' },
        popoutChat: { group: 'comments-chat', label: 'Popout Chat', desc: 'Legacy popout engine; no chat-header button' },
        videoTimestamps: { group: 'comments-chat', label: 'Timestamps', desc: 'Clickable timestamps in comments/description' },
        commentNav: { group: 'comments-chat', label: 'Comment Nav', desc: 'Navigate, expand/collapse, OP-only filter' },
        commentDrafts: { group: 'comments-chat', label: 'Comment Drafts', desc: 'Keep unsent comment text through reloads and autoplay' },
        commentSort: { group: 'comments-chat', label: 'Comment Sort', desc: 'Top / New / Oldest / Controversial' },
        rantHighlight: { group: 'comments-chat', label: 'Rant Highlight', desc: 'Glow rants without a running-total bar' },
        rantPersist: { group: 'comments-chat', label: 'Rant Persist', desc: 'Keep rants visible past expiry + export' },
        blockedChatters: { group: 'comments-chat', label: 'Blocked Chatters', desc: 'Usernames hidden in live chat' },

        channelBlocker: { group: 'feed-controls', label: 'Channel Blocker', desc: 'Block/hide channels from all feeds' },
        keywordFilter: { group: 'feed-controls', label: 'Keyword Filter', desc: 'Hide videos whose titles match keywords' },
        resultsFilter: { group: 'feed-controls', label: 'Loaded Results Filter', desc: 'Filter search and channel pages by title or channel, and sort by date, length or views, using only the results already loaded. It says so on the page, and new results join the filter as they load.' },
        relatedFilter: { group: 'feed-controls', label: 'Related Filter', desc: 'Search & filter related sidebar videos' },
        exactCounts: { group: 'feed-controls', label: 'Exact Counts', desc: 'Full numbers instead of 1.2K/3.5M' },
        blockedChannels: { group: 'feed-controls', label: 'Blocked Channels', desc: 'Channel names hidden from feeds' },
        blockedKeywords: { group: 'feed-controls', label: 'Blocked Keywords', desc: 'Title keywords that trigger hide' },
        hiddenCategories: { group: 'feed-controls', label: 'Hidden Categories', desc: 'Homepage sections to hide' },

        sponsorSegments: { group: 'advanced', label: 'Sponsor Segments', desc: 'Per-video SponsorBlock data (JSON)' },
        autoplayQueue: { group: 'advanced', label: 'Autoplay Queue', desc: 'URLs queued for autoplay scheduler' },

        // ── v1.9.0 — Rumble Enhancement Suite port ──
        // Interactive modules
        autoHideHeader: { group: 'layout', label: 'Auto-hide Header', desc: 'Fade the header out; shows again when cursor enters the top 80px.' },
        autoHideNavSidebar: { group: 'layout', label: 'Auto-hide Nav Sidebar', desc: 'Hide the nav sidebar; reveals on hover over the left edge.' },
        autoLike: { group: 'video-player', label: 'Auto Like', desc: 'Auto-click the like button when a watch page opens.' },
        autoLoadComments: { group: 'comments-chat', label: 'Auto Load Comments', desc: 'Automatically click "Show more comments" as you scroll.' },
        fullWidthPlayer: { group: 'video-page', label: 'Full-Width Player', desc: 'Maximize player width. On live streams, switches to a side-by-side chat layout.' },
        ambientPlayer: { group: 'video-page', label: 'Ambient Player', desc: 'Frame the standard watch player with a subtle glow from the active RumbleX palette. Theater mode stays distraction-free.' },
        adaptiveLiveLayout: { group: 'video-page', label: 'Adaptive Live Layout', desc: 'On live, widens main content whenever the chat is visible.' },
        commentBlocking: { group: 'comments-chat', label: 'Comment Blocking', desc: 'Adds a Block button to comments; hides blocked users.' },
        siteThemeSync: { group: 'theme-layout', label: 'Sync Rumble Site Theme', desc: 'Mirror Rumble\u2019s native system/dark/light theme setting.' },
        siteTheme: { group: 'theme-layout', label: 'Site Theme', desc: '"system" | "dark" | "light" \u2014 only applied when Sync is on.' },
        blockedCommenters: { group: 'comments-chat', label: 'Blocked Commenters', desc: 'Usernames hidden from the comment section.' },

        // Main Page Layout (hide-X)
        widenSearchBar: { group: 'main-page', label: 'Widen Search Bar', desc: 'Expand the header search bar.' },
        hideUploadIcon: { group: 'main-page', label: 'Hide Upload Icon', desc: 'Hide the upload/stream icon in the header.' },
        hideHeaderAd: { group: 'main-page', label: 'Hide Go-Ad-Free Button', desc: 'Hide the header\u2019s "Go Ad-Free" button.' },
        hideProfileBacksplash: { group: 'main-page', label: 'Hide Profile Backsplash', desc: 'Hide the large channel header image.' },
        hideFeaturedBanner: { group: 'main-page', label: 'Hide Featured Banner', desc: 'Top homepage category banner.' },
        hideEditorPicks: { group: 'main-page', label: 'Hide Editor Picks', desc: 'Editor Picks row on the home page.' },
        hideTopLiveCategories: { group: 'main-page', label: 'Hide Top Live', desc: 'Top-Live-Categories row on the home page.' },
        hidePremiumRow: { group: 'main-page', label: 'Hide Premium Row', desc: 'Rumble Premium row on the home page.' },
        hideHomepageAd: { group: 'main-page', label: 'Hide Homepage Ad', desc: 'Ad container on the home page.' },
        hideForYouRow: { group: 'main-page', label: 'Hide For-You Row', desc: '"For You" recommendations.' },
        hideGamingRow: { group: 'main-page', label: 'Hide Gaming Row', desc: 'Gaming row on the home page.' },
        hideFinanceRow: { group: 'main-page', label: 'Hide Finance Row', desc: 'Finance & Crypto row.' },
        hideLiveRow: { group: 'main-page', label: 'Hide Live Row', desc: 'Live row on the home page.' },
        hideFeaturedPlaylistsRow: { group: 'main-page', label: 'Hide Featured Playlists', desc: 'Featured Playlists row.' },
        hideSportsRow: { group: 'main-page', label: 'Hide Sports Row', desc: 'Sports row on the home page.' },
        hideViralRow: { group: 'main-page', label: 'Hide Viral Row', desc: 'Viral row on the home page.' },
        hidePodcastsRow: { group: 'main-page', label: 'Hide Podcasts Row', desc: 'Podcasts row on the home page.' },
        hideLeaderboardRow: { group: 'main-page', label: 'Hide Leaderboard Row', desc: 'Leaderboard row on the home page.' },
        hideVlogsRow: { group: 'main-page', label: 'Hide Vlogs Row', desc: 'Vlogs row on the home page.' },
        hideNewsRow: { group: 'main-page', label: 'Hide News Row', desc: 'News row on the home page.' },
        hideScienceRow: { group: 'main-page', label: 'Hide Science Row', desc: 'Health & Science row.' },
        hideMusicRow: { group: 'main-page', label: 'Hide Music Row', desc: 'Music row on the home page.' },
        hideEntertainmentRow: { group: 'main-page', label: 'Hide Entertainment Row', desc: 'Entertainment row.' },
        hideCookingRow: { group: 'main-page', label: 'Hide Cooking Row', desc: 'Cooking row on the home page.' },
        hideFooter: { group: 'main-page', label: 'Hide Footer', desc: 'Hide the site footer entirely.' },

        // Video Page Layout
        hideRelatedOnLive: { group: 'video-page', label: 'Hide Related on Live', desc: 'Hide "Related Media" under the player on live streams.' },
        hideRelatedSidebar: { group: 'video-page', label: 'Hide Related Sidebar', desc: 'Hide the related-videos sidebar.' },
        widenContent: { group: 'video-page', label: 'Widen Content Area', desc: 'Expand the main content (pairs with hidden sidebar).' },
        hideVideoDescription: { group: 'video-page', label: 'Hide Video Description', desc: 'Hide the description, tags, and views block.' },
        hidePausedVideoAds: { group: 'video-page', label: 'Hide Paused-Video Ads', desc: 'Hide the pause-overlay ad canvas.' },

        // Player Controls (hide-X)
        hideRewindButton: { group: 'player-controls', label: 'Hide Rewind', desc: 'Hide the rewind button in the player.' },
        hideFastForwardButton: { group: 'player-controls', label: 'Hide Fast Forward', desc: 'Hide the fast-forward button.' },
        hideCCButton: { group: 'player-controls', label: 'Hide CC Button', desc: 'Hide the (CC) button.' },
        hideAutoplayButton: { group: 'player-controls', label: 'Hide Autoplay Toggle', desc: 'Hide the autoplay toggle in controls.' },
        hideTheaterButton: { group: 'player-controls', label: 'Hide Theater Button', desc: 'Hide the theater-mode button.' },
        hidePipButton: { group: 'player-controls', label: 'Hide PiP Button', desc: 'Hide the picture-in-picture button.' },
        hideFullscreenButton: { group: 'player-controls', label: 'Hide Fullscreen Button', desc: 'Hide the fullscreen button.' },
        hidePlayerRumbleLogo: { group: 'player-controls', label: 'Hide Player Rumble Logo', desc: 'Hide the Rumble logo in the player.' },
        hidePlayerGradient: { group: 'player-controls', label: 'Hide Player Gradient', desc: 'Remove the cloudy gradient at the bottom of the player.' },

        // Video Buttons (below-player)
        hideLikeDislikeButton: { group: 'video-buttons', label: 'Hide Like/Dislike', desc: 'Hide like and dislike buttons.' },
        hideShareButton: { group: 'video-buttons', label: 'Hide Share', desc: 'Hide the share button.' },
        hideRepostButton: { group: 'video-buttons', label: 'Hide Repost', desc: 'Hide the repost button.' },
        hideEmbedButton: { group: 'video-buttons', label: 'Hide Embed', desc: 'Hide the embed button.' },
        hideSaveButton: { group: 'video-buttons', label: 'Hide Save', desc: 'Hide the save-to-playlist button.' },
        hideCommentButton: { group: 'video-buttons', label: 'Hide Comment', desc: 'Hide the main comment button.' },
        hideReportButton: { group: 'video-buttons', label: 'Hide 3-dot Menu', desc: 'Hide the 3-dot menu containing report.' },
        hidePremiumJoinButtons: { group: 'video-buttons', label: 'Hide Premium/Join', desc: 'Hide Rumble Premium and Join buttons.' },

        // Comments (CSS)
        moveReplyButton: { group: 'comments-chat', label: 'Move Reply Button', desc: 'Move Reply next to like/dislike on comments.' },
        hideCommentReportLink: { group: 'comments-chat', label: 'Hide Comment Report', desc: 'Hide the "report" link on comments.' },

        // Chat
        cleanLiveChat: { group: 'comments-chat', label: 'Clean Live Chat UI', desc: 'Hide pinned messages, chat header, and rant UI.' },

        // ── v2.0.0 — Schema v2, Core Engine, Settings Superset ──
        schemaVersion: { group: 'advanced', label: 'Schema Version', desc: 'Storage migration version. Managed automatically.' },
        // Core & theming
        denseMode: { group: 'core', label: 'Custom Page Density', desc: 'Apply the selected spacing preset to feeds, cards, comments, and watch pages.' },
        reducedMotion: { group: 'core', label: 'Reduced Motion', desc: 'Disable shimmer, stagger, and spring animations.' },
        glassIntensity: { group: 'core', label: 'Glass Intensity', desc: 'low | medium | high — alpha/border/shadow only, no backdrop-filter.' },
        accentColor: { group: 'core', label: 'Accent Color', desc: 'Maps to CSS custom properties for RumbleX-owned UI.' },
        debugSelectorTelemetry: { group: 'advanced', label: 'Debug Selector Telemetry', desc: 'Log selector fallbacks and timeouts locally (no network).' },
        // Layout & UI cleanup
        hideThumbnails: { group: 'layout', label: 'Hide Thumbnails (everywhere)', desc: 'Master toggle that hides all thumbnails.' },
        hideThumbnailsFeeds: { group: 'layout', label: 'Hide Thumbnails (feeds)', desc: 'Hide thumbnails on feed/home/subs.' },
        hideThumbnailsRelated: { group: 'layout', label: 'Hide Thumbnails (related)', desc: 'Hide thumbnails in the related sidebar.' },
        realFramePreviews: { group: 'layout', label: 'Real Frame Previews', desc: 'Replace feed artwork with a locally captured video frame after deliberate hover or keyboard focus. Hover again to reveal the original.' },
        compactAccountPagination: { group: 'layout', label: 'Compact Account Pagination', desc: 'Shrink the autoPg pagination on /account/content pages.' },
        homeCleanupPreset: { group: 'layout', label: 'Home Cleanup Preset', desc: 'none | focused | minimal | custom.' },
        pageDensity: { group: 'layout', label: 'Page Density', desc: 'Choose compact, balanced, or showcase spacing for Rumble feeds and watch surfaces.' },
        // Player
        qualityMode: { group: 'video-player', label: 'Quality Mode', desc: 'best picks the highest rendition, lowest and bandwidthSaver pick the smallest, manual leaves quality to you.' },
        qualityCeiling: { group: 'video-player', label: 'Maximum Resolution', desc: 'Never select a rendition taller than this. auto means no ceiling.' },
        qualityFloor: { group: 'video-player', label: 'Minimum Resolution', desc: 'Never select or step down below this. auto means no floor.' },
        stallRecovery: { group: 'video-player', label: 'Stall Recovery', desc: 'After three stalls in 30 seconds, drop one rendition and say why.' },
        perChannelVolumeMemory: { group: 'video-player', label: 'Per-Channel Volume Memory', desc: 'Remember volume per channel.' },
        autoplayBlockMode: { group: 'video-player', label: 'Autoplay Block Mode', desc: 'relatedEndpointAndPlayer | playerOnly | off.' },
        clipExportFormat: { group: 'downloads', label: 'Clip Export Format', desc: 'mp4 | webm | manifestOnly.' },
        sponsorCategoryBehavior: { group: 'integrations', label: 'Segment Behavior by Category', desc: 'JSON map of category to auto | once | notice. Missing categories auto-skip.' },
        sponsorSkipUndo: { group: 'integrations', label: 'Segment Skip Undo', desc: 'Show an Undo button on the skip notice.' },
        sponsorTrimDownloads: { group: 'integrations', label: 'Trim Marked Segments From Downloads', desc: 'Drop whole stream segments that fall inside a marked range. Partly covered segments are kept.' },
        sponsorTimeSaved: { group: 'integrations', label: 'Time Saved (seconds)', desc: 'Cumulative seconds skipped. Local counter; reset by editing to 0.' },
        segmentSkipMode: { group: 'integrations', label: 'Segment Server Sharing', desc: 'Keep SponsorBlock segments on this device, or also share them with a SponsorBlock-compatible server you run yourself. Sharing needs the address below and does nothing until you fill it in.' },
        segmentServerUrl: { group: 'integrations', label: 'Segment Server Address', desc: 'Your own server, for example http://192.168.1.50:8080. RumbleX talks to this address and no other. The server only sees a short code made from each video, never the Rumble link. SponsorBlock\'s public servers are not accepted.' },
        segmentSubmitterId: { group: 'integrations', label: 'Segment Server Submitter ID', desc: 'A private ID your server files your segments under. Press Generate to make one, or paste the one you already use (30 to 64 letters, digits, hyphens or underscores). Needed only for sending segments. Left out of ordinary exports.' },
        // Downloads & archives
        downloadManagerEnabled: { group: 'downloads', label: 'Download Manager', desc: 'Track RumbleX-owned browser downloads, pause them when the device goes offline, and resume recoverable transfers when connectivity returns.' },
        downloadQualityPreference: { group: 'downloads', label: 'Default Quality', desc: 'best | 1080p | 720p | 480p | lowest | askInline.' },
        downloadIncludeMetadata: { group: 'downloads', label: 'Include Metadata Sidecar', desc: 'Write a JSON sidecar next to downloads.' },
        downloadIncludeThumbnail: { group: 'downloads', label: 'Include Thumbnail', desc: 'Save the thumbnail next to downloads.' },
        downloadLiveStreams: { group: 'downloads', label: 'Download Live Streams', desc: 'Opt-in: record live HLS to MP4. High risk of CDN failures.' },
        downloadShorts: { group: 'downloads', label: 'Download Shorts', desc: 'Treat Shorts as normal downloadable videos.' },
        downloadConcurrency: { group: 'downloads', label: 'Download Concurrency', desc: 'Max parallel downloads (host-safe default: 2).' },
        downloadProbeCacheTtlHours: { group: 'downloads', label: 'Probe Cache TTL (hours)', desc: 'Prevents repeated CDN probes.' },
        downloadMuxerEngine: { group: 'downloads', label: 'HLS MP4 Muxer Engine', desc: 'mediabunnyWebCodecs | muxjs. Default Mediabunny; falls back to mux.js automatically where WebCodecs is unavailable or conversion fails.' },
        audioExtractionMode: { group: 'downloads', label: 'Audio Extraction', desc: 'off hides the audio control. browserIfSupported saves the audio-only stream through the browser. companion and external copy its address for a tool outside the browser, since RumbleX ships no companion app.' },
        externalPlayerEnabled: { group: 'integrations', label: 'External Player Handoff', desc: 'MPV / PotPlayer / custom URI scheme.' },
        externalPlayerTemplate: { group: 'integrations', label: 'External Player Template', desc: 'Command/URI template, e.g. "mpv://{url}".' },
        channelArchiveEnabled: { group: 'downloads', label: 'Channel Archive', desc: 'Queue channels for bulk archive.' },
        channelArchiveFilterClips: { group: 'downloads', label: 'Channel Archive — Skip Clips', desc: 'Exclude clip-tagged videos from archive runs.' },
        channelArchiveMaxItems: { group: 'downloads', label: 'Channel Archive Max Items', desc: 'Per-run cap (default: 50).' },
        // Feed, filtering & moderation
        shortsFilterScope: { group: 'feed-controls', label: 'Shorts Filter Scope', desc: 'everywhere | feedOnly | searchOnly | off.' },
        blockedChannelsMeta: { group: 'feed-controls', label: 'Channel Block Metadata', desc: 'Array of { channel, reason, createdAt, expiresAt }.' },
        blockedKeywordsMode: { group: 'feed-controls', label: 'Keyword Filter Mode', desc: 'literal | regex | wildcard.' },
        filterPreviewBadges: { group: 'feed-controls', label: 'Filter Preview Badges', desc: 'Show local match counts in settings/log.' },
        politicsFilterPreset: { group: 'feed-controls', label: 'Politics Filter Preset', desc: 'off | reduce | hide — optional category preset.' },
        remoteCosmeticRules: { group: 'advanced', label: 'Remote Cosmetic Rules', desc: 'Signed data-only DOM/CSS rules, opt-in.' },
        remoteCosmeticRulesChannel: { group: 'advanced', label: 'Cosmetic Rules Channel', desc: 'stable | preview.' },
        // Live chat & rants
        chatMentionHighlight: { group: 'comments-chat', label: 'Chat Mention Highlight', desc: 'Highlight @mentions of you in chat.' },
        chatClickToMention: { group: 'comments-chat', label: 'Click to Mention', desc: 'Click a username to insert @mention in composer.' },
        chatParticipantsList: { group: 'comments-chat', label: 'Chat Participants List', desc: 'Local participant drawer.' },
        chatUsernameColors: { group: 'comments-chat', label: 'Username Colors', desc: 'off | deterministic | tiered.' },
        chatHighlightKeywords: { group: 'comments-chat', label: 'Chat Highlight Keywords', desc: 'One term per line. Messages containing any of them are highlighted.' },
        chatHighlightSound: { group: 'comments-chat', label: 'Chat Highlight Sound', desc: 'Play a short tone when a highlighted message arrives.' },
        chatNicknames: { group: 'comments-chat', label: 'Chat Nicknames', desc: 'JSON map of chat name to a local alias. Edited from the user card.' },
        chatMentionAutocomplete: { group: 'comments-chat', label: 'Chat Mention Autocomplete', desc: 'Offer names from this session after typing @ in the chat box.' },
        chatReadability: { group: 'comments-chat', label: 'Chat Readability', desc: 'Alternating row shading, adjustable text size, and keep deleted messages visible.' },
        chatFontScale: { group: 'comments-chat', label: 'Chat Text Size (%)', desc: '70-160. 100 leaves the site text size alone.' },
        chatShowDeleted: { group: 'comments-chat', label: 'Show Deleted Messages', desc: 'Keep removed chat messages visible, struck through.' },
        chatTimedMutes: { group: 'comments-chat', label: 'Timed Chat Mutes', desc: 'Per-user mute with reason and expiry.' },
        chatMuteDurations: { group: 'comments-chat', label: 'Mute Duration Presets', desc: 'Minutes — array, e.g. [15,30,60,240].' },
        rantStatsPanel: { group: 'comments-chat', label: 'Rant Stats Panel', desc: 'Cached rant totals and exports in Options; no watch-page panel.' },
        rantExportFormat: { group: 'comments-chat', label: 'Rant Export Format', desc: 'csv | json | csvJson.' },
        rantTierFilter: { group: 'comments-chat', label: 'Rant Tier Filter', desc: 'Minimum displayed tier/value (0 = show all).' },
        rantStickyHighValue: { group: 'comments-chat', label: 'Pin High-Value Rants', desc: 'Sticky rail for the largest rants.' },
        multiStreamViewer: { group: 'comments-chat', label: 'Multi-Stream Viewer', desc: 'Experimental 2-4 stream grid with independent chat panels.' },
        // Comments
        commentThreadView: { group: 'comments-chat', label: 'Comment Thread View', desc: 'Focus a comment + its replies.' },
        commentSearch: { group: 'comments-chat', label: 'Comment Search', desc: 'In-page search across loaded comments.' },
        commentMuteDurations: { group: 'comments-chat', label: 'Comment Mute Durations', desc: 'Minutes — array, e.g. [1440,10080].' },
        commentExport: { group: 'comments-chat', label: 'Comment Export', desc: 'Export loaded comments to JSON/CSV.' },
        // Automation, creator & integrations
        bulkUnsubscribeEnabled: { group: 'automation', label: 'Bulk Unsubscribe', desc: 'Preview + stop + undo toast. Local log.' },
        bulkUnsubscribeDryRun: { group: 'automation', label: 'Bulk Unsubscribe Dry-Run', desc: 'Preview unsubs before executing.' },
        channelNotifierEnabled: { group: 'automation', label: 'Channel Notifier', desc: 'Alarm-based new-video/live monitor.' },
        channelNotifierLive: { group: 'automation', label: 'Notify On Live', desc: 'Raise a desktop notification when a watched channel goes live. Clicking it opens the stream.' },
        channelNotifierUploads: { group: 'automation', label: 'Notify On New Video', desc: 'Raise a desktop notification when a watched channel posts a video.' },
        discordWebhookUrl: { group: 'integrations', label: 'Discord Webhook URL', desc: 'Optional user-provided webhook for notifications.' },
        rssExportEnabled: { group: 'integrations', label: 'RSS / OPML Export', desc: 'Export channels to RSS or OPML.' },
        creatorMode: { group: 'creator', label: 'Creator Program Panel', desc: 'On a channel page, count this month\'s shorts against the program threshold. Reads the page only.' },
        uploaderMetadataFill: { group: 'creator', label: 'Uploader Metadata Fill', desc: 'Auto-fill uploader fields from clipboard URL.' },
        studioSceneTools: { group: 'creator', label: 'Studio Scene Tools', desc: 'Rumble Studio scene/layout helpers.' },
        liveStreamApiMetrics: { group: 'creator', label: 'Live Stream API Metrics', desc: 'Show followers, subscribers, gifted subs, rants and viewers from Rumble\'s Live Stream API in the Creator Program panel, polled only while the panel is on screen. Counts are what this browser observed, since Rumble returns only the latest 50 of each. Raids are not in the API.' },
        liveStreamApiUrl: { group: 'creator', label: 'Live Stream API URL', desc: 'From rumble.com/account/livestream-api. It contains your API key: only rumble.com URLs are accepted, it is never sent to the page and it is left out of ordinary exports.' },
        obsAlertExport: { group: 'creator', label: 'OBS Alert Export', desc: 'Rant/sub/follow alert output for OBS.' },
        // Privacy, data & backup
        stripTrackingParams: { group: 'privacy', label: 'Strip Tracking Params', desc: 'Remove e9s, campaign, ref params where safe.' },
        privacyReport: { group: 'privacy', label: 'Privacy Report', desc: 'Show local-only storage/permission state in settings.' },
        activeProfileId: { group: 'privacy', label: 'Active Profile', desc: 'Currently applied profile id.' },
        backupHistory: { group: 'privacy', label: 'Backup Snapshot History', desc: 'Snapshot settings before import/reset.' },
        backupHistoryLimit: { group: 'privacy', label: 'Backup History Limit', desc: 'How many local snapshots to keep.' },
        encryptedGistSync: { group: 'privacy', label: 'Encrypted Gist Sync', desc: 'Cross-device settings sync via your own GitHub gist (AES-GCM encrypted).' },
        encryptedGistSyncToken: { group: 'privacy', label: 'Gist Sync GitHub PAT', desc: 'Personal access token with the `gist` scope. Stored locally only.' },
        encryptedGistSyncId: { group: 'privacy', label: 'Gist Sync ID', desc: 'GitHub Gist ID. Set automatically on first push.' },
        channelArchiveButton: { group: 'integrations', label: 'In-Page Archive Button', desc: 'Show "Archive channel" button next to Follow on channel pages.' },
        channelArchiveMaxHeight: { group: 'downloads', label: 'Archive Max Height', desc: 'Cap archive downloads at this resolution. best | 2160 | 1440 | 1080 | 720 | 480 | 360.' },
        channelArchiveSubfolder: { group: 'downloads', label: 'Archive Subfolder', desc: 'Subfolder under Downloads for archive-queue files. Default "RumbleX".' },
        debugPerfBudget: { group: 'privacy', label: 'Frame Budget Report', desc: 'Keep a local list of RumbleX page scans that ran longer than one frame (16 ms), with the module that ran each one, so it can be exported for a performance report. The last 100 are kept. Never uploaded.' },
        debugErrorLog: { group: 'privacy', label: 'Error Log Ring Buffer', desc: 'Show the local 200-entry feature-failure ring buffer here so it can be exported for a bug report. Capture is always on and always local; this only reveals it. Never uploaded.' },

        // v3.1.0 — Platform follow-through
        disableShortsFeed: { group: 'feed-controls', label: 'Disable Shorts Feed', desc: 'Redirect rumble.com/shorts to /subscriptions on every visit. Launched on web 2026-02-04.' },
        hideWalletTipButton: { group: 'video-buttons', label: 'Hide Wallet Tip Button', desc: 'Hide the per-creator Rumble Wallet tip-jar button (launched January 2026). Off by default — leave on if you want to tip with crypto.' },

        // v3.5.0 — chrome.contextMenus integration
        contextMenusEnabled: { group: 'integrations', label: 'Right-Click Menus', desc: 'Add "Copy clean URL", "Copy URL at current time", and "Open RumbleX settings" to the browser right-click menu on rumble.com pages.' },

        // v3.7.0 — chrome.sidePanel integration
        sidePanelEnabled: { group: 'integrations', label: 'Open in Side Panel', desc: 'When on, clicking the toolbar icon opens RumbleX in the browser side panel (persistent across pages) instead of the popup. Chrome / Edge only — Firefox and older browsers always show the popup.' },

        // v3.9.0 — Channel Notifier
        watchedChannels: { group: 'automation', label: 'Watched Channels', desc: 'Array of channel URLs the notifier monitors. Manage entries in the dedicated panel on this page.' },
        channelNotifierIntervalMin: { group: 'automation', label: 'Notifier Poll Interval (min)', desc: 'How often (minutes) the background alarm checks watched channels. Floor 1 (Chrome MV3 minimum). Default 30.' },

        // v3.26.0 — File System Access folder picker + offline gate
        batchDownloadFolderName: { group: 'downloads', label: 'Batch Download Folder', desc: 'Display name of the last folder picked via the Batch Download "Pick folder" button. Chrome / Edge only. Empty = use default Downloads. The folder handle itself lives in IndexedDB (rx-fs-access).' },
        archiveQueuePauseOnOffline: { group: 'downloads', label: 'Pause Archive Queue When Offline', desc: 'Skip channel-archive ticks while the device is offline so jobs aren\u2019t burned on guaranteed-fail network ops. Resumes automatically on the next online tick.' },
    };

    const GROUPS = [
        { id: 'all', label: 'All Settings' },
        { id: 'core', label: 'Core' },
        { id: 'ad-blocking', label: 'Ad Blocking' },
        { id: 'video-player', label: 'Video Player' },
        { id: 'player-controls', label: 'Player Controls' },
        { id: 'video-page', label: 'Video Page Layout' },
        { id: 'video-buttons', label: 'Video Buttons' },
        { id: 'main-page', label: 'Main Page Layout' },
        { id: 'layout', label: 'Navigation & Chrome' },
        { id: 'theme-layout', label: 'Theme & Layout' },
        { id: 'downloads', label: 'Downloads & Capture' },
        { id: 'history', label: 'History & Bookmarks' },
        { id: 'comments-chat', label: 'Comments & Chat' },
        { id: 'feed-controls', label: 'Feed Controls' },
        { id: 'automation', label: 'Automation' },
        { id: 'creator', label: 'Creator & Studio' },
        { id: 'integrations', label: 'Integrations' },
        { id: 'privacy', label: 'Privacy & Data' },
        { id: 'advanced', label: 'Advanced' },
    ];

    const INTERNAL_SETTING_KEY_PREFIX = '_';
    const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
    const IMPORT_LIMITS = Object.freeze({
        blockedChannels: 2000,
        blockedKeywords: 1000,
        blockedChatters: 2000,
        totalBytes: 4.5 * 1024 * 1024,
    });

    const manifest = chrome.runtime.getManifest();
    const elements = {
        pageShell: document.querySelector('.page-shell'),
        version: document.getElementById('version'),
        exportButton: document.getElementById('export-btn'),
        exportCredentialsInput: document.getElementById('export-include-credentials'),
        importButton: document.getElementById('import-btn'),
        importFile: document.getElementById('import-file'),
        resetButton: document.getElementById('reset-btn'),
        storageInfo: document.getElementById('storage-info'),
        status: document.getElementById('status'),
        statFeatures: document.getElementById('stat-features'),
        statSize: document.getElementById('stat-size'),
        statChannels: document.getElementById('stat-channels'),
        statKeywords: document.getElementById('stat-keywords'),
        statChatters: document.getElementById('stat-chatters'),
        openSettingsModalButton: document.getElementById('open-settings-modal-btn'),
        settingsModalShell: document.getElementById('settings-modal-shell'),
        closeSettingsModalButton: document.getElementById('close-settings-modal-btn'),
        settingsSearch: document.getElementById('settings-search'),
        settingsGroups: document.getElementById('settings-groups'),
        settingsList: document.getElementById('settings-list'),
        settingsEmpty: document.getElementById('settings-empty'),
        settingsTotalCount: document.getElementById('settings-total-count'),
        settingsDirtyCount: document.getElementById('settings-dirty-count'),
        settingsProblemChip: document.getElementById('settings-problem-chip'),
        settingsProblemCount: document.getElementById('settings-problem-count'),
        settingsModalSummary: document.getElementById('settings-modal-summary'),
        settingsModalStatus: document.getElementById('settings-modal-status'),
        settingsSaveButton: document.getElementById('settings-save-btn'),
        settingsDiscardButton: document.getElementById('settings-discard-btn'),
        settingsRestoreDefaultsButton: document.getElementById('settings-restore-defaults-btn'),
        settingsClearSearchButton: document.getElementById('settings-clear-search-btn'),
        settingsWorkspaceBanner: document.getElementById('settings-workspace-banner'),
        settingsWorkspaceTitle: document.getElementById('settings-workspace-title'),
        settingsWorkspaceNote: document.getElementById('settings-workspace-note'),
        settingsClearFiltersButton: document.getElementById('settings-clear-filters-btn'),
        settingsEmptyEyebrow: document.querySelector('#settings-empty .settings-empty-eyebrow'),
        settingsEmptyTitle: document.querySelector('#settings-empty .settings-empty-title'),
        settingsEmptyCopy: document.querySelector('#settings-empty .settings-empty-copy'),
        settingsEmptyResetButton: document.getElementById('settings-empty-reset-btn'),
        // v3.1.0 — Backup snapshots + Privacy report UI
        snapshotTakeBtn: document.getElementById('snapshot-take-btn'),
        snapshotRefreshBtn: document.getElementById('snapshot-refresh-btn'),
        snapshotList: document.getElementById('snapshot-list'),
        snapshotSummary: document.getElementById('snapshot-summary'),
        privacyRefreshBtn: document.getElementById('privacy-refresh-btn'),
        privacyExportBtn: document.getElementById('privacy-export-btn'),
        telemetryExportBtn: document.getElementById('telemetry-export-btn'),
        errorLogExportBtn: document.getElementById('errorlog-export-btn'),
        errorLogClearBtn: document.getElementById('errorlog-clear-btn'),
        perfReportExportBtn: document.getElementById('perfreport-export-btn'),
        downloadDiagnosticsCopyBtn: document.getElementById('download-diagnostics-copy-btn'),
        downloadDiagnosticsExportBtn: document.getElementById('download-diagnostics-export-btn'),
        downloadDiagnosticsClearBtn: document.getElementById('download-diagnostics-clear-btn'),
        privacyReportPre: document.getElementById('privacy-report-pre'),
        privacySummary: document.getElementById('privacy-summary'),
        networkShieldVerified: document.querySelector('.network-shield-verified'),
        // v3.9.0 — Channel Notifier UI
        notifierSummary: document.getElementById('notifier-summary'),
        notifierUrlInput: document.getElementById('notifier-url-input'),
        notifierNameInput: document.getElementById('notifier-name-input'),
        notifierAddBtn: document.getElementById('notifier-add-btn'),
        notifierList: document.getElementById('notifier-list'),
        notifierRunBtn: document.getElementById('notifier-run-btn'),
        notifierTestBtn: document.getElementById('notifier-test-btn'),
        notifierOpmlBtn: document.getElementById('notifier-opml-btn'),
        notifierImportFollowedBtn: document.getElementById('notifier-import-followed-btn'),
        // v3.10.0 — Multi-profile settings UI
        profileSummary: document.getElementById('profile-summary'),
        profileNameInput: document.getElementById('profile-name-input'),
        profileSaveBtn: document.getElementById('profile-save-btn'),
        profileList: document.getElementById('profile-list'),
        // v3.15.0 — Account data export UI
        exportWatchHistoryBtn: document.getElementById('export-watch-history-btn'),
        // v3.18.0 — Channel Archive Queue UI
        archiveQueueSummary: document.getElementById('archive-queue-summary'),
        archiveChannelInput: document.getElementById('archive-channel-input'),
        archiveMaxInput: document.getElementById('archive-max-input'),
        archiveMaxHeightInput: document.getElementById('archive-max-height-input'),
        archiveSubfolderInput: document.getElementById('archive-subfolder-input'),
        archiveFilterClipsInput: document.getElementById('archive-filter-clips-input'),
        archiveEnqueueBtn: document.getElementById('archive-enqueue-btn'),
        archivePauseBtn: document.getElementById('archive-pause-btn'),
        archiveRunBtn: document.getElementById('archive-run-btn'),
        archiveRetryFailedBtn: document.getElementById('archive-retry-failed-btn'),
        archiveExportBtn: document.getElementById('archive-export-btn'),
        archiveImportBtn: document.getElementById('archive-import-btn'),
        archiveImportFile: document.getElementById('archive-import-file'),
        archivePreflightBtn: document.getElementById('archive-preflight-btn'),
        archiveEstimateStatus: document.getElementById('archive-estimate-status'),
        archiveFolderStatus: document.getElementById('archive-folder-status'),
        archiveFolderPickBtn: document.getElementById('archive-folder-pick-btn'),
        archiveFolderGrantBtn: document.getElementById('archive-folder-grant-btn'),
        archiveFolderClearBtn: document.getElementById('archive-folder-clear-btn'),
        archiveClearCompletedBtn: document.getElementById('archive-clear-completed-btn'),
        archiveClearBtn: document.getElementById('archive-clear-btn'),
        archiveTotals: document.getElementById('archive-totals'),
        archiveList: document.getElementById('archive-list'),
        archiveStatusFilter: document.getElementById('archive-status-filter'),
        // v3.17.0 — Encrypted Gist Sync UI
        gistSyncSummary: document.getElementById('gist-sync-summary'),
        gistSyncTokenInput: document.getElementById('gist-sync-token-input'),
        gistSyncIdInput: document.getElementById('gist-sync-id-input'),
        gistSyncPassphraseInput: document.getElementById('gist-sync-passphrase-input'),
        gistSyncPushBtn: document.getElementById('gist-sync-push-btn'),
        gistSyncPullBtn: document.getElementById('gist-sync-pull-btn'),
        // v3.16.0 — RantStats panel UI
        rantStatsSummary: document.getElementById('rant-stats-summary'),
        rantStatsTotals: document.getElementById('rant-stats-totals'),
        rantStatsList: document.getElementById('rant-stats-list'),
        rantStatsRefreshBtn: document.getElementById('rant-stats-refresh-btn'),
        rantStatsExportJsonBtn: document.getElementById('rant-stats-export-json-btn'),
        rantStatsExportCsvBtn: document.getElementById('rant-stats-export-csv-btn'),
        rantStatsClearBtn: document.getElementById('rant-stats-clear-btn'),
    };
    if (elements.exportCredentialsInput) elements.exportCredentialsInput.checked = false;
    applyI18n();

    const state = {
        modalOpen: false,
        storedSettings: {},
        resolvedSettings: {},
        draftSettings: {},
        dirtyKeys: new Set(),
        invalidKeys: new Set(),
        activeGroup: 'all',
        search: '',
        lastFocusedElement: null,
        bodyOverflowBeforeModal: '',
    };

    elements.version.textContent = 'v' + manifest.version;
    const requestShieldModeLabel = manifest.manifest_version === 2 ? 'Firefox webRequest' : 'Chromium DNR';
    if (elements.networkShieldVerified) {
        elements.networkShieldVerified.textContent = i18n('networkShieldVerified', '7 verified request rules')
            + ' · ' + requestShieldModeLabel;
    }

    // ── Status helpers ──
    function showStatus(message, type) {
        elements.status.textContent = message;
        elements.status.className = 'status ' + type;
    }
    // Status line with a single inline action. The house rules ban confirmation
    // dialogs, so a destructive action confirms nothing up front and offers undo
    // afterwards instead — which only works if the undo is actually reachable.
    function showStatusWithAction(message, type, actionLabel, onAction) {
        elements.status.textContent = message + ' ';
        elements.status.className = 'status ' + type;
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'status-action';
        button.textContent = actionLabel;
        button.addEventListener('click', async () => {
            button.disabled = true;
            await onAction();
        });
        elements.status.appendChild(button);
        return button;
    }
    function showModalStatus(message, type) {
        elements.settingsModalStatus.textContent = message;
        elements.settingsModalStatus.className = 'settings-modal-status ' + type;
    }
    function clearModalStatus() {
        elements.settingsModalStatus.textContent = '';
        elements.settingsModalStatus.className = 'settings-modal-status';
    }
    function pluralize(count, singular, plural = singular + 's') {
        return count === 1 ? singular : plural;
    }

    function setButtonBusy(button, busy, busyLabel = '') {
        if (!(button instanceof HTMLButtonElement)) return;
        if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
        if (busy) {
            button.setAttribute('aria-busy', 'true');
            if (busyLabel) button.textContent = busyLabel;
            return;
        }
        button.removeAttribute('aria-busy');
        if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
    }

    async function runWithBusyButton(button, busyLabel, task, onSettled = null) {
        const previouslyDisabled = button instanceof HTMLButtonElement ? button.disabled : false;
        if (button instanceof HTMLButtonElement) {
            setButtonBusy(button, true, busyLabel);
            button.disabled = true;
        }
        try {
            return await task();
        } finally {
            if (button instanceof HTMLButtonElement) {
                setButtonBusy(button, false);
                if (typeof onSettled === 'function') onSettled(previouslyDisabled);
                else button.disabled = previouslyDisabled;
            }
        }
    }

    // ── Format helpers ──
    function formatBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
        if (bytes < 1024 * 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
        return (bytes / (1024 * 1024 * 1024 * 1024)).toFixed(2) + ' TB';
    }
    function deepClone(value) {
        if (typeof structuredClone === 'function') return structuredClone(value);
        return JSON.parse(JSON.stringify(value));
    }
    function safeSerialize(value, sortKeys = false) {
        try {
            if (sortKeys) {
                return JSON.stringify(value, (_, v) =>
                    v && typeof v === 'object' && !Array.isArray(v)
                        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
                        : v
                );
            }
            return JSON.stringify(value);
        } catch { return String(value); }
    }
    function areValuesEqual(a, b) {
        return safeSerialize(a, true) === safeSerialize(b, true);
    }
    function isPlainObject(value) {
        return !!value && typeof value === 'object' && !Array.isArray(value);
    }
    function isSafeObjectKey(key) {
        return typeof key === 'string' && !UNSAFE_OBJECT_KEYS.has(key);
    }
    function sanitizeSettingsObject(settings) {
        if (!isPlainObject(settings)) return {};
        const out = {};
        for (const [k, v] of Object.entries(settings)) {
            if (isSafeObjectKey(k)) out[k] = v;
        }
        return out;
    }
    function humanizeKey(key) {
        const meta = META[key];
        if (meta?.label) return meta.label;
        const normalized = String(key)
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return normalized.split(' ').map((w) => {
            const lower = w.toLowerCase();
            if (['url', 'urls', 'api', 'id', 'ids', 'ui', 'dvr', 'hls', 'mp4', 'vtt', 'srt'].includes(lower)) {
                return lower.toUpperCase();
            }
            return lower.charAt(0).toUpperCase() + lower.slice(1);
        }).join(' ');
    }

    function inferGroup(key) {
        return META[key]?.group || 'advanced';
    }

    function formatValuePreview(value) {
        if (typeof value === 'boolean') return value ? 'On' : 'Off';
        if (typeof value === 'number') return String(value);
        if (typeof value === 'string') {
            const compact = value.replace(/\s+/g, ' ').trim();
            if (!compact) return 'Empty';
            return compact.length > 60 ? compact.slice(0, 57) + '…' : compact;
        }
        if (Array.isArray(value)) return value.length + (value.length === 1 ? ' item' : ' items');
        if (value && typeof value === 'object') return Object.keys(value).length + ' keys';
        return 'Not set';
    }

    function toDomIdFragment(key) {
        return String(key).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'setting';
    }

    // ── Focus trap ──
    function getFocusableElements(root) {
        if (!root) return [];
        return Array.from(root.querySelectorAll(
            'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )).filter((el) => {
            if (!(el instanceof HTMLElement)) return false;
            if (el.closest('[hidden], [aria-hidden="true"], [inert]')) return false;
            const style = window.getComputedStyle(el);
            return style.display !== 'none' && style.visibility !== 'hidden' && el.getClientRects().length > 0;
        });
    }
    function trapFocusWithin(root, event) {
        if (event.key !== 'Tab') return;
        const focusable = getFocusableElements(root);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
            if (active === first || !root.contains(active)) { event.preventDefault(); last.focus(); }
            return;
        }
        if (active === last || !root.contains(active)) { event.preventDefault(); first.focus(); }
    }

    // ── Storage & state ──
    function isUserFacingSettingKey(key) {
        return !String(key).startsWith(INTERNAL_SETTING_KEY_PREFIX);
    }

    function getSettingKeys() {
        const keySet = new Set([
            ...Object.keys(DEFAULTS || {}),
            ...Object.keys(state.storedSettings || {}),
            ...Object.keys(state.draftSettings || {}),
        ]);
        return Array.from(keySet)
            .filter(isUserFacingSettingKey)
            .sort((a, b) => humanizeKey(a).localeCompare(humanizeKey(b)));
    }

    function matchesSearch(key, value) {
        if (!state.search) return true;
        const hay = [key, humanizeKey(key), inferGroup(key), META[key]?.desc || '', formatValuePreview(value)].join(' ').toLowerCase();
        return hay.includes(state.search);
    }
    function getActiveGroupLabel() {
        const group = GROUPS.find((g) => g.id === state.activeGroup);
        return group ? groupLabel(group, 'All Settings') : i18n('groupAll', 'All Settings');
    }
    function updateSettingsSearchState() {
        elements.settingsClearSearchButton.hidden = !elements.settingsSearch.value.trim();
    }
    function clearSettingsFilters({ focusSearch = false, announce = false } = {}) {
        const hadFilters = state.activeGroup !== 'all' || !!elements.settingsSearch.value.trim();
        state.activeGroup = 'all';
        state.search = '';
        elements.settingsSearch.value = '';
        updateSettingsSearchState();
        renderSettingsWorkspace();
        if (announce && hadFilters) showModalStatus('Filters cleared. Showing every setting again.', 'info');
        if (focusSearch) requestAnimationFrame(() => elements.settingsSearch.focus());
    }
    function getVisibleKeys() {
        return getSettingKeys().filter((key) => {
            if (!matchesSearch(key, state.draftSettings[key])) return false;
            if (state.activeGroup === 'all') return true;
            return inferGroup(key) === state.activeGroup;
        });
    }

    function summarizeData(settings) {
        return {
            enabledFeatures: Object.entries(settings).filter(([k, v]) => typeof v === 'boolean' && v && META[k]).length,
            totalFeatures: Object.entries(DEFAULTS).filter(([k, v]) => typeof v === 'boolean' && META[k]).length,
            sizeBytes: new Blob([JSON.stringify(settings)]).size,
            channels: (settings.blockedChannels || []).length,
            keywords: (settings.blockedKeywords || []).length,
            chatters: (settings.blockedChatters || []).length,
        };
    }

    async function renderStorageInfo() {
        try {
            const store = await chrome.storage.local.get(STORAGE_KEY);
            const settings = { ...DEFAULTS, ...(store[STORAGE_KEY] || {}) };
            const s = summarizeData(settings);
            elements.statFeatures.textContent = `${s.enabledFeatures}/${s.totalFeatures}`;
            elements.statSize.textContent = formatBytes(s.sizeBytes);
            elements.statChannels.textContent = String(s.channels);
            elements.statKeywords.textContent = String(s.keywords);
            elements.statChatters.textContent = String(s.chatters);
            elements.storageInfo.textContent =
                `Local storage is ready: ${s.enabledFeatures} of ${s.totalFeatures} feature toggles enabled, about ${formatBytes(s.sizeBytes)} stored. ` +
                `${s.channels} blocked ${pluralize(s.channels, 'channel')}, ` +
                `${s.keywords} blocked ${pluralize(s.keywords, 'keyword')}, ` +
                `and ${s.chatters} blocked ${pluralize(s.chatters, 'chatter')} are saved for backup or reset.`;
        } catch (err) {
            elements.storageInfo.textContent = 'Unable to read extension storage.';
            for (const el of [elements.statFeatures, elements.statSize, elements.statChannels, elements.statKeywords, elements.statChatters]) {
                el.textContent = '—';
            }
            showStatus('Storage read failed: ' + err.message, 'error');
        }
    }

    async function exportSettings() {
        try {
            let store = await chrome.storage.local.get(null);
            const includeCredentials = elements.exportCredentialsInput?.checked === true;

            // Collect per-site data from an open Rumble tab if one exists.
            // This matches the multi-key backup behaviour of the Astra Deck
            // options page — a reset/restore cycle actually round-trips
            // watch progress, bookmarks, search history, rant archives, etc.
            // If no Rumble tab is open, we fall back to settings-only.
            let localData = {};
            let tabsTouched = 0;
            try {
                const resp = await chrome.runtime.sendMessage({ action: 'getLocalData' });
                if (resp?.ok) {
                    localData = { ...localData, ...(resp.data || {}) };
                    tabsTouched = resp.tabs || 0;
                }
            } catch { /* no tabs / no receiver → settings-only export */ }

            // Re-read after the tab responds: its flush may have committed
            // while the first snapshot was in flight. The live tab remains
            // authoritative for any still-dirty key.
            store = await chrome.storage.local.get(null);
            localData = {
                ...Object.fromEntries(Object.entries(store)
                    .filter(([key, value]) => key.startsWith(ACTIVITY_PREFIX) && typeof value === 'string')
                    .map(([key, value]) => [key.slice(ACTIVITY_PREFIX.length), value])),
                ...localData,
            };
            const settings = store[STORAGE_KEY] || {};

            // Extension-storage activity that lives outside rx_settings. The
            // rant mirror is the only cross-video record of rants and no tab
            // has to be open to read it, unlike localData.
            let extensionData = {};
            try {
                extensionData = Object.fromEntries(
                    EXTENSION_STORAGE_BACKUP_KEYS
                        .filter((key) => store[key] !== undefined)
                        .map((key) => [key, store[key]]),
                );
            } catch { /* storage unavailable → settings and per-site data only */ }

            const data = {
                settings: RXSettingsSchema.sanitizeSettingsForTransport(settings, { includeCredentials }),
                localData, // empty object when no Rumble tab was available
                extensionData,
                exportVersion: 3,
                exportDate: new Date().toISOString(),
                rumblexVersion: manifest.version,
                credentialsIncluded: includeCredentials,
            };

            // v3.6.0 — Compression Streams API gzip export.
            // Universally supported across all browsers we ship to (Chrome 80+,
            // Firefox 121+, Safari 16.4+ — covers supported extension builds). Cuts the export
            // size by ~80% for typical settings JSON. Falls back to plain JSON
            // if CompressionStream is somehow unavailable (very old Chromium).
            const jsonText = JSON.stringify(data, null, 2);
            let blob, ext;
            if (typeof CompressionStream !== 'undefined') {
                try {
                    const stream = new Blob([jsonText]).stream().pipeThrough(new CompressionStream('gzip'));
                    const compressed = await new Response(stream).blob();
                    blob = new Blob([compressed], { type: 'application/gzip' });
                    ext = '.json.gz';
                } catch (gzErr) {
                    console.warn('[RumbleX] gzip export failed, falling back to plain JSON:', gzErr);
                }
            }
            if (!blob) {
                blob = new Blob([jsonText], { type: 'application/json' });
                ext = '.json';
            }
            const a = Object.assign(document.createElement('a'), {
                href: URL.createObjectURL(blob),
                download: 'rumblex_settings_' + new Date().toISOString().slice(0, 10) + ext,
            });
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 60000);

            const localKeys = Object.keys(localData).length;
            const sizeSuffix = ext === '.json.gz' ? ` (gzip, ${Math.round(blob.size / 1024)} KB)` : '';
            const activityKeys = Object.keys(extensionData).length;
            const activitySuffix = activityKeys
                ? ` Included stored activity ${activityKeys === 1 ? 'record' : 'records'} (rant history). The download probe cache is left out on purpose; it rebuilds itself.`
                : ' No stored activity records were present. The download probe cache is never exported; it rebuilds itself.';
            const suffix = localKeys
                ? ` Included ${localKeys} local activity ${localKeys === 1 ? 'record' : 'records'}.`
                : (tabsTouched === 0 ? ' No local watch activity was present.' : '');
            const credentialSuffix = includeCredentials
                ? ' This file contains usable credentials. Store it securely.'
                : ' Credentials were excluded.';
            showStatus('Settings exported' + sizeSuffix + '.' + suffix + activitySuffix + credentialSuffix, 'success');
        } catch (err) {
            showStatus('Export failed: ' + err.message, 'error');
        }
    }

    function normaliseImported(raw) {
        return RXSettingsSchema.normalizeStored(raw, DEFAULTS);
    }

    async function createSettingsSnapshot(reason) {
        return chrome.runtime.sendMessage({
            action: 'createSettingsSnapshot',
            reason,
            captureActivity: true,
        });
    }

    async function listSettingsSnapshots() {
        const response = await chrome.runtime.sendMessage({ action: 'listSettingsSnapshots' });
        if (!response?.ok) throw new Error(response?.error || response?.reason || 'Snapshot list failed');
        return response.snapshots || [];
    }

    async function restoreSettingsSnapshot(indexOrAt) {
        return chrome.runtime.sendMessage({ action: 'restoreSettingsSnapshot', indexOrAt });
    }

    async function readUtf8StreamLimited(stream, maxBytes) {
        const reader = stream.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: false });
        const chunks = [];
        let bytes = 0;
        try {
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                bytes += value?.byteLength || 0;
                if (bytes > maxBytes) {
                    await reader.cancel('decompressed-size-limit');
                    throw new Error('Decompressed import exceeds the 4.5 MB limit');
                }
                chunks.push(decoder.decode(value, { stream: true }));
            }
            chunks.push(decoder.decode());
            return chunks.join('');
        } finally {
            reader.releaseLock();
        }
    }

    async function importSettings(file) {
        if (!file) return;
        try {
            if (file.size > 10 * 1024 * 1024) throw new Error('Import file exceeds 10 MB limit');
            // v3.6.0 — Transparent gzip detection. If the file looks like
            // gzip (magic bytes 1f 8b) or has a .gz extension, decompress
            // it via DecompressionStream before JSON.parse. Falls through to
            // plain text on any decompress error so old plain-JSON exports
            // keep working.
            let text;
            const buf = await file.arrayBuffer();
            const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
            const isGzip = head[0] === 0x1f && head[1] === 0x8b;
            if (isGzip && typeof DecompressionStream !== 'undefined') {
                try {
                    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
                    text = await readUtf8StreamLimited(stream, IMPORT_LIMITS.totalBytes);
                } catch (dzErr) {
                    throw new Error('Gzip decompression failed: ' + dzErr.message);
                }
            } else {
                if (buf.byteLength > IMPORT_LIMITS.totalBytes) {
                    throw new Error('Import JSON exceeds the 4.5 MB limit');
                }
                text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
            }
            const data = JSON.parse(text);
            if (!data || typeof data !== 'object') throw new Error('Invalid format');

            // Back-compat: v1 export = { settings, exportVersion: 1 }.
            //              v2 export = { settings, localData, exportVersion: 2 }.
            //              ancient   = raw settings object at top level.
            let incoming;
            if (isPlainObject(data.settings)) incoming = data.settings;
            else if (isPlainObject(data)) incoming = data;
            else throw new Error('No settings block found');
            // Ordinary exports omit credentials. The background writer keeps
            // omitted secrets at commit time, after earlier queued writes land.
            // A credential-bearing export still replaces keys it includes.
            const sanitized = normaliseImported(incoming);

            if (new Blob([JSON.stringify(sanitized)]).size > IMPORT_LIMITS.totalBytes) {
                throw new Error('Import data is too large for extension storage');
            }

            const extensionData = isPlainObject(data.extensionData) ? data.extensionData : null;
            const localData = isPlainObject(data.localData) ? data.localData : null;
            const hasMirror = extensionData?.rx_rant_stats_mirror !== undefined;
            const imported = await importStoredSettings(sanitized, {
                localData,
                mirrorProvided: hasMirror,
                mirror: extensionData?.rx_rant_stats_mirror,
            });
            const snapshot = imported.snapshot;

            // v2+: restore per-site data centrally, then ask open Rumble tabs
            // to discard legacy page copies. Closed origins carry a durable
            // cleanup marker that is consumed when each one next opens.
            let restoreSummary = '';
            const restoreErrors = [];

            if ((localData && Object.keys(localData).length) || hasMirror) {
                const activity = imported.activity || {};
                if (hasMirror && activity.mirrorWritten) restoreSummary += ' Restored stored rant activity.';
                if (activity.pending) {
                    restoreSummary += ' Saved activity was restored; legacy page copies will be cleaned when each Rumble origin opens.';
                } else if (activity.written) {
                    restoreSummary += ` Restored ${activity.written} saved activity ${activity.written === 1 ? 'item' : 'items'}.`;
                }
            }

            await renderStorageInfo();
            await refreshSettingsState({ resetDraft: true });
            await refreshSnapshotList();
            if (state.modalOpen) renderSettingsWorkspace();
            const snapshotNote = snapshot?.ok
                ? ' Snapshot captured first.'
                : ' Backup history is disabled, so this import cannot be undone automatically.';
            const message = 'Settings imported.' + snapshotNote + ' Reload open Rumble tabs to apply.' + restoreSummary
                + (restoreErrors.length ? ' ' + restoreErrors.join(' ') : '');
            if (snapshot?.ok) {
                showStatusWithAction(message, restoreErrors.length ? 'error' : 'success', 'Undo import', async () => {
                    const restored = await restoreSettingsSnapshot(snapshot.at);
                    await refreshSettingsState({ resetDraft: true });
                    await refreshSnapshotList();
                    if (state.modalOpen) renderSettingsWorkspace();
                    const undoMessage = restored?.ok
                        ? 'Import undone.'
                        : restored?.partial
                            ? 'Undo could not fully restore the prior data. Reload RumbleX and use the newest snapshot.'
                            : 'Undo failed: ' + (restored?.error || restored?.reason || 'unknown') + '.';
                    showStatus(undoMessage, restored?.ok ? 'success' : 'error');
                });
            } else {
                showStatus(message, restoreErrors.length ? 'error' : 'success');
            }
        } catch (err) {
            showStatus('Import failed: ' + err.message, 'error');
        } finally {
            elements.importFile.value = '';
        }
    }

    async function resetSettings() {
        try {
            showStatus('Resetting local settings and open Rumble-tab data…', 'info');
            // This wipe has no confirmation dialog by design — the pre-reset
            // snapshot IS the undo. If capturing it throws, the undo path is
            // gone, so abort rather than performing an irreversible reset.
            // A user who deliberately disabled backup history is a different
            // case: that is an informed opt-out, so proceed and say so.
            let resetResult;
            try {
                resetResult = await resetStoredSettings();
            } catch (snapshotError) {
                const detail = snapshotError?.partial
                    ? 'Reset failed and automatic recovery was incomplete. Reload RumbleX and use the newest snapshot to restore your data.'
                    : 'Reset cancelled: ' + (snapshotError?.message || snapshotError) + '. Nothing was changed.';
                showStatus(
                    detail,
                    'error',
                );
                return;
            }

            // The background captured the snapshot, cleared extension-owned
            // records, and coordinated open Rumble origins on one serialized
            // write lane. Closed origins retain a first-open cleanup marker.
            const snapshot = resetResult.snapshot;
            const activityCleared = Number(resetResult.activityCleared) || 0;

            await renderStorageInfo();
            await refreshSettingsState({ resetDraft: true });
            if (state.modalOpen) renderSettingsWorkspace();
            const tabsTouched = resetResult.tabs || 0;
            const cleared = resetResult.cleared || 0;
            const suffix = tabsTouched
                ? ` Cleared ${cleared} per-site ${cleared === 1 ? 'key' : 'keys'} across ${tabsTouched} open ${tabsTouched === 1 ? 'Rumble tab' : 'Rumble tabs'}.`
                : (resetResult.pendingClear
                    ? ' Per-site data clear is staged and will run automatically next time a Rumble tab opens.'
                    : ' No Rumble tab was open; per-site data was not reachable.');
            const snapshotNote = snapshot?.ok
                ? ' Snapshot captured first.'
                : ' No snapshot was taken because backup history is turned off. This reset cannot be undone.';
            const activityNote = activityCleared
                ? ` Cleared ${activityCleared} saved activity ${activityCleared === 1 ? 'item' : 'items'}.`
                : '';
            const message = 'All settings cleared.' + snapshotNote + activityNote + suffix;
            const archiveFolderNote = resetResult.archiveFolderCleared
                ? ' Saved folder access was disconnected and is not included in Undo.'
                : '';
            await refreshSnapshotList();
            if (snapshot?.ok) {
                showStatusWithAction(message + archiveFolderNote, 'success', 'Undo reset', async () => {
                    const restored = await restoreSettingsSnapshot(snapshot.at);
                    await refreshSettingsState({ resetDraft: true });
                    await renderStorageInfo();
                    await refreshSnapshotList();
                    if (state.modalOpen) renderSettingsWorkspace();
                    const undoMessage = restored?.ok
                        ? 'Reset undone. Select saved download folders again if you previously used them.'
                        : restored?.partial
                            ? 'Undo could not fully restore the prior data. Reload RumbleX and use the newest snapshot.'
                            : 'Undo failed: ' + (restored?.error || restored?.reason || 'unknown') + '.';
                    showStatus(undoMessage, restored?.ok ? 'success' : 'error');
                });
            } else {
                showStatus(message + archiveFolderNote, 'success');
            }
        } catch (err) {
            showStatus('Reset failed: ' + err.message, 'error');
        }
    }

    async function refreshSettingsState({ resetDraft = false } = {}) {
        const result = await chrome.storage.local.get(STORAGE_KEY);
        state.storedSettings = sanitizeSettingsObject(result[STORAGE_KEY] || {});
        state.resolvedSettings = { ...deepClone(DEFAULTS), ...deepClone(state.storedSettings) };
        if (resetDraft || !state.modalOpen || state.dirtyKeys.size === 0) {
            state.draftSettings = deepClone(state.resolvedSettings);
            state.dirtyKeys.clear();
            state.invalidKeys.clear();
        }
    }

    function updateDirtyStateForKey(key) {
        if (areValuesEqual(state.draftSettings[key], state.resolvedSettings[key])) {
            state.dirtyKeys.delete(key);
        } else {
            state.dirtyKeys.add(key);
        }
    }

    function updateModalHeaderState() {
        const totalCount = getSettingKeys().length;
        const visibleCount = getVisibleKeys().length;
        const dirtyCount = state.dirtyKeys.size;
        const invalidCount = state.invalidKeys.size;
        const searchValue = elements.settingsSearch.value.trim();
        const hasFilters = state.activeGroup !== 'all' || !!searchValue;
        const activeGroupLabel = getActiveGroupLabel();

        elements.settingsTotalCount.textContent = String(totalCount);
        elements.settingsDirtyCount.textContent = String(dirtyCount);
        elements.settingsProblemCount.textContent = String(invalidCount);
        elements.settingsProblemChip.hidden = invalidCount === 0;
        elements.settingsSaveButton.disabled = dirtyCount === 0 || invalidCount > 0;
        elements.settingsDiscardButton.disabled = dirtyCount === 0 && invalidCount === 0;
        elements.settingsRestoreDefaultsButton.disabled = Object.keys(DEFAULTS).length === 0;
        elements.settingsClearFiltersButton.hidden = !hasFilters;
        updateSettingsSearchState();

        const banner = elements.settingsWorkspaceBanner;
        banner.classList.remove('is-warning', 'is-error', 'is-filtered', 'is-shield');

        let title = i18n('settingsInSync', 'Everything is in sync');
        let note = i18n('settingsLocalUntilSave', 'Changes stay local until you save them.');

        if (invalidCount > 0) {
            banner.classList.add('is-error');
            title = `${invalidCount} ${pluralize(invalidCount, 'field')} need${invalidCount === 1 ? 's' : ''} attention`;
            note = 'Fix the highlighted cards before saving.';
        } else if (dirtyCount > 0) {
            banner.classList.add('is-warning');
            title = `${dirtyCount} unsaved ${pluralize(dirtyCount, 'change')} ready`;
            note = 'Review the highlighted cards, then save to apply. Reload open Rumble tabs after save.';
        } else if (state.activeGroup === 'ad-blocking' && !searchValue) {
            banner.classList.add('is-shield');
            title = i18n('networkShieldActive', 'Network shield active');
            note = i18n('networkShieldVerified', '7 verified request rules') + ' · '
                + requestShieldModeLabel + ' · '
                + i18n('networkShieldDomNote', 'Ad Nuker controls the remaining DOM cleanup.');
        } else if (hasFilters) {
            banner.classList.add('is-filtered');
            title = visibleCount === 0 ? 'Filtered view is empty' : `Showing ${visibleCount} ${pluralize(visibleCount, 'setting')}`;
            if (state.activeGroup !== 'all' && searchValue) note = `Viewing ${activeGroupLabel.toLowerCase()} settings matching "${searchValue}".`;
            else if (state.activeGroup !== 'all') note = `Viewing only the ${activeGroupLabel.toLowerCase()} group.`;
            else note = `Showing settings matching "${searchValue}".`;
        }
        elements.settingsWorkspaceTitle.textContent = title;
        elements.settingsWorkspaceNote.textContent = note;

        let summary = hasFilters
            ? `${visibleCount} of ${totalCount} ${pluralize(totalCount, 'setting')} visible`
            : `${totalCount} ${pluralize(totalCount, 'setting')} ready to review`;
        if (state.activeGroup !== 'all' && searchValue) summary += ` in ${activeGroupLabel} for "${searchValue}"`;
        else if (state.activeGroup !== 'all') summary += ` in ${activeGroupLabel}`;
        else if (searchValue) summary += ` matching "${searchValue}"`;
        summary += '.';
        if (dirtyCount > 0) summary += ` ${dirtyCount} unsaved ${pluralize(dirtyCount, 'change')} ready to apply.`;
        if (invalidCount > 0) summary += ` ${invalidCount} ${pluralize(invalidCount, 'field')} need${invalidCount === 1 ? 's' : ''} attention.`;
        elements.settingsModalSummary.textContent = summary;
    }

    function updateCardState(card, key) {
        const dirty = state.dirtyKeys.has(key);
        const invalid = state.invalidKeys.has(key);
        const currentValue = state.draftSettings[key];
        const storedValue = state.resolvedSettings[key];
        const defaultValue = DEFAULTS[key];
        card.classList.toggle('is-dirty', dirty);
        card.classList.toggle('is-invalid', invalid);
        card.querySelectorAll('input, textarea, select').forEach((control) => {
            control.setAttribute('aria-invalid', invalid ? 'true' : 'false');
        });
        const badge = card.querySelector('.settings-item-state');
        if (badge) {
            badge.classList.toggle('is-problem', invalid);
            badge.hidden = !dirty && !invalid;
            badge.textContent = invalid ? 'Needs Fix' : dirty ? 'Pending Save' : '';
        }
        const footer = card.querySelector('.settings-item-footer');
        if (footer && !card.classList.contains('is-complex')) footer.hidden = !dirty && !invalid;
        const hint = card.querySelector('.settings-item-hint');
        // An unimplemented row has one thing to say and it never changes, so it
        // wins over the dirty/default/stored hints below.
        if (card.dataset.unimplemented === 'true') {
            if (footer) footer.hidden = false;
            if (hint) hint.textContent = 'Not implemented yet - ' + (card.dataset.unimplementedReason || '');
            return;
        }
        if (hint) {
            if (invalid) {
                hint.textContent = 'Fix this field before saving. Invalid draft values stay local to this editor.';
            } else if (dirty) {
                if (defaultValue !== undefined && areValuesEqual(currentValue, defaultValue)) {
                    hint.textContent = `Back at the default (${formatValuePreview(defaultValue)}). Save to replace the stored value.`;
                } else if (defaultValue === undefined) {
                    hint.textContent = `Stored: ${formatValuePreview(storedValue)}. Save to keep this custom value.`;
                } else {
                    hint.textContent = `Stored: ${formatValuePreview(storedValue)} • Default: ${formatValuePreview(defaultValue)}. Save to apply.`;
                }
            } else {
                hint.textContent = defaultValue === undefined
                    ? 'Stored setting with no default.'
                    : areValuesEqual(storedValue, defaultValue)
                        ? `At the default: ${formatValuePreview(defaultValue)}.`
                        : `Stored: ${formatValuePreview(storedValue)} • Default: ${formatValuePreview(defaultValue)}.`;
            }
        }
    }

    function focusFirstInvalidControl() {
        const card = elements.settingsList.querySelector('.settings-item.is-invalid');
        if (!card) return;
        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        card.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
        const ctl = card.querySelector('input, textarea, select');
        if (ctl instanceof HTMLElement) {
            ctl.focus();
            if (typeof ctl.select === 'function' && (ctl.tagName === 'INPUT' || ctl.tagName === 'TEXTAREA')) ctl.select();
        }
    }

    function parseListInput(rawValue, referenceArray) {
        const lines = rawValue.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const template = Array.isArray(referenceArray) ? referenceArray.find((item) => item != null) : undefined;
        const itemType = typeof template;
        if (itemType === 'number') {
            const parsed = lines.map(Number);
            if (parsed.some(Number.isNaN)) throw new Error('List expects numbers');
            return parsed;
        }
        if (itemType === 'boolean') {
            return lines.map((l) => {
                const lo = l.toLowerCase();
                if (lo === 'true') return true;
                if (lo === 'false') return false;
                throw new Error('List expects true/false values');
            });
        }
        return lines;
    }

    function applyControlAccessibility(control, key, meta, opts = {}) {
        control.id = meta.controlId;
        control.name = key;
        control.setAttribute('aria-describedby', `${meta.descriptionId} ${meta.hintId}`);
        if ('autocomplete' in control) control.autocomplete = opts.autocomplete || 'off';
        if ('spellcheck' in control && opts.spellcheck === false) control.spellcheck = false;
        return control;
    }

    // Keys whose values are restricted to a small known set. Rendering these
    // as <select> dropdowns prevents users from typing typos that would
    // silently fall back to the default at runtime.
    const ENUM_CHOICES = {
        theme: Object.entries(RXSettingsSchema.THEMES).map(([value, palette]) => ({
            value,
            label: palette.label,
        })),
        siteTheme: [
            { value: 'system', label: 'System' },
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Light' },
        ],
        pageDensity: [
            { value: 'dense', label: 'Compact' },
            { value: 'normal', label: 'Balanced' },
            { value: 'showcase', label: 'Showcase' },
        ],
        titleNormalizerMode: [
            { value: 'sentence', label: 'Sentence case' },
            { value: 'title', label: 'Title Case' },
        ],
        downloadMuxerEngine: [
            { value: 'mediabunnyWebCodecs', label: 'Mediabunny + WebCodecs (default)' },
            { value: 'muxjs', label: 'mux.js (legacy fallback)' },
        ],
        segmentSkipMode: [
            { value: 'localOnly', label: 'Only on this device' },
            { value: 'community', label: 'Share with my own server' },
        ],
    };

    // Free-text keys the schema would quietly blank on save. Flagging them
    // here turns a typo into "Needs Fix" instead of a value that vanishes.
    const TEXT_VALIDATORS = {
        segmentServerUrl: (text) => !text.trim() || !!RXSettingsSchema.safeSegmentServerUrl(text),
        segmentSubmitterId: (text) => !text || !!RXSettingsSchema.safeSegmentSubmitterId(text),
    };

    function inferControlKind(value, defaultValue, key) {
        if (key && ENUM_CHOICES[key]) return 'enum';
        const ref = value !== undefined ? value : defaultValue;
        if (typeof ref === 'boolean') return 'toggle';
        if (typeof ref === 'number') return 'number';
        if (Array.isArray(ref)) {
            return ref.every((item) => item == null || ['string', 'number', 'boolean'].includes(typeof item)) ? 'list' : 'json';
        }
        if (ref && typeof ref === 'object') return 'json';
        if (typeof ref === 'string' && (ref.includes('\n') || ref.length > 70)) return 'textarea';
        return 'text';
    }
    function formatControlKindLabel(k) {
        return { toggle: 'Toggle', number: 'Number', list: 'List', json: 'JSON', textarea: 'Long Text', enum: 'Choice' }[k] || 'Text';
    }

    function renderEnumControl(card, key, value, meta) {
        const select = document.createElement('select');
        applyControlAccessibility(select, key, meta);
        const choices = ENUM_CHOICES[key] || [];
        for (const choice of choices) {
            const opt = document.createElement('option');
            opt.value = choice.value;
            opt.textContent = choice.label;
            if (choice.value === value) opt.selected = true;
            select.appendChild(opt);
        }
        select.addEventListener('change', () => {
            state.draftSettings[key] = select.value;
            state.invalidKeys.delete(key);
            updateDirtyStateForKey(key);
            updateCardState(card, key);
            updateModalHeaderState();
        });
        return select;
    }

    function renderTextControl(card, key, value, isMultiline, meta) {
        const input = document.createElement(isMultiline ? 'textarea' : 'input');
        if (!isMultiline) input.type = 'text';
        applyControlAccessibility(input, key, meta, { spellcheck: false });
        input.value = value == null ? '' : String(value);
        input.addEventListener('input', () => {
            state.draftSettings[key] = input.value;
            if (TEXT_VALIDATORS[key] && !TEXT_VALIDATORS[key](input.value)) state.invalidKeys.add(key);
            else state.invalidKeys.delete(key);
            updateDirtyStateForKey(key);
            updateCardState(card, key);
            updateModalHeaderState();
        });
        return input;
    }
    function renderNumberControl(card, key, value, meta) {
        const input = document.createElement('input');
        input.type = 'number';
        input.inputMode = Number.isInteger(value) ? 'numeric' : 'decimal';
        applyControlAccessibility(input, key, meta);
        input.value = String(value ?? 0);
        input.step = Number.isInteger(value) ? '1' : 'any';
        input.addEventListener('input', () => {
            if (input.value.trim() === '') {
                state.invalidKeys.add(key);
            } else {
                const n = Number(input.value);
                if (Number.isNaN(n)) state.invalidKeys.add(key);
                else { state.draftSettings[key] = n; state.invalidKeys.delete(key); updateDirtyStateForKey(key); }
            }
            updateCardState(card, key);
            updateModalHeaderState();
        });
        return input;
    }
    function renderToggleControl(card, key, value, meta) {
        const label = document.createElement('label');
        label.className = 'settings-item-toggle';
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(value);
        applyControlAccessibility(input, key, meta);
        const track = document.createElement('span');
        track.className = 'settings-item-toggle-track';
        input.addEventListener('change', () => {
            state.draftSettings[key] = input.checked;
            state.invalidKeys.delete(key);
            updateDirtyStateForKey(key);
            updateCardState(card, key);
            updateModalHeaderState();
        });
        label.append(input, track);
        return label;
    }
    function renderListControl(card, key, value, defaultValue, meta) {
        const ta = document.createElement('textarea');
        applyControlAccessibility(ta, key, meta, { spellcheck: false });
        ta.value = Array.isArray(value) ? value.join('\n') : '';
        ta.addEventListener('input', () => {
            try {
                state.draftSettings[key] = parseListInput(ta.value, value ?? defaultValue);
                state.invalidKeys.delete(key);
                updateDirtyStateForKey(key);
            } catch { state.invalidKeys.add(key); }
            updateCardState(card, key);
            updateModalHeaderState();
        });
        return ta;
    }
    function renderJsonControl(card, key, value, meta) {
        const ta = document.createElement('textarea');
        applyControlAccessibility(ta, key, meta, { spellcheck: false });
        ta.value = JSON.stringify(value ?? {}, null, 2);
        ta.addEventListener('input', () => {
            try {
                const parsed = JSON.parse(ta.value);
                if (value != null && typeof value === 'object' && (typeof parsed !== 'object' || parsed === null)) {
                    state.invalidKeys.add(key);
                } else {
                    state.draftSettings[key] = parsed;
                    state.invalidKeys.delete(key);
                    updateDirtyStateForKey(key);
                }
            } catch { state.invalidKeys.add(key); }
            updateCardState(card, key);
            updateModalHeaderState();
        });
        return ta;
    }

    // 27 random bytes are exactly 36 base64url characters, inside the 30 to
    // 64 a stock SponsorBlock server and the schema accept. Only ever made on
    // a click, never on install or on save.
    function generateSegmentSubmitterId() {
        const bytes = new Uint8Array(27);
        crypto.getRandomValues(bytes);
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function describeSegmentServerTest(response) {
        if (response?.ok) return { ok: true, text: i18n('segmentServerTestOk', 'Connected. Your server answered.') };
        switch (response?.reason) {
            case 'disabled':
                return { ok: false, text: i18n('segmentServerTestDisabled', 'Set Segment Server Sharing to "Share with my own server" and save first.') };
            case 'not-configured':
                return { ok: false, text: i18n('segmentServerTestNoAddress', 'Enter your server address and save first.') };
            case 'timeout':
                return { ok: false, text: i18n('segmentServerTestTimeout', 'Your server did not answer within 6 seconds.') };
            case 'http':
                return {
                    ok: false,
                    text: i18n('segmentServerTestHttp', 'Your server answered with an error (HTTP {status}).')
                        .split('{status}').join(String(response.status || '?')),
                };
            case 'invalid-response':
            case 'too-large':
                return { ok: false, text: i18n('segmentServerTestInvalid', 'Something answered, but it does not look like a SponsorBlock server.') };
            default:
                return { ok: false, text: i18n('segmentServerTestFailed', 'Could not reach your server. Check the address and that the server is running.') };
        }
    }

    // The worker only ever uses the saved address, so a test of an unsaved
    // draft would test the wrong server. Say so instead of guessing.
    async function testSegmentServer(button, result) {
        const report = (text, ok) => {
            result.textContent = text;
            result.classList.toggle('is-ok', ok);
            result.classList.toggle('is-error', !ok);
            showModalStatus(text, ok ? 'success' : 'error');
        };
        if (['segmentSkipMode', 'segmentServerUrl'].some((k) => state.dirtyKeys.has(k) || state.invalidKeys.has(k))) {
            report(i18n('segmentServerTestSaveFirst', 'Save your changes first. The test uses the saved address.'), false);
            return;
        }
        await runWithBusyButton(button, i18n('segmentServerTesting', 'Testing…'), async () => {
            let response = null;
            try {
                response = await chrome.runtime.sendMessage({ action: 'segmentServerLookup', videoId: 'vrumblextest' });
            } catch { response = null; }
            const outcome = describeSegmentServerTest(response);
            report(outcome.text, outcome.ok);
        });
    }

    function renderCardActions(card, key) {
        if (key !== 'segmentServerUrl' && key !== 'segmentSubmitterId') return null;
        const row = document.createElement('div');
        row.className = 'settings-item-actions';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'settings-item-action';
        const result = document.createElement('span');
        result.className = 'settings-item-action-result';
        result.setAttribute('role', 'status');
        result.setAttribute('aria-live', 'polite');
        if (key === 'segmentSubmitterId') {
            button.textContent = i18n('segmentServerGenerate', 'Generate');
            button.addEventListener('click', () => {
                const id = generateSegmentSubmitterId();
                state.draftSettings[key] = id;
                const input = card.querySelector('input');
                if (input) input.value = id;
                state.invalidKeys.delete(key);
                updateDirtyStateForKey(key);
                updateCardState(card, key);
                updateModalHeaderState();
                showModalStatus(i18n('segmentServerGenerated', 'New submitter ID made. Save to keep it.'), 'info');
            });
        } else {
            button.textContent = i18n('segmentServerTest', 'Test connection');
            button.addEventListener('click', () => { void testSegmentServer(button, result); });
        }
        row.append(button, result);
        return row;
    }

    function renderSettingsGroups() {
        const keys = getSettingKeys().filter((k) => matchesSearch(k, state.draftSettings[k]));
        const counts = new Map();
        GROUPS.forEach((g) => counts.set(g.id, 0));
        keys.forEach((k) => {
            const g = inferGroup(k);
            counts.set(g, (counts.get(g) || 0) + 1);
            counts.set('all', (counts.get('all') || 0) + 1);
        });
        if (state.activeGroup !== 'all' && (counts.get(state.activeGroup) || 0) === 0) state.activeGroup = 'all';

        const frag = document.createDocumentFragment();
        GROUPS.forEach((group) => {
            if (group.id !== 'all' && (counts.get(group.id) || 0) === 0) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'settings-group-button' + (state.activeGroup === group.id ? ' active' : '');
            btn.dataset.group = group.id;
            if (state.activeGroup === group.id) btn.setAttribute('aria-current', 'true');
            const label = document.createElement('span');
            label.textContent = groupLabel(group);
            const count = document.createElement('span');
            count.className = 'settings-group-count';
            count.textContent = String(counts.get(group.id) || 0);
            btn.append(label, count);
            btn.addEventListener('click', () => { state.activeGroup = group.id; renderSettingsWorkspace(); });
            frag.appendChild(btn);
        });
        elements.settingsGroups.replaceChildren(frag);
    }

    function createSettingsCard(key) {
        const currentValue = state.draftSettings[key];
        const defaultValue = DEFAULTS[key];
        const groupId = inferGroup(key);
        const resolvedGroupLabel = groupLabel(groupId, 'Advanced');
        const controlKind = inferControlKind(currentValue, defaultValue, key);
        const controlKindLabel = formatControlKindLabel(controlKind);
        const isToggle = controlKind === 'toggle';
        const isComplex = controlKind === 'list' || controlKind === 'json' || controlKind === 'textarea';
        const idBase = toDomIdFragment(key);
        const controlMeta = {
            controlId: `settings-control-${idBase}`,
            titleId: `settings-title-${idBase}`,
            descriptionId: `settings-description-${idBase}`,
            hintId: `settings-hint-${idBase}`,
        };

        const card = document.createElement('article');
        card.className = 'settings-item' + (isToggle ? ' is-toggle' : '') + (isComplex ? ' is-complex' : '');
        card.dataset.key = key;
        card.tabIndex = -1;
        card.title = key;
        card.setAttribute('aria-labelledby', controlMeta.titleId);

        const titleRow = document.createElement('div');
        titleRow.className = 'settings-item-title-row';
        const title = document.createElement('label');
        title.className = 'settings-item-title';
        title.id = controlMeta.titleId;
        title.htmlFor = controlMeta.controlId;
        title.textContent = humanizeKey(key);
        titleRow.appendChild(title);

        const groupTag = document.createElement('span');
        groupTag.className = 'settings-item-group';
        groupTag.textContent = resolvedGroupLabel;
        titleRow.appendChild(groupTag);

        if (isComplex) {
            const typeBadge = document.createElement('span');
            typeBadge.className = 'settings-item-type';
            typeBadge.textContent = controlKindLabel;
            titleRow.appendChild(typeBadge);
        }

        const stateBadge = document.createElement('span');
        stateBadge.className = 'settings-item-badge settings-item-state';
        stateBadge.hidden = true;
        titleRow.appendChild(stateBadge);

        // A control that saves but changes nothing is worse than no control, so
        // say so plainly instead of letting the user infer it from behavior.
        const unimplementedReason = UNIMPLEMENTED[key];
        if (unimplementedReason) {
            card.classList.add('is-unimplemented');
            card.dataset.unimplemented = 'true';
            card.dataset.unimplementedReason = unimplementedReason;
            const badge = document.createElement('span');
            badge.className = 'settings-item-badge settings-item-unimplemented';
            badge.textContent = 'Not implemented yet';
            badge.title = unimplementedReason;
            titleRow.appendChild(badge);
        }

        if (isToggle) {
            const right = document.createElement('div');
            right.className = 'settings-item-right';
            right.appendChild(renderToggleControl(card, key, currentValue, controlMeta));
            card.appendChild(titleRow);
            card.appendChild(right);
        } else {
            card.appendChild(titleRow);
            const desc = META[key]?.desc;
            if (desc || isComplex) {
                const description = document.createElement('p');
                description.className = 'settings-item-description';
                description.id = controlMeta.descriptionId;
                description.textContent = desc || `Editing a ${controlKindLabel.toLowerCase()} setting.`;
                card.appendChild(description);
            }
            const wrap = document.createElement('div');
            wrap.className = 'settings-item-control';
            if (controlKind === 'number') wrap.appendChild(renderNumberControl(card, key, currentValue, controlMeta));
            else if (controlKind === 'list') wrap.appendChild(renderListControl(card, key, currentValue, defaultValue, controlMeta));
            else if (controlKind === 'json') wrap.appendChild(renderJsonControl(card, key, currentValue, controlMeta));
            else if (controlKind === 'enum') wrap.appendChild(renderEnumControl(card, key, currentValue, controlMeta));
            else wrap.appendChild(renderTextControl(card, key, currentValue, controlKind === 'textarea', controlMeta));
            card.appendChild(wrap);
            const actions = renderCardActions(card, key);
            if (actions) card.appendChild(actions);
        }

        const footer = document.createElement('div');
        footer.className = 'settings-item-footer';
        if (!isComplex) footer.hidden = true;
        const hint = document.createElement('div');
        hint.className = 'settings-item-hint';
        hint.id = controlMeta.hintId;
        footer.appendChild(hint);

        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'settings-reset-inline';
        resetBtn.textContent = 'Reset';
        resetBtn.disabled = defaultValue === undefined;
        if (defaultValue === undefined) {
            resetBtn.title = 'No default available.';
            resetBtn.setAttribute('aria-label', `Reset ${humanizeKey(key)} (no default available)`);
        } else {
            resetBtn.title = `Reset ${humanizeKey(key)} to ${formatValuePreview(defaultValue)}`;
            resetBtn.setAttribute('aria-label', `Reset ${humanizeKey(key)} to ${formatValuePreview(defaultValue)}`);
        }
        resetBtn.addEventListener('click', () => {
            if (defaultValue === undefined) return;
            state.draftSettings[key] = deepClone(defaultValue);
            state.invalidKeys.delete(key);
            updateDirtyStateForKey(key);
            renderSettingsWorkspace({ preserveScroll: true });
            showModalStatus(`${humanizeKey(key)} restored to its default. Save to apply.`, 'info');
        });
        footer.appendChild(resetBtn);
        card.appendChild(footer);

        // Disable every input on an unimplemented row and state the reason in
        // the footer hint, which is already the row's accessible description
        // target. The value stays visible and stays in exports/backups; it just
        // stops advertising itself as something the user can act on.
        if (unimplementedReason) {
            card.querySelectorAll('input, select, textarea, button').forEach((control) => {
                control.disabled = true;
            });
        }

        updateCardState(card, key);
        return card;
    }

    function updateSettingsEmptyState(totalCount) {
        const searchValue = elements.settingsSearch.value.trim();
        const activeGroupLabel = getActiveGroupLabel();
        const hasFilters = state.activeGroup !== 'all' || !!searchValue;
        let eyebrow = i18n('filteredView', 'Filtered View');
        let title = i18n('noSettingsMatch', 'No settings match this view');
        let copy = i18n('broaderSearchOrGroup', 'Try a broader search or switch back to All Settings.');
        let showReset = hasFilters;
        if (totalCount === 0) {
            eyebrow = i18n('catalogLabel', 'Catalog'); title = i18n('noSettingsAvailable', 'No settings are available');
            copy = i18n('noSettingsFound', 'No defaults or stored settings were found.'); showReset = false;
        } else if (state.activeGroup !== 'all' && searchValue) {
            title = i18n('noSettingsMatchSearchHere', 'No settings match this search here');
            copy = `Try a broader search or clear the ${activeGroupLabel.toLowerCase()} filter.`;
        } else if (state.activeGroup !== 'all') {
            title = `No settings found in ${activeGroupLabel}`;
            copy = i18n('switchGroupsOrAll', 'Switch groups or jump back to All Settings.');
        } else if (searchValue) {
            title = i18n('noSettingsMatchSearch', 'No settings match this search');
            copy = i18n('shorterKeywordOrClear', 'Try a shorter keyword or clear the filter.');
        }
        elements.settingsEmptyEyebrow.textContent = eyebrow;
        elements.settingsEmptyTitle.textContent = title;
        elements.settingsEmptyCopy.textContent = copy;
        elements.settingsEmptyResetButton.hidden = !showReset;
    }

    function renderSettingsList() {
        const visibleKeys = getVisibleKeys();
        const totalCount = getSettingKeys().length;
        elements.settingsEmpty.hidden = visibleKeys.length > 0;
        elements.settingsList.hidden = visibleKeys.length === 0;
        if (visibleKeys.length === 0) {
            elements.settingsList.replaceChildren();
            updateSettingsEmptyState(totalCount);
            return;
        }
        const frag = document.createDocumentFragment();
        visibleKeys.forEach((k) => frag.appendChild(createSettingsCard(k)));
        elements.settingsList.replaceChildren(frag);
    }

    function renderSettingsWorkspace({ preserveScroll = false } = {}) {
        const prev = preserveScroll ? elements.settingsList.scrollTop : 0;
        renderSettingsGroups();
        renderSettingsList();
        updateModalHeaderState();
        if (preserveScroll) elements.settingsList.scrollTop = prev;
    }

    async function openSettingsModal() {
        try {
            await refreshSettingsState({ resetDraft: true });
        } catch (err) {
            showStatus('Unable to open settings right now: ' + err.message, 'error');
            return;
        }
        clearModalStatus();
        state.activeGroup = 'all';
        state.search = '';
        elements.settingsSearch.value = '';
        updateSettingsSearchState();
        state.lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        state.bodyOverflowBeforeModal = document.body.style.overflow;
        state.modalOpen = true;
        if (elements.pageShell) {
            elements.pageShell.setAttribute('aria-hidden', 'true');
            elements.pageShell.inert = true;
        }
        document.body.style.overflow = 'hidden';
        elements.settingsModalShell.hidden = false;
        renderSettingsWorkspace();
        requestAnimationFrame(() => elements.settingsSearch.focus());
    }

    async function requestCloseSettingsModal() {
        let discardedSummary = '';
        if (state.dirtyKeys.size > 0 || state.invalidKeys.size > 0) {
            const parts = [];
            if (state.dirtyKeys.size > 0) parts.push(`${state.dirtyKeys.size} unsaved ${pluralize(state.dirtyKeys.size, 'change')}`);
            if (state.invalidKeys.size > 0) parts.push(`${state.invalidKeys.size} ${pluralize(state.invalidKeys.size, 'invalid field')}`);
            discardedSummary = parts.join(' and ');
            state.draftSettings = deepClone(state.resolvedSettings);
            state.dirtyKeys.clear();
            state.invalidKeys.clear();
        }
        state.modalOpen = false;
        elements.settingsModalShell.hidden = true;
        if (elements.pageShell) {
            elements.pageShell.removeAttribute('aria-hidden');
            elements.pageShell.inert = false;
        }
        document.body.style.overflow = state.bodyOverflowBeforeModal;
        clearModalStatus();
        const restoreTarget = state.lastFocusedElement && state.lastFocusedElement.isConnected
            ? state.lastFocusedElement
            : elements.openSettingsModalButton;
        state.lastFocusedElement = null;
        requestAnimationFrame(() => restoreTarget?.focus());
        if (discardedSummary) showStatus(`Closed settings editor and discarded ${discardedSummary}.`, 'info');
    }

    async function saveSettingsDraft() {
        if (state.invalidKeys.size > 0) {
            showModalStatus('Fix invalid fields before saving.', 'error');
            focusFirstInvalidControl();
            return;
        }
        try {
            const patch = Object.fromEntries(
                [...state.dirtyKeys].map((key) => [key, deepClone(state.draftSettings[key])]),
            );
            const next = await patchStoredSettings(sanitizeSettingsObject(patch));

            state.storedSettings = deepClone(next);
            state.resolvedSettings = { ...deepClone(DEFAULTS), ...deepClone(next) };
            state.draftSettings = deepClone(state.resolvedSettings);
            state.dirtyKeys.clear();
            state.invalidKeys.clear();

            renderSettingsWorkspace({ preserveScroll: true });
            await renderStorageInfo();
            showStatus('Settings saved. Reload open Rumble tabs to apply.', 'success');
            showModalStatus('Settings saved. Reload open Rumble tabs to apply.', 'success');
        } catch (err) {
            showModalStatus('Save failed: ' + err.message, 'error');
        }
    }

    function discardDraft() {
        state.draftSettings = deepClone(state.resolvedSettings);
        state.dirtyKeys.clear();
        state.invalidKeys.clear();
        renderSettingsWorkspace({ preserveScroll: true });
        showModalStatus('Draft discarded. You are back in sync with stored settings.', 'info');
    }

    function restoreDefaultsDraft() {
        state.draftSettings = deepClone(DEFAULTS);
        state.invalidKeys.clear();
        state.dirtyKeys.clear();
        getSettingKeys().forEach((k) => updateDirtyStateForKey(k));
        renderSettingsWorkspace({ preserveScroll: true });
        showModalStatus('Defaults loaded into the draft. Save to apply them.', 'info');
    }

    // ── v3.1.0 — Snapshot + Privacy + Telemetry helpers ──
    // The actual logic lives in content.js (rxBackupSnapshot, rxListSnapshots,
    // rxRestoreSnapshot, rxBuildPrivacyReport, Selectors.drainTelemetry) and is
    // exposed via runtime messages. Options page lives in the extension origin
    // and cannot call those helpers directly — it sends a message to the active
    // Rumble tab via background.js relay.
    function sendToContent(action, payload) {
        return new Promise((resolve) => {
            try {
                chrome.tabs.query({ url: ['*://rumble.com/*', '*://*.rumble.com/*'] }, (tabs) => {
                    const tab = tabs && tabs.find((t) => typeof t.id === 'number');
                    if (!tab) { resolve({ ok: false, reason: 'no-rumble-tab' }); return; }
                    chrome.tabs.sendMessage(tab.id, { action, ...payload }, (resp) => {
                        void chrome.runtime.lastError;
                        resolve(resp || { ok: false, reason: 'no-response' });
                    });
                });
            } catch (e) { resolve({ ok: false, reason: 'send-failed', error: String(e?.message || e) }); }
        });
    }

    function formatTimestamp(ms) {
        const value = Number.isFinite(ms) ? ms : Date.parse(ms);
        if (!Number.isFinite(value)) return '—';
        try { return new Date(value).toISOString().replace('T', ' ').replace(/\..+$/, ''); }
        catch { return String(ms); }
    }

    async function refreshSnapshotList() {
        const summary = elements.snapshotSummary;
        const list = elements.snapshotList;
        if (!list) return;
        list.replaceChildren();
        if (summary) summary.textContent = 'Loading…';
        let snaps = [];
        try {
            snaps = await listSettingsSnapshots();
        } catch {
            if (summary) summary.textContent = 'Unavailable.';
            return;
        }
        if (summary) summary.textContent = snaps.length + ' ' + pluralize(snaps.length, 'snapshot');
        if (snaps.length === 0) {
            const empty = document.createElement('li');
            empty.style.cssText = 'justify-content: center; color: var(--text-2, #a8b0bc);';
            empty.textContent = 'No snapshots yet. The next destructive op (import / reset / restore) creates one automatically.';
            list.appendChild(empty);
            return;
        }
        // Show newest first.
        for (const s of [...snaps].reverse()) {
            const li = document.createElement('li');
            const meta = document.createElement('span');
            meta.className = 'snapshot-meta';
            const ts = document.createElement('strong');
            ts.textContent = formatTimestamp(s.at);
            const reason = document.createElement('span');
            reason.className = 'snapshot-reason';
            reason.textContent = ' — ' + (s.reason || 'manual');
            meta.append(ts, reason);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = 'Restore';
            btn.addEventListener('click', async () => {
                const previous = btn.textContent;
                btn.disabled = true;
                btn.textContent = 'Restoring…';
                const r = await restoreSettingsSnapshot(s.at);
                btn.disabled = false;
                btn.textContent = previous;
                if (r?.ok) {
                    showStatus('Snapshot from ' + formatTimestamp(s.at) + ' restored. Reload Rumble tabs to apply.', 'success');
                    await renderStorageInfo();
                    await refreshSettingsState({ resetDraft: true });
                    if (state.modalOpen) renderSettingsWorkspace();
                    // Refresh in case the restore created a pre-restore snapshot.
                    await refreshSnapshotList();
                } else {
                    showStatus(r?.partial
                        ? 'Restore could not fully recover the saved state. Reload RumbleX and use the newest snapshot.'
                        : 'Restore failed: ' + (r?.error || r?.reason || 'unknown') + '.', 'error');
                }
            });
            li.append(meta, btn);
            list.appendChild(li);
        }
    }

    async function takeSnapshotNow() {
        const r = await createSettingsSnapshot('manual-options-page');
        if (r?.ok) {
            showStatus('Snapshot taken (' + r.count + ' total).', 'success');
            await refreshSnapshotList();
        } else if (r?.reason === 'disabled') {
            showStatus('Backup history is disabled in settings (backupHistory key).', 'error');
        } else {
            showStatus('Snapshot failed: ' + (r?.reason || 'unknown') + '.', 'error');
        }
    }

    async function refreshPrivacyReport() {
        const pre = elements.privacyReportPre;
        const summary = elements.privacySummary;
        if (!pre) return;
        pre.textContent = '';
        if (summary) summary.textContent = 'Loading…';
        const resp = await sendToContent('getPrivacyReport');
        if (!resp || !resp.ok) {
            if (summary) {
                if (resp?.reason === 'no-rumble-tab') summary.textContent = 'Open a Rumble tab to load the report.';
                // A disabled report is a deliberate choice, not a failure.
                else if (resp?.reason === 'disabled') summary.textContent = 'Privacy Report is turned off. Enable it in Settings to load the report.';
                else summary.textContent = 'Unavailable.';
            }
            return;
        }
        const report = resp.report || {};
        pre.textContent = JSON.stringify(report, null, 2);
        if (summary) {
            const shield = report.requestShield?.active
                ? report.requestShield.enforcement
                : report.requestShield?.assurance || 'unknown';
            const selectors = report.selectorHealth?.status || 'unknown';
            summary.textContent = `Shield: ${shield} · Selectors: ${selectors} · ${report.telemetry || 'telemetry unknown'}`;
        }
    }

    function downloadJsonBlob(filename, data) {
        try {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            // A download event can fire before Chromium has finished reading
            // the Blob. Keep the URL alive through slow disks and busy profiles.
            setTimeout(() => URL.revokeObjectURL(url), 60_000);
        } catch (e) {
            showStatus('Export failed: ' + String(e?.message || e), 'error');
        }
    }

    async function exportPrivacyReport() {
        const resp = await sendToContent('getPrivacyReport');
        if (!resp?.ok) { showStatus('Privacy report unavailable.', 'error'); return; }
        const ts = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
        downloadJsonBlob('rumblex-privacy-report-' + ts + '.json', resp.report || {});
        showStatus('Privacy report exported.', 'success');
    }

    async function exportSelectorTelemetry() {
        const resp = await sendToContent('getSelectorTelemetry');
        if (!resp?.ok) { showStatus('Telemetry unavailable. Enable debugSelectorTelemetry in settings first.', 'error'); return; }
        const events = Array.isArray(resp.events)
            ? RXSettingsSchema.sanitizeDiagnosticValue(resp.events)
            : [];
        if (events.length === 0) {
            showStatus('Telemetry buffer is empty — turn on debugSelectorTelemetry and trigger a few features first.', 'info');
            return;
        }
        const ts = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
        downloadJsonBlob('rumblex-selector-telemetry-' + ts + '.json', events);
        showStatus('Telemetry exported (' + events.length + ' events).', 'success');
    }

    // v3.20.0 — Per-feature error log export.
    async function exportErrorLog() {
        const resp = await sendToContent('getErrorLog');
        if (!resp?.ok) { showStatus('Error log unavailable. Open a rumble.com tab so the content script can respond.', 'error'); return; }
        const entries = Array.isArray(resp.entries)
            ? RXSettingsSchema.sanitizeDiagnosticValue(resp.entries)
            : [];
        if (entries.length === 0) {
            showStatus('Error log is empty — no feature failures have been recorded on this page.', 'info');
            return;
        }
        const ts = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
        downloadJsonBlob('rumblex-error-log-' + ts + '.json', entries);
        showStatus('Error log exported (' + entries.length + ' entr' + (entries.length === 1 ? 'y' : 'ies') + ').', 'success');
    }

    async function exportPerfReport() {
        const resp = await sendToContent('getPerfReport');
        if (!resp?.ok) {
            showStatus(resp?.reason === 'disabled'
                ? 'Turn on Frame Budget Report first, then use a rumble.com tab for a while.'
                : 'Frame budget report unavailable. Open a rumble.com tab so the content script can respond.', 'error');
            return;
        }
        // Sanitized one entry at a time. The shared sanitizer caps every array
        // at 30 items, which kept the 30 oldest of up to 100 slow scans and
        // dropped the newest, the ones someone exporting is looking for.
        const raw = resp.report && typeof resp.report === 'object' ? resp.report : {};
        const report = {
            budgetMs: Number(raw.budgetMs) || 16,
            modules: (Array.isArray(raw.modules) ? raw.modules : [])
                .map((row) => RXSettingsSchema.sanitizeDiagnosticValue(row)),
            slow: (Array.isArray(raw.slow) ? raw.slow : []).slice(-100)
                .map((entry) => RXSettingsSchema.sanitizeDiagnosticValue(entry)),
        };
        const slow = report.slow.length;
        const ts = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
        downloadJsonBlob('rumblex-frame-budget-' + ts + '.json', report);
        showStatus('Frame budget report exported (' + slow + ' scan' + (slow === 1 ? '' : 's') + ' over ' + report.budgetMs + ' ms).', 'success');
    }

    async function clearErrorLog() {
        const resp = await sendToContent('clearErrorLog');
        if (resp?.ok) showStatus('Error log cleared.', 'success');
        else showStatus('Could not clear error log — open a rumble.com tab so the content script can respond.', 'error');
    }

    async function getDownloadDiagnosticsBundle() {
        const response = await chrome.runtime.sendMessage({ action: 'getDownloadDiagnostics' });
        if (!response?.ok || !response.bundle) {
            throw new Error(response?.reason || 'Download diagnostics unavailable');
        }
        return RXSettingsSchema.sanitizeDiagnosticValue(response.bundle);
    }

    async function copyTextToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {}
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.setAttribute('aria-hidden', 'true');
        textarea.style.position = 'fixed';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        try {
            return document.execCommand('copy');
        } finally {
            textarea.remove();
        }
    }

    async function copyDownloadDiagnostics() {
        try {
            const bundle = await getDownloadDiagnosticsBundle();
            if (!bundle.count) {
                showStatus(i18n('downloadDiagnosticsEmpty', 'Download diagnostics are empty. A sanitized entry is captured automatically after a failed download or clip export.'), 'info');
                return;
            }
            const copied = await copyTextToClipboard(JSON.stringify(bundle, null, 2));
            if (!copied) throw new Error('Clipboard write failed');
            showStatus(i18n('downloadDiagnosticsCopied', 'Sanitized diagnostics copied.'), 'success');
        } catch (error) {
            showStatus(i18n('copyDownloadDiagnosticsFailed', 'Could not copy download diagnostics:') + ' ' + String(error?.message || error), 'error');
        }
    }

    async function exportDownloadDiagnostics() {
        try {
            const bundle = await getDownloadDiagnosticsBundle();
            if (!bundle.count) {
                showStatus(i18n('downloadDiagnosticsEmpty', 'Download diagnostics are empty. A sanitized entry is captured automatically after a failed download or clip export.'), 'info');
                return;
            }
            const timestamp = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
            downloadJsonBlob('rumblex-download-diagnostics-' + timestamp + '.json', bundle);
            showStatus(i18n('downloadDiagnosticsExported', 'Sanitized diagnostics exported.'), 'success');
        } catch (error) {
            showStatus(i18n('exportDownloadDiagnosticsFailed', 'Could not export download diagnostics:') + ' ' + String(error?.message || error), 'error');
        }
    }

    async function clearDownloadDiagnostics() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'clearDownloadDiagnostics' });
            if (!response?.ok) throw new Error(response?.reason || 'clear failed');
            showStatus(i18n('downloadDiagnosticsCleared', 'Download diagnostics cleared.'), 'success');
        } catch (error) {
            showStatus(i18n('clearDownloadDiagnosticsFailed', 'Could not clear download diagnostics:') + ' ' + String(error?.message || error), 'error');
        }
    }

    // v3.9.0 — Channel Notifier helpers.
    async function refreshNotifierList() {
        const list = elements.notifierList;
        const summary = elements.notifierSummary;
        if (!list) return;
        list.replaceChildren();
        try {
            const data = await chrome.storage.local.get(STORAGE_KEY);
            const settings = data[STORAGE_KEY] || {};
            const channels = Array.isArray(settings.watchedChannels) ? settings.watchedChannels : [];
            const enabled = settings.channelNotifierEnabled === true;
            if (summary) {
                summary.textContent = channels.length + ' channel' + (channels.length === 1 ? '' : 's')
                    + ' · ' + (enabled ? 'enabled' : 'disabled (channelNotifierEnabled = off)');
            }
            if (channels.length === 0) {
                const empty = document.createElement('li');
                empty.style.cssText = 'justify-content: center; color: var(--text-2, #a8b0bc);';
                empty.textContent = 'No watched channels yet. Paste a rumble.com channel URL above and click "Add channel".';
                list.appendChild(empty);
                return;
            }
            for (const ch of channels) {
                const li = document.createElement('li');
                const meta = document.createElement('span');
                meta.className = 'snapshot-meta';
                const nm = document.createElement('strong');
                nm.textContent = ch.name || ch.url;
                const sub = document.createElement('span');
                sub.className = 'snapshot-reason';
                const checkedAt = ch.lastChecked ? formatTimestamp(ch.lastChecked) : 'never';
                const liveTag = ch.isLive ? ' · LIVE' : '';
                const errTag = ch.lastError ? ' · err: ' + ch.lastError : '';
                sub.textContent = ' — last checked ' + checkedAt + liveTag + errTag;
                meta.append(nm, sub);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.textContent = 'Remove';
                btn.addEventListener('click', async () => {
                    btn.disabled = true;
                    try {
                        const resp = await chrome.runtime.sendMessage({ action: 'removeWatchedChannel', url: ch.url });
                        if (resp?.ok) {
                            showStatus('Removed. ' + resp.count + ' channel' + (resp.count === 1 ? '' : 's') + ' remain.', 'success');
                            await refreshNotifierList();
                        } else {
                            showStatus('Remove failed.', 'error');
                            btn.disabled = false;
                        }
                    } catch (e) {
                        showStatus('Remove failed: ' + String(e?.message || e), 'error');
                        btn.disabled = false;
                    }
                });
                li.append(meta, btn);
                list.appendChild(li);
            }
        } catch (e) {
            if (summary) summary.textContent = 'Failed to load: ' + String(e?.message || e);
        }
    }

    async function addWatchedChannel() {
        const url = (elements.notifierUrlInput?.value || '').trim();
        const name = (elements.notifierNameInput?.value || '').trim();
        if (!url) { showStatus('Channel URL required.', 'error'); return; }
        try {
            const resp = await chrome.runtime.sendMessage({ action: 'addWatchedChannel', url, name });
            if (resp?.ok) {
                showStatus('Added (' + resp.count + ' total). The notifier polls every ' + ((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY]?.channelNotifierIntervalMin || 30) + ' min once enabled.', 'success');
                if (elements.notifierUrlInput) elements.notifierUrlInput.value = '';
                if (elements.notifierNameInput) elements.notifierNameInput.value = '';
                await refreshNotifierList();
            } else if (resp?.reason === 'duplicate') {
                showStatus('That channel is already in the list.', 'info');
            } else if (resp?.reason === 'not-rumble') {
                showStatus('URL must be on rumble.com.', 'error');
            } else if (resp?.reason === 'bad-url') {
                showStatus('Invalid URL.', 'error');
            } else {
                showStatus('Add failed: ' + (resp?.reason || 'unknown'), 'error');
            }
        } catch (e) {
            showStatus('Add failed: ' + String(e?.message || e), 'error');
        }
    }

    async function runNotifierNow() {
        const resp = await chrome.runtime.sendMessage({ action: 'runNotifierNow' });
        if (resp?.ok) {
            showStatus('Notifier pass complete.', 'success');
            await refreshNotifierList();
        } else {
            showStatus('Notifier pass failed: ' + (resp?.reason || 'unknown'), 'error');
        }
    }

    // v3.13.0 — Import every channel from /account/following into the
    // watchedChannels list. One-click bulk-add. Handled by the SW which
    // fetches /account/following with session cookies and parses each
    // <li class="followed-channel">.
    async function importFollowedChannels() {
        const btn = elements.notifierImportFollowedBtn;
        if (btn) { btn.disabled = true; btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent; btn.textContent = 'Importing…'; }
        try {
            const resp = await chrome.runtime.sendMessage({ action: 'importFollowedChannels' });
            if (!resp?.ok) {
                if (resp?.reason === 'not-logged-in') {
                    showStatus('Not logged in to Rumble — sign in on rumble.com first, then retry.', 'error');
                } else {
                    showStatus('Import failed: ' + (resp?.reason || 'unknown'), 'error');
                }
                return;
            }
            const parts = [];
            parts.push('Scanned ' + resp.scanned);
            if (resp.added) parts.push('added ' + resp.added);
            if (resp.duplicates) parts.push('skipped ' + resp.duplicates + ' duplicate' + (resp.duplicates === 1 ? '' : 's'));
            parts.push('total now ' + (resp.total ?? '—'));
            showStatus(parts.join(' · ') + '.', resp.added ? 'success' : 'info');
            await refreshNotifierList();
        } catch (e) {
            showStatus('Import failed: ' + String(e?.message || e), 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                if (btn.dataset.idleLabel) btn.textContent = btn.dataset.idleLabel;
            }
        }
    }

    async function sendTestNotification() {
        const resp = await chrome.runtime.sendMessage({ action: 'testNotification' });
        if (resp?.ok) {
            showStatus('Test notification fired. If you didn\'t see it, check your OS notification permissions for Chrome.', 'success');
        } else {
            showStatus('Test notification failed. Browser may be blocking notifications.', 'error');
        }
    }

    // v3.10.0 — OPML export of watched channels.
    async function exportWatchedChannelsOpml() {
        const resp = await chrome.runtime.sendMessage({ action: 'exportWatchedChannelsOpml' });
        if (!resp?.ok) { showStatus('OPML export failed.', 'error'); return; }
        if (resp.count === 0) { showStatus('No watched channels to export.', 'info'); return; }
        try {
            const blob = new Blob([resp.opml], { type: 'text/x-opml' });
            const ts = new Date().toISOString().slice(0, 10);
            const a = Object.assign(document.createElement('a'), {
                href: URL.createObjectURL(blob),
                download: 'rumblex-watched-channels-' + ts + '.opml',
            });
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
            showStatus('OPML exported with ' + resp.count + ' channel' + (resp.count === 1 ? '' : 's') + '.', 'success');
        } catch (e) {
            showStatus('OPML export failed: ' + String(e?.message || e), 'error');
        }
    }

    // v3.10.0 — Multi-profile settings helpers.
    async function refreshProfileList() {
        const list = elements.profileList;
        const summary = elements.profileSummary;
        if (!list) return;
        list.replaceChildren();
        const resp = await chrome.runtime.sendMessage({ action: 'listProfiles' });
        if (!resp?.ok) {
            if (summary) summary.textContent = 'Failed to load profiles.';
            return;
        }
        const profiles = Array.isArray(resp.profiles) ? resp.profiles : [];
        const activeId = resp.activeId || 'default';
        if (summary) {
            summary.textContent = profiles.length + ' profile' + (profiles.length === 1 ? '' : 's')
                + ' · active: ' + activeId;
        }
        if (profiles.length === 0) {
            const empty = document.createElement('li');
            empty.style.cssText = 'justify-content: center; color: var(--text-2, #a8b0bc);';
            empty.textContent = 'No saved profiles yet. Name one above to capture current settings.';
            list.appendChild(empty);
            return;
        }
        for (const p of profiles) {
            const li = document.createElement('li');
            const meta = document.createElement('span');
            meta.className = 'snapshot-meta';
            const nm = document.createElement('strong');
            nm.textContent = p.name;
            const sub = document.createElement('span');
            sub.className = 'snapshot-reason';
            sub.textContent = ' — saved ' + formatTimestamp(p.createdAt) + (p.id === activeId ? ' · ACTIVE' : '');
            meta.append(nm, sub);
            const row = document.createElement('div');
            row.style.cssText = 'display:flex; gap:6px;';
            const sw = document.createElement('button');
            sw.type = 'button';
            sw.textContent = 'Switch';
            sw.disabled = p.id === activeId;
            sw.addEventListener('click', async () => {
                sw.disabled = true;
                sw.textContent = 'Switching…';
                const r = await chrome.runtime.sendMessage({ action: 'switchProfile', id: p.id });
                if (r?.ok) {
                    showStatus('Switched to "' + r.name + '". Reload Rumble tabs to apply.', 'success');
                    await refreshProfileList();
                    // Re-render the snapshot list too — switching just created a pre-switch snapshot.
                    await refreshSnapshotList();
                } else {
                    showStatus('Switch failed: ' + (r?.reason || 'unknown'), 'error');
                    sw.disabled = false;
                    sw.textContent = 'Switch';
                }
            });
            const del = document.createElement('button');
            del.type = 'button';
            del.textContent = 'Delete';
            del.addEventListener('click', async () => {
                del.disabled = true;
                const r = await chrome.runtime.sendMessage({ action: 'deleteProfile', id: p.id });
                if (r?.ok) {
                    const label = r.name ? '"' + r.name + '"' : 'Profile';
                    showStatusWithAction(
                        label + ' deleted (' + r.count + ' remaining).',
                        'success',
                        'Undo',
                        async () => {
                            const undone = await chrome.runtime.sendMessage({
                                action: 'restoreProfile',
                                profile: r.undo,
                            });
                            if (undone?.ok) {
                                showStatus(label + ' restored.', 'success');
                                await refreshProfileList();
                            } else {
                                showStatus('Restore failed: ' + (undone?.reason || 'unknown') + '.', 'error');
                            }
                        },
                    );
                    await refreshProfileList();
                    // The pre-delete snapshot is a second recovery route.
                    await refreshSnapshotList();
                } else {
                    showStatus('Delete failed.', 'error');
                    del.disabled = false;
                }
            });
            row.append(sw, del);
            li.append(meta, row);
            list.appendChild(li);
        }
    }

    // v3.15.0 — Watch History export. Pulls the account-only data via the
    // SW (which carries session cookies via credentials: include).
    async function exportWatchHistoryAction() {
        const btn = elements.exportWatchHistoryBtn;
        if (btn) { btn.disabled = true; btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent; btn.textContent = 'Exporting…'; }
        try {
            const resp = await chrome.runtime.sendMessage({ action: 'exportWatchHistory' });
            if (!resp?.ok) {
                if (resp?.reason === 'not-logged-in') {
                    showStatus('Not logged in to Rumble — sign in first, then retry.', 'error');
                } else {
                    showStatus('Watch History export failed: ' + (resp?.reason || 'unknown'), 'error');
                }
                return;
            }
            if (resp.count === 0) {
                showStatus('Watch history is empty.', 'info');
                return;
            }
            const ts = new Date().toISOString().slice(0, 10);
            const filename = 'rumblex-watch-history-' + ts + '.json';
            downloadJsonBlob(filename, {
                exportedAt: resp.exportedAt,
                count: resp.count,
                items: resp.items,
            });
            showStatus('Exported ' + resp.count + ' watch-history item' + (resp.count === 1 ? '' : 's') + ' to ' + filename + '.', 'success');
        } catch (e) {
            showStatus('Watch History export failed: ' + String(e?.message || e), 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                if (btn.dataset.idleLabel) btn.textContent = btn.dataset.idleLabel;
            }
        }
    }

    // v3.18.0 — Channel Archive Queue UI. Talks to the background drain via
    // the archive* message API; live-refreshes via storage.onChanged.
    async function refreshArchiveFolderState(backgroundState = null) {
        const helper = globalThis.RxArchiveFsAccess;
        let state = backgroundState || { selected: false, permission: 'missing', pickerSupported: false };
        if (helper) {
            try { state = { ...state, ...(await helper.getState()) }; } catch {}
        }
        const subfolder = (elements.archiveSubfolderInput?.value || 'RumbleX').trim() || 'RumbleX';
        if (elements.archiveFolderStatus) {
            if (state.selected) {
                const permissionLabel = state.permission === 'granted'
                    ? 'write access granted'
                    : state.permission === 'prompt' ? 'access needs approval' : 'write access unavailable';
                elements.archiveFolderStatus.textContent = `${state.name || 'Selected folder'} · ${permissionLabel}. Browser Downloads remains the fallback.`;
            } else {
                const customNote = state.pickerSupported
                    ? 'Choose a folder for direct streamed writes.'
                    : 'Custom folder selection is unavailable in this browser.';
                elements.archiveFolderStatus.textContent = `Browser Downloads/${subfolder} · ready. ${customNote}`;
            }
        }
        if (elements.archiveFolderPickBtn) {
            elements.archiveFolderPickBtn.hidden = !state.pickerSupported;
            elements.archiveFolderPickBtn.textContent = state.selected ? 'Change folder' : 'Choose folder';
        }
        if (elements.archiveFolderGrantBtn) {
            elements.archiveFolderGrantBtn.hidden = !state.selected || state.permission === 'granted';
        }
        if (elements.archiveFolderClearBtn) elements.archiveFolderClearBtn.hidden = !state.selected;
        return state;
    }

    async function refreshArchiveQueue() {
        // Sync the dropdown + subfolder input to the current saved values.
        if (elements.archiveMaxHeightInput || elements.archiveSubfolderInput) {
            try {
                const got = await new Promise((resolve) => chrome.storage.local.get(['rx_settings'], resolve));
                const s = (got && got.rx_settings) ? got.rx_settings : {};
                if (elements.archiveMaxHeightInput) {
                    elements.archiveMaxHeightInput.value = String(s.channelArchiveMaxHeight || 'best');
                }
                if (elements.archiveSubfolderInput) {
                    elements.archiveSubfolderInput.value = String(s.channelArchiveSubfolder || 'RumbleX');
                }
            } catch {}
        }
        const resp = await chrome.runtime.sendMessage({ action: 'archiveGetQueue' });
        const queue = (resp && resp.ok && resp.queue) ? resp.queue : { jobs: [], paused: false };
        const recovery = (resp && resp.ok && resp.recovery) ? resp.recovery : {
            enabled: true,
            networkStatus: navigator.onLine === false ? 'offline' : 'online',
            resumePending: 0,
        };
        const jobs = queue.jobs || [];
        const counts = { pending: 0, discovering: 0, downloading: 0, completed: 0, failed: 0 };
        for (const j of jobs) counts[j.status] = (counts[j.status] || 0) + 1;
        await refreshArchiveFolderState(resp?.folder);
        const knownSizeJobs = jobs.filter((job) => Number.isFinite(job.estimatedBytes) && job.estimatedBytes > 0);
        const estimatedBytes = knownSizeJobs.reduce((sum, job) => sum + job.estimatedBytes, 0);
        const preflightFailures = jobs.filter((job) => job.preflightError).length;
        if (elements.archiveEstimateStatus) {
            if (jobs.length === 0) {
                elements.archiveEstimateStatus.textContent = 'Queue empty. Enqueue a channel before running preflight.';
            } else if (knownSizeJobs.length === 0) {
                elements.archiveEstimateStatus.textContent = `Size unknown for ${jobs.length} job${jobs.length === 1 ? '' : 's'}. Preflight pauses the queue and probes available direct files.`;
            } else {
                const unknown = jobs.length - knownSizeJobs.length;
                elements.archiveEstimateStatus.textContent = `About ${formatBytes(estimatedBytes)} across ${knownSizeJobs.length}/${jobs.length} known job${jobs.length === 1 ? '' : 's'}`
                    + (unknown ? ` · ${unknown} unknown` : '')
                    + (preflightFailures ? ` · ${preflightFailures} probe failure${preflightFailures === 1 ? '' : 's'}` : '') + '.';
            }
        }
        if (elements.archivePreflightBtn) elements.archivePreflightBtn.disabled = !jobs.some((job) => job.status === 'pending' || job.status === 'failed');
        if (elements.archiveRetryFailedBtn) elements.archiveRetryFailedBtn.disabled = counts.failed === 0;
        if (elements.archiveExportBtn) elements.archiveExportBtn.disabled = jobs.length === 0;
        if (elements.archiveQueueSummary) {
            const recoveryNote = !recovery.enabled
                ? 'Network recovery off. '
                : recovery.networkStatus === 'offline'
                    ? `Offline · ${recovery.resumePending || 0} browser download${recovery.resumePending === 1 ? '' : 's'} queued to resume. `
                    : recovery.resumePending
                        ? `${recovery.resumePending} browser download${recovery.resumePending === 1 ? '' : 's'} waiting to resume. `
                        : '';
            elements.archiveQueueSummary.textContent = recoveryNote + (jobs.length === 0
                ? 'Queue empty.'
                : (queue.paused ? 'Paused. ' : '') + jobs.length + ' job' + (jobs.length === 1 ? '' : 's') + ' · ' + counts.pending + ' pending, ' + counts.downloading + ' downloading, ' + counts.completed + ' done, ' + counts.failed + ' failed');
        }
        if (elements.archiveTotals) {
            if (jobs.length === 0) elements.archiveTotals.textContent = '';
            else elements.archiveTotals.textContent = 'Pending ' + counts.pending + ' · Discovering ' + counts.discovering + ' · Downloading ' + counts.downloading + ' · Completed ' + counts.completed + ' · Failed ' + counts.failed;
        }
        if (elements.archivePauseBtn) {
            elements.archivePauseBtn.textContent = queue.paused ? 'Resume queue' : 'Pause queue';
        }
        if (!elements.archiveList) return;
        elements.archiveList.textContent = '';
        // v3.25.0 — Status filter dropdown. UI-only state, no persistence.
        const filterValue = elements.archiveStatusFilter?.value || 'all';
        const matchesFilter = (j) => {
            if (filterValue === 'all') return true;
            if (filterValue === 'downloading') return j.status === 'downloading' || j.status === 'discovering';
            return j.status === filterValue;
        };
        const filtered = jobs.filter(matchesFilter);
        // Show newest first.
        const sorted = filtered.slice().sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
        if (filterValue !== 'all' && sorted.length === 0 && jobs.length > 0) {
            const empty = document.createElement('li');
            empty.style.cssText = 'justify-content: center; color: var(--text-2, #a8b0bc); font-style: italic;';
            empty.textContent = 'No jobs match the current filter.';
            elements.archiveList.appendChild(empty);
            return;
        }
        for (const j of sorted) {
            const li = document.createElement('li');
            li.className = 'snapshot-item';
            const meta = document.createElement('div');
            meta.className = 'snapshot-meta';
            const title = document.createElement('div');
            title.className = 'snapshot-reason';
            title.textContent = j.videoTitle || j.videoId;
            const sub = document.createElement('div');
            sub.className = 'snapshot-time';
            const statusBits = [j.status];
            if (j.qualityFound) statusBits.push(j.qualityFound);
            if (Number.isFinite(j.estimatedBytes) && j.estimatedBytes > 0) statusBits.push('~' + formatBytes(j.estimatedBytes));
            if (j.channelName) statusBits.push(j.channelName);
            if (j.retryCount) statusBits.push('retry ' + j.retryCount);
            if (j.networkResumePending) statusBits.push('waiting for connection');
            if (j.error) statusBits.push('err: ' + j.error);
            else if (j.preflightError) statusBits.push('probe: ' + j.preflightError);
            sub.textContent = statusBits.join(' · ');
            meta.append(title, sub);
            const row = document.createElement('div');
            row.className = 'snapshot-actions';
            const openLink = document.createElement('a');
            openLink.textContent = 'Open';
            openLink.href = j.videoUrl;
            openLink.target = '_blank';
            openLink.rel = 'noopener noreferrer';
            openLink.className = 'snapshot-link';
            row.appendChild(openLink);
            if (j.status === 'failed') {
                const retryBtn = document.createElement('button');
                retryBtn.type = 'button';
                retryBtn.textContent = 'Retry';
                retryBtn.addEventListener('click', async () => {
                    retryBtn.disabled = true;
                    await chrome.runtime.sendMessage({ action: 'archiveRetryJob', id: j.id });
                    await refreshArchiveQueue();
                });
                row.appendChild(retryBtn);
            }
            const rmBtn = document.createElement('button');
            rmBtn.type = 'button';
            rmBtn.className = 'danger';
            rmBtn.textContent = 'Remove';
            rmBtn.addEventListener('click', async () => {
                rmBtn.disabled = true;
                await chrome.runtime.sendMessage({ action: 'archiveRemoveJob', id: j.id });
                await refreshArchiveQueue();
            });
            row.appendChild(rmBtn);
            li.append(meta, row);
            elements.archiveList.appendChild(li);
        }
    }

    async function enqueueArchiveChannel() {
        const channelUrl = (elements.archiveChannelInput?.value || '').trim();
        if (!channelUrl) { showStatus('Channel URL required.', 'error'); return; }
        const maxItems = Math.max(1, Math.min(500, parseInt(elements.archiveMaxInput?.value, 10) || 50));
        const filterClips = !!(elements.archiveFilterClipsInput?.checked);
        const btn = elements.archiveEnqueueBtn;
        if (btn) { btn.disabled = true; btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent; btn.textContent = 'Fetching…'; }
        try {
            const resp = await chrome.runtime.sendMessage({ action: 'archiveEnqueueChannel', channelUrl, maxItems, filterClips });
            if (!resp?.ok) {
                const reasonMap = {
                    'bad-channel-url': 'Channel URL must be a https://rumble.com/c/... or /user/... link.',
                    'no-videos-found': 'No videos found on that channel page. Sign in to rumble.com first, or check the URL.',
                };
                showStatus('Enqueue failed: ' + (reasonMap[resp?.reason] || resp?.reason || 'unknown'), 'error');
                return;
            }
            const skippedNote = resp.skipped ? (' (' + resp.skipped + ' already queued)') : '';
            showStatus('Queued ' + resp.enqueued + ' video' + (resp.enqueued === 1 ? '' : 's') + (resp.channelName ? ' from ' + resp.channelName : '') + skippedNote + '.', 'success');
            if (elements.archiveChannelInput) elements.archiveChannelInput.value = '';
            await refreshArchiveQueue();
        } catch (e) {
            showStatus('Enqueue failed: ' + String(e?.message || e), 'error');
        } finally {
            if (btn) { btn.disabled = false; if (btn.dataset.idleLabel) btn.textContent = btn.dataset.idleLabel; }
        }
    }

    async function chooseArchiveFolder() {
        const helper = globalThis.RxArchiveFsAccess;
        if (!helper) { showStatus('Custom archive folders are unavailable in this browser.', 'info'); return; }
        const button = elements.archiveFolderPickBtn;
        if (button) button.disabled = true;
        try {
            const handle = await helper.pickFolder();
            await refreshArchiveFolderState();
            showStatus(`Archive destination set to "${handle.name || 'selected folder'}".`, 'success');
        } catch (error) {
            if (error?.name !== 'AbortError') showStatus('Could not select archive folder: ' + String(error?.message || error), 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function grantArchiveFolderAccess() {
        const helper = globalThis.RxArchiveFsAccess;
        if (!helper) return;
        const button = elements.archiveFolderGrantBtn;
        if (button) button.disabled = true;
        try {
            const handle = await helper.getHandle();
            const permission = await helper.requestPermission(handle);
            await refreshArchiveFolderState();
            showStatus(permission === 'granted' ? 'Archive folder access granted.' : 'Archive folder access was not granted; browser Downloads remains the fallback.', permission === 'granted' ? 'success' : 'info');
        } catch (error) {
            showStatus('Could not request archive folder access: ' + String(error?.message || error), 'error');
        } finally {
            if (button) button.disabled = false;
        }
    }

    async function clearArchiveFolder() {
        const helper = globalThis.RxArchiveFsAccess;
        if (!helper) return;
        try {
            await helper.deleteHandle();
            await refreshArchiveFolderState();
            showStatus('Archive destination reset to browser Downloads.', 'success');
        } catch (error) {
            showStatus('Could not clear archive folder: ' + String(error?.message || error), 'error');
        }
    }

    async function preflightArchiveQueue() {
        const button = elements.archivePreflightBtn;
        if (button) { button.disabled = true; button.dataset.idleLabel = button.dataset.idleLabel || button.textContent; button.textContent = 'Scanning…'; }
        try {
            const response = await chrome.runtime.sendMessage({ action: 'archivePreflightQueue' });
            if (!response?.ok) throw new Error(response?.reason || 'preflight failed');
            const sizeNote = response.knownSize ? ` About ${formatBytes(response.estimatedBytes)} is known across ${response.knownSize} job${response.knownSize === 1 ? '' : 's'}.` : ' File sizes remain unknown.';
            showStatus(`Preflight checked ${response.checked} job${response.checked === 1 ? '' : 's'} with ${response.failed} probe failure${response.failed === 1 ? '' : 's'}. Queue paused for review.${sizeNote}`, response.failed ? 'info' : 'success');
            await refreshArchiveQueue();
        } catch (error) {
            showStatus('Archive preflight failed: ' + String(error?.message || error), 'error');
        } finally {
            if (button) { button.disabled = false; if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel; }
        }
    }

    async function retryFailedArchiveJobs() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'archiveRetryFailed' });
            if (!response?.ok) throw new Error(response?.reason || 'retry failed');
            showStatus(`Queued ${response.retried} failed job${response.retried === 1 ? '' : 's'} for retry.`, 'success');
            await refreshArchiveQueue();
        } catch (error) {
            showStatus('Could not retry archive jobs: ' + String(error?.message || error), 'error');
        }
    }

    async function exportArchiveQueue() {
        try {
            const response = await chrome.runtime.sendMessage({ action: 'archiveExportQueue' });
            if (!response?.ok || !response.payload) throw new Error(response?.reason || 'export failed');
            if (!response.payload.jobs.length) { showStatus('Archive queue is empty.', 'info'); return; }
            const timestamp = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+$/, '');
            downloadJsonBlob('rumblex-archive-queue-' + timestamp + '.json', response.payload);
            showStatus(`Exported ${response.payload.jobs.length} archive job${response.payload.jobs.length === 1 ? '' : 's'}.`, 'success');
        } catch (error) {
            showStatus('Could not export archive queue: ' + String(error?.message || error), 'error');
        }
    }

    async function importArchiveQueueFile(file) {
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) { showStatus('Archive queue import must be 5 MB or smaller.', 'error'); return; }
        try {
            const payload = JSON.parse(await file.text());
            const response = await chrome.runtime.sendMessage({ action: 'archiveImportQueue', payload });
            if (!response?.ok) throw new Error(response?.reason || 'import failed');
            showStatus(`Imported ${response.imported} archive job${response.imported === 1 ? '' : 's'}${response.skipped ? `; skipped ${response.skipped} invalid or duplicate` : ''}. Queue paused for review.`, 'success');
            await refreshArchiveQueue();
        } catch (error) {
            showStatus('Could not import archive queue: ' + String(error?.message || error), 'error');
        }
    }

    async function toggleArchivePause() {
        const cur = await chrome.runtime.sendMessage({ action: 'archiveGetQueue' });
        const paused = !!(cur?.queue?.paused);
        const action = paused ? 'archiveResumeQueue' : 'archivePauseQueue';
        await chrome.runtime.sendMessage({ action });
        showStatus(paused ? 'Queue resumed.' : 'Queue paused.', 'success');
        await refreshArchiveQueue();
    }

    async function runArchiveNow() {
        const current = await chrome.runtime.sendMessage({ action: 'archiveGetQueue' });
        if (current?.queue?.paused) await chrome.runtime.sendMessage({ action: 'archiveResumeQueue' });
        await chrome.runtime.sendMessage({ action: 'archiveRunNow' });
        showStatus(current?.queue?.paused ? 'Queue resumed and tick scheduled.' : 'Tick scheduled.', 'success');
        setTimeout(refreshArchiveQueue, 600);
    }

    async function clearArchiveCompleted() {
        const resp = await chrome.runtime.sendMessage({ action: 'archiveClearCompleted' });
        showStatus('Removed ' + (resp?.removed || 0) + ' completed job' + ((resp?.removed === 1) ? '' : 's') + '.', 'success');
        await refreshArchiveQueue();
    }

    async function clearArchiveAll() {
        const resp = await chrome.runtime.sendMessage({ action: 'archiveClearQueue' });
        showStatus('Cleared ' + (resp?.removed || 0) + ' job' + ((resp?.removed === 1) ? '' : 's') + ' from the queue.', 'success');
        await refreshArchiveQueue();
    }

    // v3.17.0 — Encrypted Gist Sync UI. Reads/writes the two persistent
    // settings keys (token, gist id) directly via chrome.storage.local so
    // the inputs stay populated across reloads. Passphrase is NEVER stored.
    let gistSyncEnabled = false;

    async function refreshGistSyncInputs() {
        const got = await new Promise((resolve) => chrome.storage.local.get(['rx_settings'], resolve));
        const settings = (got && got.rx_settings && typeof got.rx_settings === 'object') ? got.rx_settings : {};
        gistSyncEnabled = settings.encryptedGistSync === true;
        if (elements.gistSyncTokenInput) elements.gistSyncTokenInput.value = settings.encryptedGistSyncToken || '';
        if (elements.gistSyncIdInput) elements.gistSyncIdInput.value = settings.encryptedGistSyncId || '';
        if (elements.gistSyncSummary) {
            const hasToken = !!(settings.encryptedGistSyncToken || '').trim();
            const hasId = !!(settings.encryptedGistSyncId || '').trim();
            elements.gistSyncSummary.textContent = hasToken
                ? (hasId ? 'Configured. Push or pull anytime.' : 'Token set. First push will create the gist.')
                : 'Not configured.';
        }
    }

    async function _persistGistSyncCredentials() {
        const token = (elements.gistSyncTokenInput?.value || '').trim();
        const gistId = (elements.gistSyncIdInput?.value || '').trim();
        await patchStoredSettings({ encryptedGistSyncToken: token, encryptedGistSyncId: gistId });
    }

    // Shared so push and pull explain an identical backend refusal identically;
    // push previously printed the raw reason slug.
    const GIST_SYNC_REASONS = {
        'sync-disabled': 'Encrypted Gist Sync is turned off. Enable it above first.',
        'missing-token': 'Set a GitHub PAT first.',
        'missing-gist-id': 'Set the Gist ID (or push first to create one).',
        'bad-passphrase': 'Passphrase did not decrypt the gist.',
        'weak-passphrase': 'Passphrase must be at least 8 characters.',
        'no-payload': 'Gist has no rumblex-settings.enc.json file.',
        'malformed-payload': 'Gist contents are not a RumbleX encrypted payload.',
    };

    async function requestGithubAccess() {
        const permission = await RXGithubPermission.requestGithubApi();
        if (permission.granted) return true;
        showStatus(i18n(
            'githubApiPermissionDenied',
            'GitHub access was not granted. No request was sent.',
        ), 'error');
        return false;
    }

    async function gistSyncPushAction() {
        const passphrase = elements.gistSyncPassphraseInput?.value || '';
        if (passphrase.length < 8) { showStatus('Passphrase must be at least 8 characters.', 'error'); return; }
        if (!(elements.gistSyncTokenInput?.value || '').trim()) { showStatus('Set a GitHub PAT first.', 'error'); return; }
        if (!gistSyncEnabled) {
            showStatus(GIST_SYNC_REASONS['sync-disabled'], 'error');
            return;
        }
        const btn = elements.gistSyncPushBtn;
        if (btn) { btn.disabled = true; btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent; btn.textContent = 'Pushing…'; }
        try {
            if (!await requestGithubAccess()) return;
            await _persistGistSyncCredentials();
            const resp = await chrome.runtime.sendMessage({ action: 'gistSyncPush', passphrase });
            if (!resp?.ok) {
                showStatus('Push failed: ' + (GIST_SYNC_REASONS[resp?.reason] || resp?.reason || 'unknown'), 'error');
                return;
            }
            if (elements.gistSyncPassphraseInput) elements.gistSyncPassphraseInput.value = '';
            await refreshGistSyncInputs();
            showStatus('Pushed ' + resp.bytes + ' bytes to gist ' + resp.gistId + '.', 'success');
        } catch (e) {
            showStatus('Push failed: ' + String(e?.message || e), 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                if (btn.dataset.idleLabel) btn.textContent = btn.dataset.idleLabel;
            }
        }
    }

    async function gistSyncPullAction() {
        const passphrase = elements.gistSyncPassphraseInput?.value || '';
        if (passphrase.length < 8) { showStatus('Passphrase must be at least 8 characters.', 'error'); return; }
        if (!(elements.gistSyncTokenInput?.value || '').trim()) { showStatus('Set a GitHub PAT first.', 'error'); return; }
        if (!(elements.gistSyncIdInput?.value || '').trim()) { showStatus(GIST_SYNC_REASONS['missing-gist-id'], 'error'); return; }
        if (!gistSyncEnabled) {
            showStatus(GIST_SYNC_REASONS['sync-disabled'], 'error');
            return;
        }
        const btn = elements.gistSyncPullBtn;
        if (btn) { btn.disabled = true; btn.dataset.idleLabel = btn.dataset.idleLabel || btn.textContent; btn.textContent = 'Pulling…'; }
        try {
            if (!await requestGithubAccess()) return;
            await _persistGistSyncCredentials();
            const resp = await chrome.runtime.sendMessage({ action: 'gistSyncPull', passphrase });
            if (!resp?.ok) {
                showStatus('Pull failed: ' + (GIST_SYNC_REASONS[resp?.reason] || resp?.reason || 'unknown'), 'error');
                return;
            }
            if (elements.gistSyncPassphraseInput) elements.gistSyncPassphraseInput.value = '';
            showStatus('Pulled ' + resp.keyCount + ' settings keys from gist (encrypted at ' + (resp.encryptedAt || 'unknown time') + '). Reloading…', 'success');
            // Refresh the page so every section re-reads from storage.
            setTimeout(() => window.location.reload(), 1200);
        } catch (e) {
            showStatus('Pull failed: ' + String(e?.message || e), 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                if (btn.dataset.idleLabel) btn.textContent = btn.dataset.idleLabel;
            }
        }
    }

    // v3.16.0 — RantStats panel. Reads the chrome.storage.local mirror
    // written by the content-script RantPersist module on rumble.com
    // watch pages. Renders per-video summary cards with totals + a
    // drill-down toggle. JSON + CSV export. Local-only — no network.
    const RANT_STATS_MIRROR_KEY = 'rx_rant_stats_mirror';

    function _parseRantPrice(raw) {
        if (!raw) return 0;
        // Rumble rants show prices like "$5", "$25.00", "5 USD", "€5".
        // Strip everything non-numeric / non-decimal and parse as float.
        const m = String(raw).match(/[\d.]+/);
        return m ? parseFloat(m[0]) : 0;
    }

    async function _loadRantMirror() {
        return new Promise((resolve) => {
            try {
                chrome.storage.local.get([RANT_STATS_MIRROR_KEY], (got) => {
                    const root = got && got[RANT_STATS_MIRROR_KEY];
                    resolve((root && typeof root === 'object' && root.videos) ? root : { videos: {} });
                });
            } catch { resolve({ videos: {} }); }
        });
    }

    // Gifted subs and incoming raids ride in the same per-video list as rants,
    // marked by kind. They have no price, so they are counted beside the
    // rants and never as one.
    function _rantKind(r) {
        return r && (r.kind === 'gift' || r.kind === 'raid') ? r.kind : 'rant';
    }

    function _countRantEntries(list) {
        const counts = { rants: 0, usd: 0, gifts: 0, raids: 0 };
        for (const r of (Array.isArray(list) ? list : [])) {
            const kind = _rantKind(r);
            if (kind === 'gift') counts.gifts += Math.max(1, Number(r.gifts) || 1);
            else if (kind === 'raid') counts.raids += 1;
            else {
                counts.rants += 1;
                counts.usd += _parseRantPrice(r.price);
            }
        }
        return counts;
    }

    function _plural(count, word) {
        return `${count} ${word}${count === 1 ? '' : 's'}`;
    }

    function _rantExtrasLabel(counts) {
        const parts = [];
        if (counts.gifts) parts.push(_plural(counts.gifts, 'gifted sub'));
        if (counts.raids) parts.push(_plural(counts.raids, 'raid'));
        return parts.length ? ' · ' + parts.join(' · ') : '';
    }

    function _flattenRants(root) {
        const flat = [];
        for (const [videoId, v] of Object.entries(root.videos || {})) {
            for (const r of (v.rants || [])) {
                const kind = _rantKind(r);
                const rant = kind === 'rant';
                flat.push({
                    videoId,
                    videoTitle: v.title || videoId,
                    videoUrl: v.url || '',
                    kind,
                    gifts: kind === 'gift' ? Math.max(1, Number(r.gifts) || 1) : '',
                    price: rant ? (r.price || '') : '',
                    priceNumeric: rant ? _parseRantPrice(r.price) : 0,
                    user: r.user || '',
                    text: r.text || '',
                    level: rant ? (r.level || '') : '',
                    ts: r.ts || 0,
                });
            }
        }
        return flat;
    }

    function _videosSorted(root) {
        return Object.entries(root.videos || {})
            .map(([id, v]) => ({ id, ...v }))
            .sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
    }

    async function refreshRantStats() {
        const root = await _loadRantMirror();
        const videos = _videosSorted(root);
        const flat = _flattenRants(root);
        const rants = flat.filter((r) => r.kind === 'rant');
        const totalRants = rants.length;
        const totalDollars = rants.reduce((sum, r) => sum + (r.priceNumeric || 0), 0);
        const uniqueChatters = new Set(rants.map((r) => r.user).filter(Boolean)).size;
        const unreadVideos = videos.filter((v) => !v.read).length;
        const extras = _rantExtrasLabel(_countRantEntries(videos.flatMap((v) => v.rants || [])));

        if (elements.rantStatsSummary) {
            elements.rantStatsSummary.textContent = videos.length === 0
                ? 'No cached rants yet — visit a watch page with Rant Persist enabled.'
                : `${_plural(videos.length, 'video')} · ${_plural(totalRants, 'rant')} · ${unreadVideos} unread`;
        }
        if (elements.rantStatsTotals) {
            if (videos.length === 0) {
                elements.rantStatsTotals.textContent = '';
            } else {
                elements.rantStatsTotals.textContent =
                    `Totals: ${_plural(totalRants, 'rant')} · ~$${totalDollars.toFixed(2)} aggregate · ${_plural(uniqueChatters, 'unique chatter')}${extras}`;
            }
        }
        if (elements.rantStatsList) {
            const list = elements.rantStatsList;
            list.textContent = '';
            for (const v of videos) {
                const li = document.createElement('li');
                li.className = 'snapshot-item';
                const meta = document.createElement('div');
                meta.className = 'snapshot-meta';
                const title = document.createElement('div');
                title.className = 'snapshot-reason';
                title.textContent = v.title || v.id;
                const sub = document.createElement('div');
                sub.className = 'snapshot-time';
                const counts = _countRantEntries(v.rants);
                const lastTsLabel = v.lastTs ? new Date(v.lastTs).toLocaleString() : '—';
                sub.textContent = `${_plural(counts.rants, 'rant')} · ~$${counts.usd.toFixed(2)}${_rantExtrasLabel(counts)} · last ${lastTsLabel}${v.read ? ' · read' : ''}`;
                meta.append(title, sub);
                const row = document.createElement('div');
                row.className = 'snapshot-actions';
                const openLink = document.createElement('a');
                openLink.textContent = 'Open';
                openLink.href = v.url || ('https://rumble.com/' + v.id);
                openLink.target = '_blank';
                openLink.rel = 'noopener noreferrer';
                openLink.className = 'snapshot-link';
                const readBtn = document.createElement('button');
                readBtn.type = 'button';
                readBtn.textContent = v.read ? 'Mark unread' : 'Mark read';
                readBtn.addEventListener('click', async () => {
                    readBtn.disabled = true;
                    try {
                        const response = await chrome.runtime.sendMessage({ action: 'setRantRead', videoId: v.id, read: !v.read });
                        if (!response?.ok) throw new Error(response?.error || response?.reason || 'storage failed');
                        await refreshRantStats();
                    } catch (error) {
                        showStatus('Could not update rant status: ' + String(error?.message || error), 'error');
                        readBtn.disabled = false;
                    }
                });
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'danger';
                delBtn.textContent = 'Remove';
                delBtn.addEventListener('click', async () => {
                    delBtn.disabled = true;
                    try {
                        const response = await chrome.runtime.sendMessage({ action: 'removeRantVideo', videoId: v.id });
                        if (!response?.ok) throw new Error(response?.error || response?.reason || 'storage failed');
                        showStatus('Removed ' + v.id + ' from rant stats.', 'success');
                        await refreshRantStats();
                    } catch (error) {
                        showStatus('Could not remove rant history: ' + String(error?.message || error), 'error');
                        delBtn.disabled = false;
                    }
                });
                row.append(openLink, readBtn, delBtn);
                li.append(meta, row);
                list.appendChild(li);
            }
        }
    }

    async function exportRantStatsJson() {
        const root = await _loadRantMirror();
        const videos = _videosSorted(root);
        if (videos.length === 0) { showStatus('No cached rants to export.', 'info'); return; }
        const counts = _countRantEntries(videos.flatMap((v) => v.rants || []));
        const payload = {
            exportedAt: new Date().toISOString(),
            videoCount: videos.length,
            rantCount: counts.rants,
            aggregateUsd: counts.usd,
            giftedSubs: counts.gifts,
            raidCount: counts.raids,
            videos: videos.map((v) => ({
                videoId: v.id,
                title: v.title,
                url: v.url,
                lastTs: v.lastTs,
                read: !!v.read,
                rants: v.rants || [],
            })),
        };
        const ts = new Date().toISOString().slice(0, 10);
        downloadJsonBlob('rumblex-rant-stats-' + ts + '.json', payload);
        showStatus('Exported ' + _plural(counts.rants, 'rant') + _rantExtrasLabel(counts) + ' across ' + _plural(videos.length, 'video') + '.', 'success');
    }

    function _csvField(s) {
        const str = String(s == null ? '' : s);
        if (/[",\n\r]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
        return str;
    }

    async function exportRantStatsCsv() {
        const root = await _loadRantMirror();
        const flat = _flattenRants(root);
        if (flat.length === 0) { showStatus('No cached rants to export.', 'info'); return; }
        // kind and gifts are appended, so anything that reads the older
        // columns by position keeps working.
        const header = ['videoId', 'videoTitle', 'videoUrl', 'ts', 'tier', 'price', 'priceUsd', 'user', 'text', 'kind', 'gifts'];
        const lines = [header.join(',')];
        for (const r of flat) {
            lines.push([
                r.videoId,
                r.videoTitle,
                r.videoUrl,
                r.ts ? new Date(r.ts).toISOString() : '',
                r.level,
                r.price,
                r.priceNumeric.toFixed(2),
                r.user,
                r.text,
                r.kind,
                r.gifts,
            ].map(_csvField).join(','));
        }
        const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
        const ts = new Date().toISOString().slice(0, 10);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'rumblex-rant-stats-' + ts + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 60000);
        const counts = _countRantEntries(Object.values(root.videos || {}).flatMap((v) => v.rants || []));
        showStatus('Exported ' + _plural(counts.rants, 'rant') + _rantExtrasLabel(counts) + ' to CSV.', 'success');
    }

    async function clearRantStats() {
        try {
            const root = await _loadRantMirror();
            const had = Object.keys(root.videos || {}).length;
            if (had === 0) { showStatus('Nothing to clear.', 'info'); return; }
            const response = await chrome.runtime.sendMessage({ action: 'clearRantMirror' });
            if (!response?.ok) throw new Error(response?.error || response?.reason || 'storage failed');
            showStatus('Cleared rant stats for ' + had + ' video' + (had === 1 ? '' : 's') + '.', 'success');
            await refreshRantStats();
        } catch (error) {
            showStatus('Could not clear rant history: ' + String(error?.message || error), 'error');
        }
    }

    async function saveCurrentAsProfile() {
        const name = (elements.profileNameInput?.value || '').trim();
        if (!name) { showStatus('Profile name required.', 'error'); return; }
        const resp = await chrome.runtime.sendMessage({ action: 'saveProfile', name });
        if (resp?.ok) {
            showStatus('Profile saved (' + resp.count + ' total).', 'success');
            if (elements.profileNameInput) elements.profileNameInput.value = '';
            await refreshProfileList();
        } else if (resp?.reason === 'duplicate-name') {
            showStatus('A profile with that name already exists.', 'error');
        } else if (resp?.reason === 'cap-reached') {
            showStatus('Profile cap reached (25 max). Delete one first.', 'error');
        } else if (resp?.reason === 'empty-name') {
            showStatus('Profile name required.', 'error');
        } else {
            showStatus('Save failed: ' + (resp?.reason || 'unknown'), 'error');
        }
    }

    // Auto-load on page open. Don't block initial render.
    setTimeout(() => {
        void refreshSnapshotList();
        void refreshPrivacyReport();
        void refreshNotifierList();
        void refreshProfileList();
        void refreshRantStats();
        void refreshGistSyncInputs();
        void refreshArchiveQueue();
    }, 250);

    // ── Event wiring ──
    if (elements.snapshotTakeBtn) elements.snapshotTakeBtn.addEventListener('click', () => void takeSnapshotNow());
    if (elements.snapshotRefreshBtn) elements.snapshotRefreshBtn.addEventListener('click', () => void refreshSnapshotList());
    if (elements.privacyRefreshBtn) elements.privacyRefreshBtn.addEventListener('click', () => void refreshPrivacyReport());
    if (elements.privacyExportBtn) elements.privacyExportBtn.addEventListener('click', () => void exportPrivacyReport());
    if (elements.telemetryExportBtn) elements.telemetryExportBtn.addEventListener('click', () => void exportSelectorTelemetry());
    if (elements.errorLogExportBtn) elements.errorLogExportBtn.addEventListener('click', () => void exportErrorLog());
    if (elements.errorLogClearBtn) elements.errorLogClearBtn.addEventListener('click', () => void clearErrorLog());
    if (elements.perfReportExportBtn) elements.perfReportExportBtn.addEventListener('click', () => void exportPerfReport());
    if (elements.downloadDiagnosticsCopyBtn) elements.downloadDiagnosticsCopyBtn.addEventListener('click', () => void copyDownloadDiagnostics());
    if (elements.downloadDiagnosticsExportBtn) elements.downloadDiagnosticsExportBtn.addEventListener('click', () => void exportDownloadDiagnostics());
    if (elements.downloadDiagnosticsClearBtn) elements.downloadDiagnosticsClearBtn.addEventListener('click', () => void clearDownloadDiagnostics());

    // v3.9.0 — Channel notifier wiring.
    if (elements.notifierAddBtn) elements.notifierAddBtn.addEventListener('click', () => void addWatchedChannel());
    if (elements.notifierRunBtn) elements.notifierRunBtn.addEventListener('click', () => void runNotifierNow());
    if (elements.notifierTestBtn) elements.notifierTestBtn.addEventListener('click', () => void sendTestNotification());
    if (elements.notifierOpmlBtn) elements.notifierOpmlBtn.addEventListener('click', () => void exportWatchedChannelsOpml());
    if (elements.notifierImportFollowedBtn) elements.notifierImportFollowedBtn.addEventListener('click', () => void importFollowedChannels());
    if (elements.notifierUrlInput) {
        elements.notifierUrlInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); void addWatchedChannel(); }
        });
    }
    if (elements.notifierNameInput) {
        elements.notifierNameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); void addWatchedChannel(); }
        });
    }

    // v3.15.0 — Account data export wiring.
    if (elements.exportWatchHistoryBtn) elements.exportWatchHistoryBtn.addEventListener('click', () => void exportWatchHistoryAction());

    // v3.18.0 — Channel Archive Queue wiring.
    if (elements.archiveEnqueueBtn) elements.archiveEnqueueBtn.addEventListener('click', () => void enqueueArchiveChannel());
    if (elements.archivePauseBtn) elements.archivePauseBtn.addEventListener('click', () => void toggleArchivePause());
    if (elements.archiveRunBtn) elements.archiveRunBtn.addEventListener('click', () => void runArchiveNow());
    if (elements.archiveRetryFailedBtn) elements.archiveRetryFailedBtn.addEventListener('click', () => void retryFailedArchiveJobs());
    if (elements.archivePreflightBtn) elements.archivePreflightBtn.addEventListener('click', () => void preflightArchiveQueue());
    if (elements.archiveFolderPickBtn) elements.archiveFolderPickBtn.addEventListener('click', () => void chooseArchiveFolder());
    if (elements.archiveFolderGrantBtn) elements.archiveFolderGrantBtn.addEventListener('click', () => void grantArchiveFolderAccess());
    if (elements.archiveFolderClearBtn) elements.archiveFolderClearBtn.addEventListener('click', () => void clearArchiveFolder());
    if (elements.archiveExportBtn) elements.archiveExportBtn.addEventListener('click', () => void exportArchiveQueue());
    if (elements.archiveImportBtn && elements.archiveImportFile) {
        elements.archiveImportBtn.addEventListener('click', () => elements.archiveImportFile.click());
        elements.archiveImportFile.addEventListener('change', () => {
            const file = elements.archiveImportFile.files?.[0];
            void importArchiveQueueFile(file).finally(() => { elements.archiveImportFile.value = ''; });
        });
    }
    if (elements.archiveClearCompletedBtn) elements.archiveClearCompletedBtn.addEventListener('click', () => void clearArchiveCompleted());
    if (elements.archiveClearBtn) elements.archiveClearBtn.addEventListener('click', () => void clearArchiveAll());
    if (elements.archiveChannelInput) {
        elements.archiveChannelInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); void enqueueArchiveChannel(); }
        });
    }
    // Persist the max-height dropdown to rx_settings on change. SW reads
    // channelArchiveMaxHeight from storage at job-process time, so the new
    // value applies to the next discovery without page reload.
    if (elements.archiveMaxHeightInput) {
        elements.archiveMaxHeightInput.addEventListener('change', async () => {
            try {
                const channelArchiveMaxHeight = elements.archiveMaxHeightInput.value || 'best';
                await patchStoredSettings({ channelArchiveMaxHeight });
                showStatus('Archive max height set to ' + (channelArchiveMaxHeight === 'best' ? 'best available' : '≤ ' + channelArchiveMaxHeight + 'p') + '.', 'success');
            } catch (e) {
                showStatus('Could not save: ' + String(e?.message || e), 'error');
            }
        });
    }
    if (elements.archiveStatusFilter) {
        elements.archiveStatusFilter.addEventListener('change', () => void refreshArchiveQueue());
    }
    if (elements.archiveSubfolderInput) {
        elements.archiveSubfolderInput.addEventListener('change', async () => {
            try {
                const channelArchiveSubfolder = (elements.archiveSubfolderInput.value || 'RumbleX').trim() || 'RumbleX';
                await patchStoredSettings({ channelArchiveSubfolder });
                showStatus('Archive subfolder set to "' + channelArchiveSubfolder + '" (sanitized server-side).', 'success');
                await refreshArchiveFolderState();
            } catch (e) {
                showStatus('Could not save: ' + String(e?.message || e), 'error');
            }
        });
    }
    // Live-refresh the archive panel when the SW updates the queue.
    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes && (changes.rx_archive_queue || changes.rx_download_recovery)) {
                void refreshArchiveQueue();
            }
        });
    } catch {}

    // v3.17.0 — Encrypted Gist Sync wiring.
    if (elements.gistSyncPushBtn) elements.gistSyncPushBtn.addEventListener('click', () => void gistSyncPushAction());
    if (elements.gistSyncPullBtn) elements.gistSyncPullBtn.addEventListener('click', () => void gistSyncPullAction());
    if (elements.gistSyncTokenInput) elements.gistSyncTokenInput.addEventListener('change', () => void _persistGistSyncCredentials().then(refreshGistSyncInputs));
    if (elements.gistSyncIdInput) elements.gistSyncIdInput.addEventListener('change', () => void _persistGistSyncCredentials().then(refreshGistSyncInputs));

    // v3.16.0 — RantStats panel wiring.
    if (elements.rantStatsRefreshBtn) elements.rantStatsRefreshBtn.addEventListener('click', () => void refreshRantStats());
    if (elements.rantStatsExportJsonBtn) elements.rantStatsExportJsonBtn.addEventListener('click', () => void exportRantStatsJson());
    if (elements.rantStatsExportCsvBtn) elements.rantStatsExportCsvBtn.addEventListener('click', () => void exportRantStatsCsv());
    if (elements.rantStatsClearBtn) elements.rantStatsClearBtn.addEventListener('click', () => void clearRantStats());

    // Live-refresh the panel when the content-script mirror updates so an
    // open options tab sees fresh data without manual refresh.
    try {
        chrome.storage.onChanged.addListener((changes, area) => {
            if (area === 'local' && changes && changes[RANT_STATS_MIRROR_KEY]) {
                void refreshRantStats();
            }
        });
    } catch {}

    // v3.10.0 — Multi-profile UI wiring.
    if (elements.profileSaveBtn) elements.profileSaveBtn.addEventListener('click', () => void saveCurrentAsProfile());
    if (elements.profileNameInput) {
        elements.profileNameInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') { e.preventDefault(); void saveCurrentAsProfile(); }
        });
    }

    elements.exportButton.addEventListener('click', () => {
        void runWithBusyButton(elements.exportButton, 'Exporting…', exportSettings);
    });
    elements.importButton.addEventListener('click', () => elements.importFile.click());
    elements.importFile.addEventListener('change', (e) => {
        const [file] = e.target.files || [];
        void runWithBusyButton(elements.importButton, 'Importing…', () => importSettings(file));
    });
    elements.resetButton.addEventListener('click', () => {
        void runWithBusyButton(elements.resetButton, 'Resetting…', resetSettings);
    });
    elements.openSettingsModalButton.addEventListener('click', () => {
        void runWithBusyButton(elements.openSettingsModalButton, 'Loading…', openSettingsModal);
    });
    elements.closeSettingsModalButton.addEventListener('click', () => void requestCloseSettingsModal());
    elements.settingsModalShell.addEventListener('click', (e) => {
        if (e.target.hasAttribute('data-close-settings-modal')) void requestCloseSettingsModal();
    });

    let _searchDebounce = null;
    elements.settingsSearch.addEventListener('input', () => {
        state.search = elements.settingsSearch.value.trim().toLowerCase();
        updateSettingsSearchState();
        clearTimeout(_searchDebounce);
        _searchDebounce = setTimeout(() => renderSettingsWorkspace(), 200);
    });
    elements.settingsClearSearchButton.addEventListener('click', () => {
        clearTimeout(_searchDebounce);
        elements.settingsSearch.value = '';
        state.search = '';
        updateSettingsSearchState();
        renderSettingsWorkspace();
        elements.settingsSearch.focus();
    });
    elements.settingsClearFiltersButton.addEventListener('click', () => {
        clearTimeout(_searchDebounce);
        clearSettingsFilters({ focusSearch: true, announce: true });
    });
    elements.settingsEmptyResetButton.addEventListener('click', () => {
        clearTimeout(_searchDebounce);
        clearSettingsFilters({ focusSearch: true, announce: true });
    });
    elements.settingsSaveButton.addEventListener('click', () => {
        void runWithBusyButton(elements.settingsSaveButton, 'Saving…', saveSettingsDraft, () => updateModalHeaderState());
    });
    elements.settingsDiscardButton.addEventListener('click', discardDraft);
    elements.settingsRestoreDefaultsButton.addEventListener('click', restoreDefaultsDraft);

    document.addEventListener('keydown', (event) => {
        if (!state.modalOpen) return;
        if (event.key === 'Escape') { void requestCloseSettingsModal(); return; }
        if (event.key === 'Tab') {
            const dialog = elements.settingsModalShell.querySelector('.settings-modal');
            trapFocusWithin(dialog, event);
        }
    });

    chrome.storage.onChanged.addListener((changes, areaName) => {
        void (async () => {
            try {
                if (areaName !== 'local') return;
                await renderStorageInfo();
                if (!changes[STORAGE_KEY]) return;
                const newValue = changes[STORAGE_KEY].newValue;
                gistSyncEnabled = newValue?.encryptedGistSync === true;
                if (!state.modalOpen) return;
                if (newValue && areValuesEqual(newValue, state.storedSettings)) return;
                if (state.dirtyKeys.size === 0 && state.invalidKeys.size === 0) {
                    await refreshSettingsState({ resetDraft: true });
                    renderSettingsWorkspace();
                } else {
                    showModalStatus('Stored settings changed elsewhere. Save or discard your draft to resync.', 'info');
                }
            } catch (err) {
                console.warn('[RumbleX options] storage change handler failed:', err);
            }
        })();
    });

    // ── First-run welcome ───────────────────────────────────────────────────
    // A fresh install lands on 126 modules and 208 settings with no orientation.
    // This names a short list of high-value extras and turns them on in one
    // click. It is shown once, is dismissible, adds no keyboard shortcut and no
    // confirmation dialog, and every entry is an ordinary setting.
    // Deliberately all default-OFF settings: a preset list that mostly toggles
    // things already on would do nothing and teach the user the button is fake.
    const WELCOME_PRESETS = [
        { key: 'autoTheater', label: 'Auto theater mode', desc: 'Opens every watch page in the wide player instead of making you click.' },
        { key: 'disableShortsFeed', label: 'Hide the Shorts feed', desc: 'Removes the Shorts row and its infinite-scroll surface.' },
        { key: 'batchDownload', label: 'Batch download', desc: 'Multi-select videos on a channel or feed and queue them together.' },
        { key: 'autoHideHeader', label: 'Auto-hide the header', desc: 'Reclaims vertical space until you move the pointer to the top.' },
        { key: 'hideRelatedSidebar', label: 'Hide the related-videos rail', desc: 'Removes the recommendation column beside the player.' },
        { key: 'hidePausedVideoAds', label: 'Hide paused-video ads', desc: 'Suppresses the overlay Rumble shows when you pause.' },
        { key: 'liveDVR', label: 'Live DVR clip', desc: 'Lets you save the most recent part of a live stream as a clip.' },
        { key: 'defaultMaxVolume', label: 'Start videos at full volume', desc: 'Always starts the player at 100%. Leave this off if you use headphones.' },
    ];

    function welcomeStorageGet(keys) {
        return new Promise((resolve, reject) => {
            chrome.storage.local.get(keys, (stored) => {
                const error = chrome.runtime.lastError;
                if (error) reject(new Error(error.message || 'Extension storage read failed'));
                else resolve(stored || {});
            });
        });
    }

    function welcomeStorageSet(value) {
        return new Promise((resolve, reject) => {
            chrome.storage.local.set(value, () => {
                const error = chrome.runtime.lastError;
                if (error) reject(new Error(error.message || 'Extension storage write failed'));
                else resolve();
            });
        });
    }

    async function setupWelcome() {
        const panel = document.getElementById('welcome-panel');
        const list = document.getElementById('welcome-presets');
        if (!panel || !list) return;

        // Only offer presets that actually exist and are wired to real behavior.
        const offered = WELCOME_PRESETS.filter((preset) => Object.hasOwn(DEFAULTS, preset.key) && !UNIMPLEMENTED[preset.key]);
        if (!offered.length) return;

        for (const preset of offered) {
            const item = document.createElement('li');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = false;
            input.id = 'welcome-preset-' + preset.key;
            input.dataset.key = preset.key;
            const label = document.createElement('label');
            label.htmlFor = input.id;
            const strong = document.createElement('strong');
            strong.textContent = preset.label;
            const desc = document.createElement('span');
            desc.textContent = preset.desc;
            label.append(strong, desc);
            item.append(input, label);
            list.appendChild(item);
        }

        let seen = false;
        try {
            seen = !!(await welcomeStorageGet(['rx_welcome_seen'])).rx_welcome_seen;
        } catch (err) {
            // Keep the usable welcome surface visible. A transient read failure
            // must not turn a first run into a blank page with only a status.
            showStatus('Could not load the welcome state: ' + (err?.message || err), 'error');
        }
        // Honor an explicit #welcome link even after dismissal so the view is
        // reachable again on purpose, but never re-open it on its own.
        if (seen && window.location.hash !== '#welcome') return;
        panel.hidden = false;

        const applyButton = document.getElementById('welcome-apply-btn');
        const syncApplyButton = () => {
            const selected = list.querySelectorAll('input[type="checkbox"]:checked').length;
            applyButton.disabled = selected === 0;
            applyButton.textContent = selected === 0
                ? 'Select features to turn on'
                : `Turn on ${selected} selected`;
        };
        list.addEventListener('change', syncApplyButton);
        syncApplyButton();

        const dismiss = async () => {
            await welcomeStorageSet({ rx_welcome_seen: true });
            panel.hidden = true;
        };

        document.getElementById('welcome-dismiss-btn')?.addEventListener('click', () => {
            void dismiss()
                .then(() => showStatus('Welcome dismissed. Everything stays at its defaults.', 'info'))
                .catch((err) => showStatus('Could not dismiss the welcome: ' + (err?.message || err), 'error'));
        });

        applyButton?.addEventListener('click', async () => {
            const chosen = [...list.querySelectorAll('input[type="checkbox"]')]
                .filter((input) => input.checked)
                .map((input) => input.dataset.key);
            try {
                const patch = Object.fromEntries(chosen.map((key) => [key, true]));
                // The service worker serializes this patch with every other
                // settings writer and commits the seen marker in the same call.
                await applyWelcomeSettings(patch);
                panel.hidden = true;
                showStatus(
                    chosen.length
                        ? `Turned on ${chosen.length} ${pluralize(chosen.length, 'feature')}. Reload any open Rumble tab to apply.`
                        : 'Nothing selected — everything stays at its defaults.',
                    'success',
                );
                await refreshSettingsState({ resetDraft: true });
            } catch (err) {
                showStatus('Could not apply the starter presets: ' + (err?.message || err), 'error');
            }
        });
    }

    void setupWelcome().catch((err) => {
        console.warn('[RumbleX options] welcome setup failed:', err);
        showStatus('Could not load the welcome screen: ' + (err?.message || err), 'error');
    });

    void renderStorageInfo().catch((err) => {
        console.warn('[RumbleX options] initial render failed:', err);
        showStatus('Could not read extension storage: ' + err.message, 'error');
    });
})();
