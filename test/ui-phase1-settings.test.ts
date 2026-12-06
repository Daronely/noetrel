// UI Overhaul Phase 1 (docs/design/NOETREL_UI_PHASES.md): Calm Settings & Progressive Disclosure.
// Simple view filters developer, infrastructure and enterprise Settings pages out of the Settings rail
// and Overview while keeping them searchable (with an Expert badge) and directly openable.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.ts';

const web = (f: string) => readFileSync(join(ROOT, 'web', f), 'utf8');
const html = web('index.html');
const nav = web('settings-nav.js');
const css = web('settings3.css');
const home = await import(pathToFileURL(join(ROOT, 'web', 'settings-home.js')).href);

const pages = [...html.matchAll(/<section class="settings-page[^"]*" data-page="([\w-]+)" data-group="([^"]+)" data-title="([^"]+)"([^>]*)>/g)].map((m) => ({
  dataset: {
    page: m[1],
    group: m[2].replace(/&amp;/g, '&'),
    title: m[3].replace(/&amp;/g, '&'),
    ...(m[4].includes('data-host=') ? { host: /data-host="([\w-]+)"/.exec(m[4])?.[1] } : {}),
    ...(m[4].includes('data-tile=') ? { tile: /data-tile="(\w+)"/.exec(m[4])?.[1] } : {}),
    ...(m[4].includes('data-owner-only') ? { ownerOnly: '' } : {}),
    ...(m[4].includes('data-member-only') ? { memberOnly: '' } : {}),
  },
}));

test('Phase 1: Simple view cuts Settings rail entries by >45% and hides Projects & building completely', () => {
  const ownerOwn = pages.filter((p) => !('memberOnly' in p.dataset) && !p.dataset.host && !p.dataset.tile && p.dataset.page !== 'ab-recipes');
  const simpleOwn = home.filterSettingsForLevel(ownerOwn, 'simple');
  const expertOwn = home.filterSettingsForLevel(ownerOwn, 'expert');

  assert.equal(expertOwn.length, ownerOwn.length, 'Expert view shows every page');
  assert.ok(simpleOwn.length <= 32, `Simple view has ${simpleOwn.length} own entries (expected <= 32)`);
  assert.ok(simpleOwn.length < ownerOwn.length * 0.55, `Simple (${simpleOwn.length}) is <55% of Expert (${ownerOwn.length})`);

  // Projects & building is completely hidden in Simple view.
  assert.equal(simpleOwn.filter((p: { dataset: { group: string } }) => p.dataset.group === 'Projects & building').length, 0);

  // Core everyday pages always stay visible in Simple view.
  const simpleIds = new Set(simpleOwn.map((p: { dataset: { page: string } }) => p.dataset.page));
  for (const id of ['her-character', 'you-appearance', 'models-default', 'models-gpu', 'dh-devices', 'co-phone', 'ab-store', 'dh-safety', 'dh-backups']) {
    assert.ok(simpleIds.has(id), `${id} stays visible in Simple view`);
  }

  // Developer / enterprise pages are marked expert.
  for (const id of ['ab-projects', 'pj-devloop', 'ab-ssh', 'ab-mcp', 'dh-audit', 'dh-retention', 'models-mytests']) {
    assert.ok(home.isExpertSetting(id), `${id} is marked Expert`);
    assert.ok(!simpleIds.has(id), `${id} is hidden in Simple view`);
  }
});

test('Phase 1: Settings rail has inline level toggle, collapsible home groups, and Expert search badge', () => {
  assert.match(nav, /id = 'settings-level-toggle'/);
  assert.match(nav, /onLevel\(\(\) => \{/);
  assert.match(nav, /el\('details', 'sh-group'\)/);
  assert.match(nav, /el\('summary', 'sh-head'\)/);
  assert.match(nav, /s3-expert-badge/);
  assert.match(nav, /sh-expert-hint/);
  assert.match(css, /\.settings-nav-level\b/);
  assert.match(css, /details\.sh-group\b/);
  assert.match(css, /\.s3-expert-badge\b/);
  // Translations present in all five non-English locales.
  for (const lang of ['es', 'fr', 'de', 'pt-BR', 'it']) {
    const dict = JSON.parse(web(`i18n/${lang}.json`)) as Record<string, string>;
    for (const k of ['Show all settings (Expert)', 'Show everyday settings (Simple)', 'Switch to Expert view', 'Looking for developer or admin settings?']) {
      assert.ok(dict[k] && dict[k] !== k, `${lang}: ${k}`);
    }
  }
});
