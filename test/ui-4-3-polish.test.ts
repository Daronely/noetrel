// 4.3.0 regression checks: holistic UI polish (top bar popovers, What's next centering, quota pills,
// sidebar footer, Settings Home grid, Light/Dark contrast) + open budgets by default & auto-compression.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { DEFAULT_TURN_BUDGETS, HARD_STEP_CAP, turnBudgetFor, turnBudgetSettings } from '../src/budget.ts';
import { MAX_STEPS, MAX_STEPS_CODING } from '../src/chat.ts';
import { DEFAULT_PERSIST } from '../src/persist.ts';
import { ROOT } from './helpers.ts';

const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

test('4.3.0 top bar popovers are outside #v4-strip overflow clipping and #activity-btn uses bell icon', () => {
  const html = read('web/index.html');
  const strip = /<header id="v4-strip"[\s\S]*?<\/header>/.exec(html)?.[0] ?? '';
  assert.ok(strip.length > 0, '#v4-strip exists');
  assert.doesNotMatch(strip, /id="day-tools-pop"/, '#day-tools-pop is outside #v4-strip so overflow:hidden never clips it');
  assert.doesNotMatch(strip, /id="activity-pop"/, '#activity-pop is outside #v4-strip so overflow:hidden never clips it');
  assert.match(html, /id="day-tools-pop"/);
  assert.match(html, /id="activity-pop"/);
  assert.match(strip, /id="activity-btn"[^>]*><i class="ic" data-icon="bell"/, '#activity-btn uses dedicated bell icon');
  assert.match(read('web/icons.js'), /\bbell:\s*'/, 'bell icon is defined in web/icons.js');
});

test('4.3.0 What’s next popover is centered cleanly with floating shadow', () => {
  const css = read('web/keeping-track.css');
  assert.match(css, /\.next-pop\s*\{[^}]*left:\s*50%/);
  assert.match(css, /\.next-pop\s*\{[^}]*transform:\s*translateX\(-50%\)/);
  assert.match(css, /\.next-pop\s*\{[^}]*box-shadow:\s*var\(--shadow-2\)/);
});

test('4.3.0 sidebar footer uses 2-column grid, anchored #profile-menu, and unclipped active bar', () => {
  const html = read('web/index.html');
  const row = /<div class="side-level-row">[\s\S]*?<\/div>\s*<\/div>\s*<div class="side-foot-row">/.exec(html)?.[0] ?? '';
  assert.match(row, /id="profile-menu"/, '#profile-menu is anchored inside .side-level-row');
  const navCss = read('web/main-nav.css');
  assert.match(navCss, /\.side-level-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s*minmax\(0,\s*1fr\)/);
  assert.match(navCss, /\.profile-menu\s*\{[^}]*bottom:\s*calc\(100% \+ 6px\)/);
  assert.match(navCss, /\.ws-switcher\s*\{[^}]*background:\s*var\(--surface-2/);
  assert.match(navCss, /\.ws-sw-btn\[aria-current="page"\]\s*\{[^}]*background:\s*var\(--surface-1/);
  const v4Css = read('web/v4.css');
  assert.match(v4Css, /inset-inline-start:\s*2px;/, 'active sidebar accent bar stays inside scroll container');
});

test('4.3.0 Settings Home uses CSS Grid instead of multi-column and polishes .sh-quick', () => {
  const s3 = read('web/settings3.css');
  assert.match(s3, /#settings \.sh-grid\s*\{[^}]*display:\s*grid/);
  assert.match(s3, /#settings \.sh-quick\s*>/);
});

test('4.3.0 budgets are wide open by default and step ceilings support long jobs', () => {
  assert.equal(DEFAULT_TURN_BUDGETS.coding.on, false, 'coding turn budgets off by default');
  assert.equal(DEFAULT_TURN_BUDGETS.chat.on, false, 'chat turn budgets off by default');
  assert.equal(turnBudgetFor(turnBudgetSettings({}), 'coding'), undefined);
  assert.equal(turnBudgetFor(turnBudgetSettings({}), 'chat'), undefined);
  assert.equal(DEFAULT_PERSIST.goals.usd, 0);
  assert.equal(DEFAULT_PERSIST.loops.dailyUsd, 0);
  assert.ok(MAX_STEPS >= 60);
  assert.ok(MAX_STEPS_CODING >= 250);
  assert.ok(HARD_STEP_CAP >= 500);
});
