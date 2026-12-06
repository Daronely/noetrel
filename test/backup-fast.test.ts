// Fast pre-update backups: skip mcp/<name>/.cache & .npm, skip workspaces/ when excluded, prune stale .partial files.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createBackup, inspectBackup, pruneStalePartials } from '../src/backup.ts';
import { tempDir } from './helpers.ts';

test('backup skips rebuildable mcp/<name> caches (.cache, .npm, node_modules) and workspaces when includeWorkspaces=false', (t) => {
  const { dir, cleanup } = tempDir();
  t.after(cleanup);
  mkdirSync(join(dir, 'mcp', 'playwright', '.cache', 'ms-playwright'), { recursive: true });
  mkdirSync(join(dir, 'mcp', 'playwright', '.npm', '_cacache'), { recursive: true });
  mkdirSync(join(dir, 'workspaces', 'big'), { recursive: true });
  mkdirSync(join(dir, 'companions', 'c1', 'workspaces', 'sub'), { recursive: true });
  writeFileSync(join(dir, 'settings.json'), '{"ok":true}');
  writeFileSync(join(dir, 'mcp-pins.json'), '{"playwright":true}');
  writeFileSync(join(dir, 'mcp', 'playwright', '.cache', 'ms-playwright', 'chromium.bin'), Buffer.alloc(4096, 1));
  writeFileSync(join(dir, 'mcp', 'playwright', '.npm', '_cacache', 'pkg.tgz'), Buffer.alloc(4096, 2));
  writeFileSync(join(dir, 'workspaces', 'big', 'file.txt'), 'workspace data');
  writeFileSync(join(dir, 'companions', 'c1', 'workspaces', 'sub', 'a.txt'), 'companion workspace');

  const out = join(dir, 'backups', 'quick.tar.gz');
  createBackup(dir, out, { saraVersion: '4.2.0', includeWorkspaces: false });
  const { entries } = inspectBackup(out);
  const paths = entries.map((e) => e.path);

  assert.ok(paths.includes('settings.json'), 'settings kept');
  assert.ok(paths.includes('mcp-pins.json'), 'mcp config kept');
  assert.ok(!paths.some((p) => p.includes('.cache') || p.includes('.npm')), 'mcp rebuildable caches excluded');
  assert.ok(!paths.some((p) => p.includes('workspaces/')), 'owner and companion workspaces excluded');
});

test('pruneStalePartials removes old .tar.gz.partial files and keeps fresh partials and completed backups', (t) => {
  const { dir, cleanup } = tempDir();
  t.after(cleanup);
  const oldPartial = join(dir, 'old.tar.gz.partial');
  const freshPartial = join(dir, 'fresh.tar.gz.partial');
  const doneBackup = join(dir, 'done.tar.gz');
  writeFileSync(oldPartial, 'stale');
  writeFileSync(freshPartial, 'active');
  writeFileSync(doneBackup, 'complete');
  const twoHoursAgo = new Date(Date.now() - 2 * 3_600_000);
  utimesSync(oldPartial, twoHoursAgo, twoHoursAgo);

  const removed = pruneStalePartials(dir, 3_600_000);
  assert.equal(removed, 1);
  assert.equal(existsSync(oldPartial), false);
  assert.equal(existsSync(freshPartial), true);
  assert.equal(existsSync(doneBackup), true);
});
