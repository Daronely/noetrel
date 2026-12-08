// 4.6.0 Phase 2.2: Collapsible Project Terminal — safe, bounded workspace command runner.
// Executes developer commands inside a workspace directory with strict timeout, output cap,
// and guardrails against destructive host-level commands.
import { spawn } from 'node:child_process';

export interface TerminalResult {
  ok: boolean;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  blockedReason?: string;
}

const MAX_OUTPUT_BYTES = 32_768;
const DEFAULT_TIMEOUT_MS = 30_000;

const BLOCKED_PATTERNS: readonly RegExp[] = [
  /\brm\s+-[a-z]*r[a-z]*f\s+\/(?:\s|$)/i,
  /\bmkfs\b/i,
  /\bdd\s+if=.*of=\/dev\//i,
  /:\(\)\s*\{\s*:\|:\s*&\s*\}\s*;/,
  /\bshutdown\b|\breboot\b|\bpoweroff\b/i,
  /\bformat\s+[a-z]:/i,
];

export function checkTerminalCommand(cmd: string): string | null {
  const clean = cmd.trim();
  if (!clean) return 'Command is empty.';
  if (clean.length > 1000) return 'Command is too long (max 1000 characters).';
  for (const re of BLOCKED_PATTERNS) {
    if (re.test(clean)) return 'Command blocked by safety guard.';
  }
  return null;
}

export function runWorkspaceCommand(
  cwd: string,
  command: string,
  opts: { timeoutMs?: number } = {},
): Promise<TerminalResult> {
  const blocked = checkTerminalCommand(command);
  if (blocked) {
    return Promise.resolve({
      ok: false,
      exitCode: null,
      stdout: '',
      stderr: blocked,
      durationMs: 0,
      timedOut: false,
      blockedReason: blocked,
    });
  }
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? DEFAULT_TIMEOUT_MS, 1000), 60_000);
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd,
      shell: true,
      windowsHide: true,
      env: { ...process.env, CI: 'true', NO_COLOR: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const append = (cur: string, chunk: Buffer) =>
      cur.length >= MAX_OUTPUT_BYTES ? cur : (cur + chunk.toString('utf8')).slice(0, MAX_OUTPUT_BYTES);
    child.stdout.on('data', (d: Buffer) => { stdout = append(stdout, d); });
    child.stderr.on('data', (d: Buffer) => { stderr = append(stderr, d); });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      resolve({ ok: false, exitCode: null, stdout, stderr: err.message, durationMs: Date.now() - started, timedOut });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({
        ok: !timedOut && code === 0,
        exitCode: code,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        timedOut,
      });
    });
  });
}
