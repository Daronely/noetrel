// UI Overhaul Phase 3 (docs/design/NOETREL_UI_PHASES.md):
// Unified Studio & Work workspace switchers and Live Activity & Approvals popover.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const web = (f: string) => readFileSync(join(ROOT, 'web', f), 'utf8');
const html = web('index.html');
const css = web('main-nav.css');

async function activityModule() {
  const src = web('activity-tray.js')
    .replace(/^import \{[^}]*\} from '\.\/naming\.js';$/m, 'const t = (s) => s;')
    .replace(/^import \{[^}]*\} from '\.\/track-kit\.js';$/m, 'const api = async () => ({}); const el = () => ({});');
  return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
}

test('Phase 3: summarizeActivity counts waiting approvals and active jobs/overnight/GPU runs', async () => {
  const mod = await activityModule();
  const empty = mod.summarizeActivity({});
  assert.equal(empty.badgeCount, 0);
  assert.deepEqual(empty.approvals, []);
  assert.deepEqual(empty.running, []);

  const summary = mod.summarizeActivity({
    approvals: [{ id: 'a1', summary: 'Run tests', phoneOk: true }],
    jobs: [{ label: 'Build', status: 'running' }, { label: 'Old', status: 'ok' }],
    overnight: [{ title: 'Nightly refactor', status: 'waiting' }, { title: 'Done', status: 'done' }],
    gpu: [{ label: 'Portrait render', state: 'queued' }, { label: 'Finished', state: 'done' }],
  });
  assert.equal(summary.approvals.length, 1);
  assert.equal(summary.running.length, 3);
  assert.equal(summary.badgeCount, 4);
  for (const [k, sel] of Object.entries(mod.WORKSPACE_SWITCH_TARGETS)) {
    assert.ok(html.includes(`id="${(sel as string).slice(1)}"`), `${k} target ${sel} exists in index.html`);
  }
});

test('Phase 3: Studio and Work headers have switchers and top bar has Live Activity & Approvals tray', () => {
  assert.match(html, /aria-label="Studio switcher"/);
  assert.match(html, /aria-label="Work switcher"/);
  for (const target of ['images', 'av', 'create', 'desk', 'runs', 'planner']) {
    assert.match(html, new RegExp(`data-ws-switch="${target}"`), target);
  }
  assert.match(html, /id="activity-btn"[^>]*data-owner-only/);
  assert.match(html, /id="activity-pop"/);
  assert.match(html, /id="activity-open-runs"/);
  assert.match(css, /\.ws-switcher\b/);
  assert.match(css, /\.activity-pop\b/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b(?![\w-])/i);
});
