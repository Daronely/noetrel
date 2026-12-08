import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { nextFailoverModel, rankModelsForRole } from '../src/scorecard-route.ts';
import { createWorkspaceWorktree, listWorkspaceWorktrees, revertWorkspaceFile } from '../src/workspace-git.ts';

describe('4.6.0 Phase 1 — Coder Velocity & Safe Ops', () => {
  it('wires optional pre-update backup checkbox and CLI --no-backup support', () => {
    const html = readFileSync('web/index.html', 'utf8');
    const cli = readFileSync('deploy/sara', 'utf8');
    const updates = readFileSync('src/updates.ts', 'utf8');
    assert.ok(html.includes('id="up-backup"'));
    assert.ok(cli.includes('--no-backup'));
    assert.ok(cli.includes('update-nobackup'));
    assert.ok(updates.includes('update-nobackup'));
  });

  it('ranks models by scorecard reliability/speed and computes clean failover order', () => {
    const scorecard = [
      { model: 'fast-flaky', turns: 20, ok: 12, errors: 8, successRate: 60, avgMs: 900 },
      { model: 'steady-coder', turns: 25, ok: 25, errors: 0, successRate: 99, avgMs: 5000 },
      { model: 'quick-solid', turns: 15, ok: 13, errors: 2, successRate: 88, avgMs: 1200 },
    ];
    const forCoding = rankModelsForRole(scorecard, ['fast-flaky', 'steady-coder', 'quick-solid', 'brand-new'], 'coding');
    assert.equal(forCoding[0]!.model, 'steady-coder');
    assert.equal(forCoding.at(-1)!.model, 'fast-flaky');

    const forQuick = rankModelsForRole(scorecard, ['fast-flaky', 'steady-coder', 'quick-solid'], 'quick');
    assert.equal(forQuick[0]!.model, 'quick-solid');

    assert.equal(nextFailoverModel(forCoding, ['steady-coder']), 'quick-solid');
    assert.equal(nextFailoverModel(forCoding, ['steady-coder', 'quick-solid', 'brand-new', 'fast-flaky']), null);
  });

  it('reverts a single modified file and creates/lists isolated git worktrees safely', () => {
    const dir = mkdtempSync(join(tmpdir(), 'noetrel-git-46-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: dir });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
      execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
      writeFileSync(join(dir, 'app.txt'), 'original\n');
      execFileSync('git', ['add', 'app.txt'], { cwd: dir });
      execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir });

      // Unsafe paths rejected
      assert.equal(revertWorkspaceFile(dir, '../evil.txt'), false);
      assert.equal(revertWorkspaceFile(dir, '-f'), false);
      assert.equal(revertWorkspaceFile(dir, '/etc/passwd'), false);

      // Valid file reverted cleanly
      writeFileSync(join(dir, 'app.txt'), 'modified\n');
      assert.equal(revertWorkspaceFile(dir, 'app.txt'), true);
      assert.equal(readFileSync(join(dir, 'app.txt'), 'utf8').trim(), 'original');

      // Isolated worktree branch creation & listing
      const wt = createWorkspaceWorktree(dir, 'Fix Auth Flow');
      assert.equal(wt.ok, true);
      if (wt.ok) assert.equal(wt.branch, 'noetrel/fix-auth-flow');
      const wts = listWorkspaceWorktrees(dir);
      assert.ok(wts.some((w) => w.branch === 'noetrel/fix-auth-flow'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
