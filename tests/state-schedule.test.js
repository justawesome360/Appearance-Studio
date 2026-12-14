import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeSchedule, nextSwitch, resolveAppearance } from '../extension/core/schedule.js';
import { normalizeState, normalizeLayout, createPreset } from '../extension/core/state.js';
import { createTransfer, parseTransfer, prepareImport } from '../extension/core/transfer.js';
import { normalizeAppearance } from '../extension/core/appearance.js';
import { createProfile } from '../extension/site/profiles.js';

const dawn = { id: 'dawn', appearance: { key: 'dawn' } };
const night = { id: 'night', appearance: { key: 'night' } };
const themes = [dawn, night];
const fallback = { key: 'manual' };
const switchAt = {
  mode: 'scheduled',
  entries: [{ time: '22:15', themeId: 'night' }, { time: '06:30', themeId: 'dawn' }],
};
const daytime = (hour, minute) => new Date(2026, 6, 4, hour, minute);

test('daily schedules use local wall-clock time and wrap at midnight', () => {
  assert.equal(resolveAppearance(fallback, switchAt, themes, false, daytime(0, 0)), night.appearance);
  assert.equal(resolveAppearance(fallback, switchAt, themes, false, daytime(6, 29)), night.appearance);
  assert.equal(resolveAppearance(fallback, switchAt, themes, false, daytime(6, 30)), dawn.appearance);
  assert.equal(nextSwitch([switchAt], daytime(6, 30)), daytime(22, 15).getTime());
  assert.equal(nextSwitch([switchAt], daytime(22, 16)), new Date(2026, 6, 5, 6, 30).getTime());
});

test('device presets and temporary overrides resolve independently', () => {
  const system = { mode: 'system', light: 'dawn', dark: 'night' };
  const override = { ...system, override: { themeId: 'dawn', until: daytime(8, 0).getTime() } };
  assert.equal(resolveAppearance(fallback, system, themes, true), night.appearance);
  assert.equal(resolveAppearance(fallback, system, themes, false), dawn.appearance);
  assert.equal(resolveAppearance(fallback, override, themes, true, daytime(7, 0)), dawn.appearance);
  assert.equal(resolveAppearance(fallback, override, themes, true, daytime(8, 0)), night.appearance);
  assert.equal(nextSwitch([override], daytime(7, 0)), daytime(8, 0).getTime());
  assert.equal(nextSwitch([override], daytime(8, 0)), null);
});

test('schedule normalization filters bad times and sorts unique switch times', () => {
  const result = normalizeSchedule({ ...switchAt, entries: [
    ...switchAt.entries, { time: '24:00', themeId: 'night' }, { time: '06:30', themeId: 'new-dawn' },
  ] });
  assert.deepEqual(result.entries, [{ time: '06:30', themeId: 'new-dawn' }, { time: '22:15', themeId: 'night' }]);
});

test('manual destinations can share one preset while unlinked settings retain their fallback', () => {
  const linked = { mode: 'manual', manual: 'dawn' };
  const edited = { id: 'dawn', appearance: { key: 'edited-dawn' } };
  assert.equal(resolveAppearance(fallback, linked, themes), dawn.appearance);
  assert.equal(resolveAppearance(fallback, linked, [edited, night]), edited.appearance);
  assert.equal(resolveAppearance(fallback, linked, [night]), fallback);
  assert.equal(resolveAppearance(fallback, { mode: 'manual' }, themes), fallback);
});

test('state migrates initial layout and popup data while preserving independent controls', () => {
  const current = normalizeState({
    version: 0,
    dashboardAppearance: { scheme: 'dark' },
    popupAppearance: { scheme: 'light' },
    websiteProfiles: [createProfile({ kind: 'domain', pattern: 'example.org' })],
  });
  assert.equal(current.version, 1);
  assert.equal(current.ui.dashboard.scheme, 'dark');
  assert.equal(current.ui.popup.scheme, 'light');
  assert.equal(current.profiles[0].pattern, 'example.org');
  assert.equal(current.layout.active, 'studio-default');
  assert.throws(() => normalizeState({ version: 99 }), /unsupported/);
  assert.deepEqual(normalizeLayout({ order: ['sites', 'other', 'sites'] }).order, ['sites', 'featured']);
});

test('portable themes round-trip without requesting permissions', async () => {
  const preset = createPreset('Workshop', normalizeAppearance({ scheme: 'dark' }));
  const envelope = await createTransfer('theme', preset);
  assert.deepEqual(await parseTransfer(JSON.stringify(envelope)), { kind: 'theme', payload: preset });
});

test('import preparation leaves assets untouched and asset-like names remain printable text', async () => {
  const assetId = 'img-' + 'a'.repeat(64);
  const namedPreset = createPreset(assetId);
  const exported = await createTransfer('theme', namedPreset);
  assert.deepEqual(exported.assets, []);
  const malformedAsset = {
    ...exported,
    payload: { ...namedPreset, appearance: normalizeAppearance({ background: { mode: 'image', image: assetId } }) },
    assets: [{ id: assetId, url: 'this data is invalid' }],
  };
  const pending = await prepareImport(new Blob([JSON.stringify(malformedAsset)]));
  assert.equal(pending.kind, 'theme');
  await assert.rejects(pending.restore(), /unsupported asset format/);
});

test('portable profiles import paused and blocked CSS cannot become active', async () => {
  const profile = createProfile({ kind: 'url-prefix', pattern: 'https://example.org/work', css: 'main { color: red; }' });
  const envelope = await createTransfer('profile', profile);
  const imported = await parseTransfer(JSON.stringify(envelope));
  assert.equal(imported.payload.enabled, false);
  assert.equal(imported.payload.pattern, profile.pattern);
  const unsafe = { ...envelope, payload: { ...profile, css: '@import "https://example.org/a.css";' } };
  await assert.rejects(parseTransfer(JSON.stringify(unsafe)), /Invalid Appearance Studio file/);
});

test('invalid envelopes, unknown versions, asset inventories and reserved keys are rejected', async () => {
  const envelope = await createTransfer('theme', createPreset('Without assets'));
  await assert.rejects(parseTransfer('not JSON'), /valid JSON/);
  await assert.rejects(parseTransfer(JSON.stringify({ ...envelope, version: 8 })), /unsupported/);
  await assert.rejects(parseTransfer(JSON.stringify({ ...envelope, assets: [{ id: 'invalid' }] })), /asset inventory/);
  await assert.rejects(parseTransfer('{"__proto__":{"x":true}}'), /reserved key/);
});
