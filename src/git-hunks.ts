// 4.7.0 Sprint 3: Interactive Diff Hunk Summary, Per-File Staging & 1-Click PR Helper.
import { execFileSync } from 'node:child_process';

export interface DiffFileSummary {
  file: string;
  additions: number;
  deletions: number;
  hunks: number;
}

const SAFE_REL = (p: string) => Boolean(p && !p.startsWith('/') && !p.startsWith('-') && !p.includes('..') && !p.includes('\0'));

/** Parses a unified git diff into per-file addition/deletion/hunk statistics. */
export function parseDiffFiles(rawDiff: string): DiffFileSummary[] {
  const out: DiffFileSummary[] = [];
  let cur: DiffFileSummary | null = null;
  for (const line of String(rawDiff ?? '').split('\n')) {
    const hdr = /^diff --git a\/(.+?) b\/(.+)$/.exec(line);
    if (hdr) {
      cur = { file: hdr[2]!, additions: 0, deletions: 0, hunks: 0 };
      out.push(cur);
      continue;
    }
    if (!cur) continue;
    if (line.startsWith('@@')) cur.hunks++;
    else if (line.startsWith('+') && !line.startsWith('+++')) cur.additions++;
    else if (line.startsWith('-') && !line.startsWith('---')) cur.deletions++;
  }
  return out;
}

/** Stages or unstages a single workspace file safely (no shell). */
export function stageWorkspaceFile(workspaceDir: string, relFile: string, stage = true): boolean {
  const clean = relFile.trim().replace(/\\/g, '/');
  if (!SAFE_REL(clean)) return false;
  try {
    const args = stage ? ['add', '--', clean] : ['reset', 'HEAD', '--', clean];
    execFileSync('git', args, { cwd: workspaceDir, timeout: 4000, windowsHide: true, stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Drafts a clean PR title and markdown summary from the current workspace branch and diff. */
export function draftPullRequestInfo(workspaceDir: string): { branch: string; title: string; body: string } | null {
  try {
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: workspaceDir, encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
    const stat = execFileSync('git', ['diff', '--stat'], { cwd: workspaceDir, encoding: 'utf8', timeout: 3000, windowsHide: true }).trim();
    const title = branch.replace(/^noetrel\//, '').replace(/[-_]+/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
    const body = `## Summary\n\nBranch: \`${branch}\`\n\n\`\`\`\n${stat || '(no unstaged diff)'}\n\`\`\`\n`;
    return { branch, title: title || 'Update workspace', body };
  } catch {
    return null;
  }
}
