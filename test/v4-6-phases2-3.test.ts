import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { clearMissionRuns, listMissionRuns, pauseMissionRun, steerMissionRun, upsertMissionRun } from '../src/mission-control.ts';
import { checkTerminalCommand, runWorkspaceCommand } from '../src/project-terminal.ts';
import { analyzeHtmlForErrors, validateLocalVerifyUrl } from '../src/visual-verify.ts';
import { appendProjectMemoryRule, buildSkillDraft, readProjectMemory } from '../src/project-memory.ts';
import { AUTONOMOUS_ROUTINE_TEMPLATES, validateRoutineTrigger } from '../src/routine-engine.ts';
import { buildDisposableSandboxArgv, detectProjectSandbox } from '../src/project-sandbox.ts';
import { formatMobileApprovalPayload, normalizeVoiceCodeCommand } from '../src/mobile-approve.ts';
import { scoreCodingEval } from '../src/coding-eval.ts';

describe('4.6.0 Phase 2 — Mission Control, Terminal, Visual Verify & Project Memory', () => {
  it('tracks live multi-agent mission runs with pause and steer controls', () => {
    clearMissionRuns();
    upsertMissionRun({ id: 'run-1', title: 'Refactor auth', role: 'coder', step: 2, currentTool: 'edit_file' });
    const paused = pauseMissionRun('run-1');
    assert.equal(paused?.status, 'paused');
    const steered = steerMissionRun('run-1', 'Keep JWT expiry at 15m');
    assert.equal(steered?.status, 'running');
    assert.deepEqual(steered?.steeringNotes, ['Keep JWT expiry at 15m']);
    const list = listMissionRuns();
    assert.equal(list.length, 1);
    assert.equal(list[0]!.role, 'coder');
  });

  it('guards dangerous terminal commands and executes safe workspace commands', async () => {
    assert.ok(checkTerminalCommand('rm -rf /'));
    assert.ok(checkTerminalCommand('shutdown -h now'));
    assert.equal(checkTerminalCommand('node -v'), null);
    const dir = mkdtempSync(join(tmpdir(), 'noetrel-term-46-'));
    try {
      const res = await runWorkspaceCommand(dir, 'node -e "console.log(40+2)"');
      assert.equal(res.ok, true);
      assert.equal(res.stdout.trim(), '42');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('enforces loopback-only visual verification and detects UI error markers', () => {
    assert.equal(validateLocalVerifyUrl('https://evil.example.com').ok, false);
    assert.equal(validateLocalVerifyUrl('http://127.0.0.1:5173/app').ok, true);
    const clean = analyzeHtmlForErrors('<html><head><title>Noetrel</title></head><body><h1>Ready</h1></body></html>');
    assert.equal(clean.title, 'Noetrel');
    assert.deepEqual(clean.errors, []);
    const broken = analyzeHtmlForErrors('<html><title>Err</title><body>Unhandled Runtime Error: TypeError: x is undefined</body></html>');
    assert.ok(broken.errors.length >= 2);
  });

  it('persists per-project NOETREL.md conventions and builds reusable skill drafts', () => {
    const dir = mkdtempSync(join(tmpdir(), 'noetrel-mem-46-'));
    try {
      assert.equal(readProjectMemory(dir), '');
      appendProjectMemoryRule(dir, 'Always run npm run typecheck before committing.');
      const saved = readProjectMemory(dir);
      assert.ok(saved.includes('Always run npm run typecheck before committing.'));
      const draft = buildSkillDraft('Release Checklist', '1. Typecheck\n2. Run tests');
      assert.equal(draft.slug, 'release-checklist');
      assert.ok(draft.markdown.includes('name: release-checklist'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('4.6.0 Phase 3 — Routines, Container Sandboxes, Mobile Approvals & Coding Eval', () => {
  it('validates cron, webhook, and file-watch routine triggers', () => {
    assert.ok(AUTONOMOUS_ROUTINE_TEMPLATES.length >= 4);
    assert.equal(validateRoutineTrigger('cron', '0 7 * * *').ok, true);
    assert.equal(validateRoutineTrigger('cron', 'bad cron').ok, false);
    assert.equal(validateRoutineTrigger('webhook', 'github.pull_request.opened').ok, true);
    assert.equal(validateRoutineTrigger('file-watch', '../etc/passwd').ok, false);
  });

  it('auto-detects Dockerfile / devcontainer and builds shell-free disposable sandbox argv', () => {
    const dir = mkdtempSync(join(tmpdir(), 'noetrel-sb-46-'));
    try {
      mkdirSync(join(dir, '.devcontainer'), { recursive: true });
      writeFileSync(join(dir, '.devcontainer', 'devcontainer.json'), JSON.stringify({ image: 'node:22-bookworm' }));
      const spec = detectProjectSandbox(dir);
      assert.equal(spec.detected, true);
      assert.equal(spec.source, 'devcontainer');
      assert.equal(spec.image, 'node:22-bookworm');
      const argv = buildDisposableSandboxArgv('podman', dir, spec, 'npm test');
      assert.equal(argv[0], 'podman');
      assert.ok(argv.includes('--cap-drop=ALL'));
      assert.ok(argv.includes('--network=none'));
      assert.equal(argv.at(-1), 'npm test');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('formats mobile push approval payloads and normalizes voice-to-code commands', () => {
    const p = formatMobileApprovalPayload({
      baseUrl: 'https://noetrel.example/',
      approvalId: 'apr-42',
      toolName: 'exec',
      summary: 'Run database migration',
      risky: true,
    });
    assert.equal(p.priority, 'high');
    assert.equal(p.approveUrl, 'https://noetrel.example/api/approvals/apr-42/approve');
    assert.equal(normalizeVoiceCodeCommand('slash test'), '/test');
    assert.equal(normalizeVoiceCodeCommand('slash fix check at file server dot ts'), '/fix check @server.ts');
  });

  it('scores reproducible local coding eval tasks deterministically', () => {
    const summary = scoreCodingEval({
      'ts-safe-parse': 'function safeJsonParse<T>(raw: string, fallback: T): T { try { return JSON.parse(raw); } catch { return fallback; } }',
      'path-traversal-guard': 'const isSafeRelPath = (p: string) => !p.includes("..") && !p.startsWith("/");',
      'debounce-fn': 'function debounce(fn, ms){ let t; return (...a)=>{ clearTimeout(t); t=setTimeout(()=>fn(...a), ms); }; }',
      'sql-param-query': 'db.prepare("SELECT * FROM items WHERE id = ?").get(id);',
    });
    assert.equal(summary.passed, summary.total);
    assert.equal(summary.score, 100);
  });
});
