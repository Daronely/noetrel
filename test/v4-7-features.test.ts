import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heuristicNextAsk, nextAskBlocked } from '../src/next-ask.ts';
import { alwaysRespondInChannel, cleanServers } from '../src/bridges/discord-servers.ts';
import { DEFAULT_DISCORD } from '../src/bridges/discord.ts';
import { buildRepoMap } from '../src/repo-map.ts';
import { detectVerifyCommand, runVerifyGate } from '../src/verify-gate.ts';
import { computeContextBreakdown } from '../src/context-meter.ts';
import { buildJobProgressDigest, compactToolHistory, pickMidRunFailover } from '../src/long-run-guard.ts';
import { draftPullRequestInfo, parseDiffFiles, stageWorkspaceFile } from '../src/git-hunks.ts';

describe('Noetrel 4.7.0 — Predictive Response, Discord Personality Mode, Coding Accuracy & Long-Run Mastery', () => {
  it('allows Predictive Response in mode=on even without a trailing question mark and provides heuristic fallback', () => {
    const conv = { id: 'c1', title: 'Chat', createdAt: '', updatedAt: '' } as never;
    const msgs = [
      { id: 1, role: 'user', content: 'Explain how SQLite WAL works', createdAt: '' },
      { id: 2, role: 'assistant', content: 'WAL mode appends writes to a separate log file so readers never block writers.', createdAt: '' },
    ] as never;
    assert.equal(nextAskBlocked({ mode: 'on', paid: true }, conv, msgs), undefined);
    assert.equal(nextAskBlocked({ mode: 'projects', paid: true }, conv, msgs), 'not-a-project');
    assert.equal(heuristicNextAsk('Want me to run the test suite now?'), 'Yes, run the tests');
    assert.ok(heuristicNextAsk('WAL mode appends writes to a separate log file.'));
  });

  it('scopes Discord Always Respond Personality Mode per server and per channel while respecting skip lists', () => {
    const servers = cleanServers([
      {
        id: '111111111111111111',
        name: 'Dev Guild',
        alwaysRespond: true,
        alwaysRespondChannelIds: ['222222222222222222'],
        skipChannelIds: ['333333333333333333'],
      },
      {
        id: '444444444444444444',
        name: 'Open Guild',
        alwaysRespond: true,
        skipChannelIds: ['555555555555555555'],
      },
    ]);
    assert.equal(servers.length, 2);
    const cfg = { ...DEFAULT_DISCORD, enabled: true, allowServers: true, servers };
    assert.equal(alwaysRespondInChannel(cfg, '111111111111111111', '222222222222222222'), true);
    assert.equal(alwaysRespondInChannel(cfg, '111111111111111111', '999999999999999999'), false);
    assert.equal(alwaysRespondInChannel(cfg, '111111111111111111', '333333333333333333'), false);
    // Threads inherit their parent channel's Always Respond setting
    assert.equal(alwaysRespondInChannel(cfg, '111111111111111111', '888888888888888888', '222222222222222222'), true);
    // Server-wide Always Respond respects skipChannelIds
    assert.equal(alwaysRespondInChannel(cfg, '444444444444444444', '666666666666666666'), true);
    assert.equal(alwaysRespondInChannel(cfg, '444444444444444444', '555555555555555555'), false);
  });

  it('builds a compact exported symbol repo map and detects workspace verify commands', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'noetrel-47-repo-'));
    try {
      mkdirSync(join(dir, 'src'), { recursive: true });
      writeFileSync(join(dir, 'src', 'auth.ts'), 'export interface Session {}\nexport async function verifyToken() {}\n');
      writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'demo', scripts: { typecheck: 'node -e "process.exit(0)"' } }));
      const map = buildRepoMap(dir);
      assert.equal(map.filesScanned, 1);
      assert.ok(map.summary.includes('src/auth.ts: Session, verifyToken') || map.summary.includes('verifyToken'));
      assert.equal(detectVerifyCommand(dir), 'npm run typecheck');
      const gate = await runVerifyGate(dir);
      assert.equal(gate.ok, true);
      assert.ok(gate.summary.includes('Verify passed'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('computes context window breakdown, compacts old tool history, and picks mid-run failover', () => {
    const meter = computeContextBreakdown({ systemChars: 4000, projectMemoryChars: 2000, repoMapChars: 2000, historyChars: 200_000, toolOutputChars: 180_000, windowTokens: 128_000 });
    assert.equal(meter.recommendCompact, true);
    assert.ok(meter.percentUsed >= 72);

    const longOut = 'x'.repeat(800);
    const msgs = [
      { role: 'tool', content: longOut, toolName: 'shell' },
      { role: 'assistant', content: 'step 1' },
      { role: 'tool', content: longOut, toolName: 'read_file' },
      { role: 'assistant', content: 'step 2' },
    ];
    const compacted = compactToolHistory(msgs, 2, 200);
    assert.equal(compacted.compactedCount, 1);
    assert.ok(compacted.savedChars > 400);
    assert.ok(compacted.messages[0]!.content.startsWith('[Compacted shell output'));
    assert.equal(compacted.messages[2]!.content.length, 800);

    const failover = pickMidRunFailover(
      [
        { model: 'primary', turns: 10, ok: 10, errors: 0, successRate: 100, avgMs: 2000 },
        { model: 'backup-solid', turns: 10, ok: 9, errors: 1, successRate: 90, avgMs: 3000 },
      ],
      ['primary', 'backup-solid'],
      ['primary'],
      'coding',
    );
    assert.equal(failover, 'backup-solid');
    assert.ok(buildJobProgressDigest({ title: 'Overnight refactor', step: 14, filesTouched: 6, elapsedSec: 420, lastTool: 'edit_file' }).includes('step 14'));
  });

  it('parses unified diff file stats, stages single files safely, and drafts PR info', () => {
    const parsed = parseDiffFiles('diff --git a/src/a.ts b/src/a.ts\n@@ -1,2 +1,3 @@\n+const x = 1;\n-const y = 2;\n+const z = 3;\n');
    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0], { file: 'src/a.ts', additions: 2, deletions: 1, hunks: 1 });

    const dir = mkdtempSync(join(tmpdir(), 'noetrel-47-git-'));
    try {
      execFileSync('git', ['init', '-q'], { cwd: dir });
      execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
      execFileSync('git', ['config', 'user.name', 'Test'], { cwd: dir });
      writeFileSync(join(dir, 'index.ts'), 'export const a = 1;\n');
      execFileSync('git', ['add', 'index.ts'], { cwd: dir });
      execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
      writeFileSync(join(dir, 'index.ts'), 'export const a = 2;\n');
      assert.equal(stageWorkspaceFile(dir, '../escape.ts'), false);
      assert.equal(stageWorkspaceFile(dir, 'index.ts', true), true);
      const pr = draftPullRequestInfo(dir);
      assert.ok(pr && pr.title.length > 0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
