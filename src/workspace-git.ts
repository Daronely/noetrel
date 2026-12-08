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

const MAX_DIFF_BYTES = 64 * 1024;

/** 4.5.2: Returns unified git diff for the workspace (or one relative file), capped at 64 KB. */
export function readWorkspaceDiff(dir: string, file?: string): string {
  if (!dir || !existsSync(join(dir, '.git'))) return '';
  const args = ['diff', '--no-color'];
  const cleanFile = String(file ?? '').trim();
  if (cleanFile && !cleanFile.startsWith('-') && !cleanFile.includes('..') && !cleanFile.startsWith('/')) {
    args.push('--', cleanFile);
  }
  try {
    const out = execFileSync('git', args, { cwd: dir, timeout: TIMEOUT_MS, encoding: 'utf8', maxBuffer: MAX_DIFF_BYTES * 2, stdio: ['ignore', 'pipe', 'ignore'] });
    return out.length > MAX_DIFF_BYTES ? `${out.slice(0, MAX_DIFF_BYTES)}\n…(diff truncated)` : out;
  } catch {
    return '';
  }
}

/** 4.5.2: Fast fuzzy-filtered workspace file list for `@file` composer autocomplete. */
export function listWorkspaceFiles(dir: string, query = '', limit = 30): string[] {
  if (!dir || !existsSync(dir)) return [];
  let files: string[] = [];
  if (existsSync(join(dir, '.git'))) {
    try {
      const raw = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: dir, timeout: TIMEOUT_MS, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
      files = raw.split(/\r?\n/).filter(Boolean);
    } catch {
      files = [];
    }
  }
  const q = String(query ?? '').trim().toLowerCase();
  const filtered = q ? files.filter((f) => f.toLowerCase().includes(q)) : files;
  return filtered.slice(0, Math.max(1, Math.min(limit, 100)));
}
