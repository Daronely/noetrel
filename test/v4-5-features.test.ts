// 4.5.0 feature tests: 1-click theme toggle, Artifact Preview pane, Ticker Ask-Sara,
// durable turn checkpoints, model performance scorecard, workspace git awareness,
// quota soft targets, visual routine builder, and fleet CLI.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { buildModelScorecard } from '../src/model-scorecard.ts';
import { clearTurnCheckpoint, getTurnCheckpoint, listTurnCheckpoints, saveTurnCheckpoint } from '../src/turn-checkpoints.ts';
import { formatWorkspaceGitNote, readWorkspaceGit } from '../src/workspace-git.ts';
import { ROOT } from './helpers.ts';

const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

test('4.5.0 top bar includes 1-click theme toggle and Artifact Preview pane markup', () => {
  const html = read('web/index.html');
  assert.match(html, /id="v4-theme"/, '1-click theme toggle in #v4-strip');
  assert.match(html, /id="artifact-pane"/, 'Artifact Preview pane exists');
  assert.match(html, /id="art-frame"[^>]*sandbox="allow-scripts"/, 'sandboxed iframe preview');
  const md = read('web/markdown.js');
  assert.match(md, /sara:preview-artifact/, 'code blocks dispatch preview event');
  const tk = read('web/tickers.js');
  assert.match(tk, /askAboutTicker/, 'ticker popovers offer Ask about this');
});

test('4.5.0 durable turn checkpoints persist, update, list, and clear cleanly', () => {
  const db = new DatabaseSync(':memory:');
  const saved = saveTurnCheckpoint(db, {
    conversationId: 'conv-45',
    step: 12,
    maxSteps: 250,
    receiptsCount: 11,
    lastTool: 'edit_file',
    summary: 'Updating web/app.js',
  });
  assert.equal(saved.step, 12);
  const got = getTurnCheckpoint(db, 'conv-45');
  assert.equal(got?.lastTool, 'edit_file');
  assert.equal(got?.receiptsCount, 11);
  saveTurnCheckpoint(db, {
    conversationId: 'conv-45',
    step: 24,
    maxSteps: 250,
    receiptsCount: 23,
    lastTool: 'shell',
    summary: 'Running tests',
  });
  assert.equal(getTurnCheckpoint(db, 'conv-45')?.step, 24);
  assert.equal(listTurnCheckpoints(db).length, 1);
  clearTurnCheckpoint(db, 'conv-45');
  assert.equal(getTurnCheckpoint(db, 'conv-45'), undefined);
});

test('4.5.0 model scorecard aggregates success rate and latency from runs table', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE runs (id INTEGER PRIMARY KEY AUTOINCREMENT, policy TEXT, status TEXT, started_at TEXT, ended_at TEXT)`);
  const now = Date.now();
  const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();
  const ins = db.prepare('INSERT INTO runs (policy, status, started_at, ended_at) VALUES (?, ?, ?, ?)');
  ins.run(JSON.stringify({ model: 'ollama/qwen3-coder' }), 'ok', iso(-10_000), iso(-8_000));
  ins.run(JSON.stringify({ model: 'ollama/qwen3-coder' }), 'ok', iso(-7_000), iso(-3_000));
  ins.run(JSON.stringify({ model: 'ollama/qwen3-coder' }), 'error', iso(-2_000), iso(-1_000));
  ins.run(JSON.stringify({ model: 'anthropic/claude' }), 'done', iso(-5_000), iso(-4_000));
  const scores = buildModelScorecard(db, 30, now);
  assert.equal(scores.length, 2);
  assert.equal(scores[0].model, 'ollama/qwen3-coder');
  assert.equal(scores[0].turns, 3);
  assert.equal(scores[0].ok, 2);
  assert.equal(scores[0].errors, 1);
  assert.equal(scores[0].successRate, 67);
  assert.equal(scores[0].avgMs, 2333);
  assert.equal(scores[1].model, 'anthropic/claude');
  assert.equal(scores[1].successRate, 100);
});

test('4.5.0 live workspace git awareness reads repo state and formats concise note', () => {
  const st = readWorkspaceGit(ROOT);
  assert.ok(st && st.branch.length > 0, 'reads current git branch');
  const cleanNote = formatWorkspaceGitNote({ branch: 'main', dirty: [], truncated: false });
  assert.match(cleanNote, /Workspace git branch: main \(clean\)/);
  const dirtyNote = formatWorkspaceGitNote({ branch: 'feat/x', dirty: [' M src/app.ts'], truncated: true });
  assert.match(dirtyNote, /Local edits in progress/);
  assert.match(dirtyNote, /src\/app\.ts/);
  assert.match(dirtyNote, /more modified files/);
});

test('4.5.0 fleet CLI supports status and update subcommands', () => {
  const cli = read('deploy/sara');
  assert.match(cli, /^\s*fleet\)/m);
  assert.match(cli, /Updating fleet instance:/);
});
