#!/usr/bin/env node
'use strict';

const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(ROOT, 'extension', 'settings-schema.js'), 'utf8');
const context = vm.createContext({ URL, console });
vm.runInContext(source, context, { filename: 'settings-schema.js' });

const evaluate = (expression) => vm.runInContext(expression, context);
const plain = (value) => JSON.parse(JSON.stringify(value));
const schema = context.RumbleXSettingsSchema;

assert.ok(schema, 'schema global was not installed');
assert.equal(schema.SCHEMA_VERSION, 4);
assert.deepEqual([...schema.TRACKING_QUERY_KEYS], [
    'e9s', 'ref', 'referrer', 'src',
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
    'campaign', 'mtm_source', 'mtm_medium', 'mtm_campaign',
    'fbclid', 'gclid', 'mc_cid', 'mc_eid', 'igshid', '_ga', 'yclid',
]);
assert.ok(Object.isFrozen(schema.TRACKING_QUERY_KEYS), 'tracking allowlist must be immutable');
assert.ok(Object.keys(schema.DEFAULTS).length >= 208, 'canonical defaults catalog unexpectedly shrank');
for (const id of ['videoClips', 'subtitleSidecar', 'transcripts']) {
    assert.equal(schema.DEFAULTS[id], false, `${id} must not add an open workspace on a new install`);
}
for (const id of ['screenshotBtn', 'videoStats', 'loopControl', 'quickBookmark', 'shareTimestamp']) {
    assert.equal(schema.DEFAULTS[id], true, `${id} must remain available through the compact Player Tools menu`);
}

const migrated = plain(evaluate(`RumbleXSettingsSchema.normalizeStored({
    keyboardNav: true,
    theme: 'oledGreen',
})`));
assert.equal(migrated.schemaVersion, 4);
assert.equal(migrated.legacyKeyboardNav, true);
assert.equal(migrated.theme, 'oledGreen');
assert.ok(!Object.hasOwn(migrated, 'keyboardNav'));

// v3 dropped two keys that nothing ever read; the real collections live in
// their own storage buckets. A stored v2 profile carrying them must come back
// clean rather than preserving a control that does nothing.
const droppedLegacy = plain(evaluate(`RumbleXSettingsSchema.normalizeStored({
    schemaVersion: 2,
    bookmarks: [{ id: 'b1', label: 'kept nowhere' }],
    settingsProfiles: [{ id: 'p1', name: 'stale' }],
})`));
assert.equal(droppedLegacy.schemaVersion, 4);
assert.ok(!Object.hasOwn(droppedLegacy, 'bookmarks'));
assert.ok(!Object.hasOwn(droppedLegacy, 'settingsProfiles'));

// v4 moved the default muxer engine to Mediabunny. Because every save persists
// the whole cache, an existing install carries `muxjs` explicitly, so changing
// the default alone would never reach anyone already using RumbleX. The
// migration has to rewrite it.
const muxerMigrated = plain(evaluate(`RumbleXSettingsSchema.normalizeStored({
    schemaVersion: 3,
    downloadMuxerEngine: 'muxjs',
})`));
assert.equal(muxerMigrated.schemaVersion, 4);
assert.equal(muxerMigrated.downloadMuxerEngine, 'mediabunnyWebCodecs',
    'an install stored at v3 must move to the Mediabunny default');

// Once migrated, a deliberate choice of mux.js must survive. Re-running the
// migration on an already-current profile must not rewrite it again.
const muxerRespected = plain(evaluate(`RumbleXSettingsSchema.normalizeStored({
    schemaVersion: 4,
    downloadMuxerEngine: 'muxjs',
})`));
assert.equal(muxerRespected.downloadMuxerEngine, 'muxjs',
    'a current profile that chooses mux.js must keep it');

const sanitized = plain(evaluate(`RumbleXSettingsSchema.normalizeStored(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 99,
    adNuker: 'yes',
    theme: 'invented',
    splitRatio: 999,
    blockedKeywords: [{ bad: true }, 'safe phrase', 'safe phrase', 'bad\u0000word'],
    hiddenCategories: ['news', 'x} body { display:none } /*'],
    autoplayQueue: [
        'javascript://rumble.com/%0Aalert(1)',
        'http://rumble.com/insecure',
        'https://example.com/off-site',
        'https://rumble.com/vsafe.html',
        'https://sub.rumble.com/vsafe-two.html',
    ],
    watchedChannels: [
        { url: 'javascript://rumble.com/bad', name: 'bad' },
        { url: 'https://rumble.com/c/safe', name: 'Safe\u0000 Channel', lastChecked: 12.7 },
    ],
    sponsorSegments: {
        vgood: [
            { start: 2, end: 5, category: 'intro' },
            { start: -1, end: 4, category: 'sponsor' },
        ],
        '../bad': [{ start: 1, end: 2 }],
    },
    unknownSetting: true,
    __proto__: { polluted: true },
}))}))`));

assert.equal(sanitized.schemaVersion, 4);
assert.equal(sanitized.splitRatio, 95);
assert.ok(!Object.hasOwn(sanitized, 'adNuker'));
assert.ok(!Object.hasOwn(sanitized, 'theme'));
assert.ok(!Object.hasOwn(sanitized, 'unknownSetting'));
assert.deepEqual(sanitized.blockedKeywords, ['safe phrase', 'badword']);
assert.deepEqual(sanitized.hiddenCategories, ['news']);
assert.deepEqual(sanitized.autoplayQueue, [
    'https://rumble.com/vsafe.html',
    'https://sub.rumble.com/vsafe-two.html',
]);
assert.deepEqual(sanitized.watchedChannels, [{
    url: 'https://rumble.com/c/safe',
    name: 'Safe Channel',
    lastSeenVideoId: null,
    isLive: false,
    lastChecked: 13,
}]);
assert.deepEqual(sanitized.sponsorSegments, {
    vgood: [{ start: 2, end: 5, category: 'intro' }],
});
assert.equal({}.polluted, undefined);

const partial = plain(evaluate(`RumbleXSettingsSchema.normalize({
    channelNotifierEnabled: true,
    channelNotifierIntervalMin: -5,
})`));
assert.deepEqual(partial, {
    channelNotifierEnabled: true,
    channelNotifierIntervalMin: 1,
});

assert.equal(schema.safeRumbleUrl('https://rumble.com.evil.example/v1'), null);
assert.equal(schema.safeRumbleUrl('https://evilrumble.com/v1'), null);
assert.equal(schema.safeRumbleUrl('https://rumbleXcom/v1'), null);
assert.equal(schema.safeRumbleUrl('ftp://rumble.com/v1'), null);
assert.equal(schema.safeRumbleUrl('https://rumble.com/v1'), 'https://rumble.com/v1');

// The notifier webhook is an outbound destination, so a crafted restore must not
// be able to install one. Anything that is not a Discord webhook endpoint over
// HTTPS collapses to the disabled default.
assert.equal(schema.safeWebhookUrl('http://discord.com/api/webhooks/1/abc'), null);
assert.equal(schema.safeWebhookUrl('https://evil.example.com/collect'), null);
assert.equal(schema.safeWebhookUrl('https://discord.com.evil.example/api/webhooks/1/abc'), null);
assert.equal(schema.safeWebhookUrl('javascript:alert(1)'), null);
assert.equal(schema.safeWebhookUrl('https://user:pass@discord.com/api/webhooks/1/abc'), null);
assert.equal(schema.safeWebhookUrl('https://discord.com/api/webhooks'), null);
assert.equal(schema.safeWebhookUrl('https://discord.com/'), null);
assert.equal(
    schema.safeWebhookUrl('https://discord.com/api/webhooks/123/tok?wait=1'),
    'https://discord.com/api/webhooks/123/tok',
);
assert.equal(
    schema.safeWebhookUrl('https://ptb.discordapp.com/api/webhooks/123/tok'),
    'https://ptb.discordapp.com/api/webhooks/123/tok',
);

const hostileWebhook = plain(evaluate(`RumbleXSettingsSchema.normalizeStored(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 2,
    discordWebhookUrl: 'http://evil.example.com/collect?u=1',
}))}))`));
assert.equal(hostileWebhook.discordWebhookUrl, '', 'crafted restore must not install an outbound webhook');

const validWebhook = plain(evaluate(`RumbleXSettingsSchema.normalizeStored(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 2,
    discordWebhookUrl: 'https://discord.com/api/webhooks/123/tok',
}))}))`));
assert.equal(validWebhook.discordWebhookUrl, 'https://discord.com/api/webhooks/123/tok');

// Segment server: the user's own SponsorBlock-compatible server only. The
// public SponsorBlock hosts are refused however they are spelled, and
// anything that would change where a request lands is invalid, not trimmed.
assert.equal(schema.safeSegmentServerUrl('http://192.168.1.50:8080'), 'http://192.168.1.50:8080');
assert.equal(schema.safeSegmentServerUrl('  http://192.168.1.50:8080/  '), 'http://192.168.1.50:8080');
assert.equal(schema.safeSegmentServerUrl('https://sb.example.net/sponsor/'), 'https://sb.example.net/sponsor');
assert.equal(schema.safeSegmentServerUrl('HTTPS://SB.Example.NET'), 'https://sb.example.net');
for (const refused of [
    'https://sponsor.ajay.app',
    'https://ajay.app',
    'https://AJAY.APP/',
    'https://sponsor.ajay.app.',
    'https://sponsor.ajay.pw',
    'http://ajay.pw:80/api',
    'ftp://192.168.1.50',
    'javascript:alert(1)',
    'http://user:pass@192.168.1.50:8080',
    'http://192.168.1.50:8080/?x=1',
    'http://192.168.1.50:8080/#frag',
    'http://192.168.1.50:8080/a b',
    'http://192.168.1.50\\@sponsor.ajay.app',
    'not a url',
    '',
    `https://sb.example.net/${'a'.repeat(200)}`,
    42,
]) {
    assert.equal(schema.safeSegmentServerUrl(refused), null, `segment server URL accepted: ${String(refused).slice(0, 60)}`);
}
assert.ok(schema.safeSegmentServerUrl('https://notajay.app'), 'a host that merely ends in the letters ajay.app is not SponsorBlock');
assert.equal(schema.safeSegmentSubmitterId('a'.repeat(30)), 'a'.repeat(30));
assert.equal(schema.safeSegmentSubmitterId('A1_-'.repeat(16)), 'A1_-'.repeat(16));
for (const refused of ['a'.repeat(29), 'a'.repeat(65), `${'a'.repeat(30)} `, `${'a'.repeat(30)}/`, `${'a'.repeat(30)}=`, null, 123]) {
    assert.equal(schema.safeSegmentSubmitterId(refused), null, `submitter id accepted: ${String(refused)}`);
}
assert.deepEqual([...schema.SEGMENT_SERVER_CATEGORIES], ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro']);
const hostileSegmentServer = plain(evaluate(`RumbleXSettingsSchema.normalizeStored(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 2,
    segmentSkipMode: 'community',
    segmentServerUrl: 'https://sponsor.ajay.app',
    segmentSubmitterId: 'short',
}))}))`));
assert.equal(hostileSegmentServer.segmentServerUrl, '', 'a restore must not point segment sharing at a public SponsorBlock host');
assert.equal(hostileSegmentServer.segmentSubmitterId, '', 'a malformed submitter id must not be stored');
assert.equal(hostileSegmentServer.segmentSkipMode, 'community');
assert.equal(schema.DEFAULTS.segmentSkipMode, 'localOnly', 'segment sharing must be off by default');
assert.equal(schema.DEFAULTS.segmentServerUrl, '', 'no segment server address may ship');
assert.equal(schema.DEFAULTS.segmentSubmitterId, '', 'no submitter id may exist before the user makes one');
assert.ok(schema.SECRET_SETTING_KEYS.includes('segmentSubmitterId'));

const transportSecrets = Object.freeze({
    discordWebhookUrl: 'https://discord.com/api/webhooks/123456789/discord-secret-token',
    encryptedGistSyncToken: 'github_pat_gist-secret-token-value',
    encryptedGistSyncId: 'gist-secret-id-value',
    liveStreamApiUrl: 'https://rumble.com/-livestream-api/get-data?key=live-secret-key-value',
    segmentSubmitterId: 'segment-submitter-secret-0123456789AB',
});
const ordinaryTransport = plain(evaluate(`RumbleXSettingsSchema.sanitizeSettingsForTransport(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 4,
    darkEnhance: true,
    ...transportSecrets,
}))}))`));
for (const key of schema.SECRET_SETTING_KEYS) {
    assert.ok(!Object.hasOwn(ordinaryTransport, key), `${key} leaked into an ordinary backup`);
}
const ordinaryJson = JSON.stringify(ordinaryTransport);
const ordinaryGzipText = zlib.gunzipSync(zlib.gzipSync(ordinaryJson)).toString('utf8');
for (const secret of Object.values(transportSecrets)) {
    assert.ok(!ordinaryJson.includes(secret), 'credential leaked into ordinary JSON');
    assert.ok(!ordinaryGzipText.includes(secret), 'credential leaked through gzip backup');
}
const credentialTransport = plain(evaluate(`RumbleXSettingsSchema.sanitizeSettingsForTransport(JSON.parse(${JSON.stringify(JSON.stringify({
    schemaVersion: 4,
    ...transportSecrets,
}))}), { includeCredentials: true })`));
assert.deepEqual(
    Object.fromEntries(schema.SECRET_SETTING_KEYS.map((key) => [key, credentialTransport[key]])),
    transportSecrets,
    'the explicit credential-bearing backup path must preserve all credential fields',
);

const hostileDiagnostic = plain(evaluate(`RumbleXSettingsSchema.sanitizeDiagnosticValue(JSON.parse(${JSON.stringify(JSON.stringify({
    message: 'Failed at https://discord.com/api/webhooks/123456789/discord-secret-token?token=query-secret-value#private-fragment',
    authorization: 'Bearer bearer-secret-value',
    nested: {
        webhook: transportSecrets.discordWebhookUrl,
        accessToken: transportSecrets.encryptedGistSyncToken,
    },
}))}))`));
const diagnosticJson = JSON.stringify(hostileDiagnostic);
for (const secret of [
    ...Object.values(transportSecrets),
    '123456789',
    'query-secret-value',
    'private-fragment',
    'bearer-secret-value',
]) {
    assert.ok(!diagnosticJson.includes(secret), `diagnostic output leaked ${secret}`);
}
assert.ok(diagnosticJson.includes('[redacted]'), 'diagnostic policy did not mark redacted values');
assert.deepEqual(
    plain(evaluate(`RumbleXSettingsSchema.sanitizeDiagnosticValue(JSON.parse(${JSON.stringify(diagnosticJson)}))`)),
    hostileDiagnostic,
    'diagnostic sanitization must be idempotent across storage and export boundaries',
);

console.log(`Shared settings schema OK: ${Object.keys(schema.DEFAULTS).length} defaults, migration, bounds, secret transport, URL and nested-data guards.`);
