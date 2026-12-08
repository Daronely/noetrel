// 4.7.0 Sprint 2: Verify-Before-Done Workspace Gate.
// Auto-detects the fastest static check / test command for a workspace (or uses a custom one)
// and returns a concise pass/fail verification receipt.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runWorkspaceCommand, type TerminalResult } from './project-terminal.ts';

export interface VerifyGateResult extends TerminalResult {
  command: string;
  summary: string;
}

export function detectVerifyCommand(workspaceDir: string): string | null {
  const pkgPath = join(workspaceDir, 'package.json');
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { scripts?: Record<string, string> };
      const scripts = pkg.scripts ?? {};
      if (scripts.typecheck) return 'npm run typecheck';
      if (scripts.test && !/no test specified/i.test(scripts.test)) return 'npm test';
      if (scripts.lint) return 'npm run lint';
    } catch {
      // Fall through.
    }
  }
  if (existsSync(join(workspaceDir, 'Cargo.toml'))) return 'cargo check';
  if (existsSync(join(workspaceDir, 'go.mod'))) return 'go vet ./...';
  if (existsSync(join(workspaceDir, 'pyproject.toml')) || existsSync(join(workspaceDir, 'pytest.ini'))) return 'pytest -q';
  return null;
}

export async function runVerifyGate(workspaceDir: string, customCommand?: string): Promise<VerifyGateResult> {
  const command = (customCommand ?? '').trim() || detectVerifyCommand(workspaceDir) || '';
  if (!command) {
    return {
      ok: false,
      exitCode: null,
      stdout: '',
      stderr: 'No verification command detected for this workspace.',
      durationMs: 0,
      timedOut: false,
      command: '',
      summary: 'No verification command detected.',
    };
  }
  const res = await runWorkspaceCommand(workspaceDir, command, { timeoutMs: 45_000 });
  const summary = res.ok
    ? `Verify passed: \`${command}\` (${res.durationMs}ms)`
    : `Verify failed: \`${command}\` (exit ${res.exitCode ?? '?'}, ${res.durationMs}ms)`;
  return { ...res, command, summary };
}
