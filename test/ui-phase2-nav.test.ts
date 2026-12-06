// UI Overhaul Phase 2 (docs/design/NOETREL_UI_PHASES.md):
// Workspace Profiles, Calm Top Bar Day tools popover, and workspace-aware Phone Bottom Bar with Jump.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { ROOT } from './helpers.ts';
import { navModule } from './web-nav.ts';

const web = (f: string) => readFileSync(join(ROOT, 'web', f), 'utf8');
const html = web('index.html');
const css = web('main-nav.css');
const bbar = web('bottom-bar.js');

async function profilesModule() {
  const nav = await navModule();
  const src = web('profiles.js')
    .replace(/^import \{[^}]*\} from '\.\/naming\.js';$/m, 'const t = (s) => s;')
    .replace(/^import \{[^}]*\} from '\.\/nav\.js';$/m, `const DEFAULT_PINS = ${JSON.stringify(nav.DEFAULT_PINS)}; const setPins = () => {};`)
    .replace(/^import \{[^}]*\} from '\.\/ui-level\.js';$/m, 'const setLevel = async () => ({ level: "simple" });');
  return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
}

test('Phase 2: four Workspace Profiles configure valid pins and Simple/Expert level', async () => {
  const nav = await navModule();
  const mod = await profilesModule();
  assert.deepEqual(mod.WORKSPACE_PROFILES.map((p: { id: string }) => p.id), ['personal', 'creator', 'builder', 'all']);
  for (const p of mod.WORKSPACE_PROFILES) {
    assert.ok(p.level === 'simple' || p.level === 'expert', `${p.id}: valid level`);
    assert.ok(p.pins.length >= 5, `${p.id}: at least 5 pins`);
    for (const d of p.pins) assert.ok(nav.DESTS.includes(d), `${p.id}: ${d} is a real destination`);
  }
  let appliedPins: string[] = [];
  let appliedLevel = '';
  const applied = await mod.applyProfile('creator', {
    setPins: (pins: string[]) => (appliedPins = pins),
    setLevel: async (lvl: string) => (appliedLevel = lvl),
  });
  assert.equal(applied.id, 'creator');
  assert.equal(appliedLevel, 'simple');
  assert.ok(appliedPins.includes('images') && appliedPins.includes('av'), 'Creator Studio pins Image studio and Audio & video');
});

test('Phase 2: Calm Top Bar Day tools popover keeps all original button ids, and phone bottom bar adds Jump + workspace awareness', () => {
  assert.match(html, /id="day-tools-btn"/);
  assert.match(html, /id="day-tools-pop"/);
  for (const id of ['day-capture-btn', 'day-focus-btn', 'day-dnd-btn', 'next-btn', 'day-capture-count']) {
    assert.ok(html.includes(`id="${id}"`), `${id} preserved inside Day tools`);
  }
  assert.match(html, /id="profile-btn"/);
  assert.match(html, /id="profile-menu"/);
  assert.match(html, /id="bb-jump"[^>]*data-bb="jump"/);
  assert.match(bbar, /workspace-page:not\(\[hidden\]\)/);
  assert.match(bbar, /if \(where === 'jump'\)/);
  // main-nav.css remains theme-token-only (no hex colour literals).
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b(?![\w-])/i);
});
