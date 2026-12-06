// UI Overhaul Phase 4 (docs/design/NOETREL_UI_PHASES.md):
// Contextual inline workspace actions and smart Model Checkup nudge.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const web = (f: string) => readFileSync(join(ROOT, 'web', f), 'utf8');
const html = web('index.html');
const css = web('main-nav.css');

async function ctxModule() {
  const src = web('context-actions.js').replace(/^import \{[^}]*\} from '\.\/naming\.js';$/m, 'const t = (s) => s;');
  return import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
}

test('Phase 4: shouldShowModelCheckupNudge shows only for owners with 2+ models outside demo', async () => {
  const mod = await ctxModule();
  assert.equal(mod.shouldShowModelCheckupNudge({ member: false, demo: false, modelCount: 2 }), true);
  assert.equal(mod.shouldShowModelCheckupNudge({ member: false, demo: false, modelCount: 1 }), false);
  assert.equal(mod.shouldShowModelCheckupNudge({ member: true, demo: false, modelCount: 3 }), false);
  assert.equal(mod.shouldShowModelCheckupNudge({ member: false, demo: true, modelCount: 3 }), false);
  for (const target of mod.CONTEXT_SETTINGS_TARGETS) {
    assert.ok(html.includes(`data-page="${target}"`), `Settings page ${target} exists`);
    assert.ok(html.includes(`data-ctx-settings="${target}"`), `Contextual shortcut for ${target} wired in index.html`);
  }
});

test('Phase 4: inline workspace shortcuts and smart nudge styles are theme-token-only', () => {
  assert.match(html, /id="pp-defaults-btn"[^>]*data-ctx-settings="pj-defaults"/);
  assert.match(html, /id="av-gpu-btn"[^>]*data-ctx-settings="models-gpu"/);
  assert.match(html, /id="chat-model-btn"[^>]*data-ctx-settings="models-default"/);
  assert.match(html, /id="ctx-checkup-nudge"/);
  assert.match(html, /id="ctx-checkup-go"[^>]*data-ctx-settings="models-mytests"/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b(?![\w-])/i);
});
