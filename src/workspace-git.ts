// 4.5.0: Lightweight live git status snapshot for coding workspaces so Sara immediately sees
// the active branch and any manual edits made in VS Code without re-scanning the repository.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export interface WorkspaceGitState {
  branch: string;
  dirty: string[];
  truncated: boolean;
}

const TIMEOUT_MS = 1500;
const MAX_FILES = 25;

/** Returns the current git branch and up to 25 dirty file entries, or undefined if not a git repo. */
export function readWorkspaceGit(dir: string): WorkspaceGitState | undefined {
  if (!dir || !existsSync(join(dir, '.git'))) return undefined;
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, timeout: TIMEOUT_MS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!branch) return undefined;
    const raw = execFileSync('git', ['status', '--short'], { cwd: dir, timeout: TIMEOUT_MS, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const lines = raw.split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean);
    return { branch, dirty: lines.slice(0, MAX_FILES), truncated: lines.length > MAX_FILES };
  } catch {
    return undefined;
  }
}

/** One concise prompt block for coding turns (empty string when clean or not a git repo). */
export function formatWorkspaceGitNote(state: WorkspaceGitState | undefined): string {
  if (!state) return '';
  if (!state.dirty.length) return `Workspace git branch: ${state.branch} (clean).`;
  const more = state.truncated ? `\n…and more modified files.` : '';
  return `Workspace git branch: ${state.branch}. Local edits in progress:\n${state.dirty.join('\n')}${more}`;
}
