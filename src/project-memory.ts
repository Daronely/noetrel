// 4.6.0 Phase 2.4: Self-Learning Project Memory (NOETREL.md) & "Save as Skill" draft builder.
// Persists per-project build/test conventions and corrections in <workspace>/NOETREL.md
// so every coding turn automatically inherits repo-specific lessons.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const PROJECT_MEMORY_FILE = 'NOETREL.md';
const MAX_MEMORY_BYTES = 24_000;

export function readProjectMemory(workspaceDir: string): string {
  const path = join(workspaceDir, PROJECT_MEMORY_FILE);
  if (!existsSync(path)) return '';
  try {
    return readFileSync(path, 'utf8').slice(0, MAX_MEMORY_BYTES);
  } catch {
    return '';
  }
}

export function writeProjectMemory(workspaceDir: string, content: string): string {
  const clean = content.replace(/\r\n/g, '\n').slice(0, MAX_MEMORY_BYTES);
  const path = join(workspaceDir, PROJECT_MEMORY_FILE);
  writeFileSync(path, clean, 'utf8');
  return clean;
}

export function appendProjectMemoryRule(workspaceDir: string, rule: string): string {
  const cleanRule = rule.trim().replace(/\r?\n+/g, ' ').slice(0, 400);
  if (!cleanRule) return readProjectMemory(workspaceDir);
  const existing = readProjectMemory(workspaceDir);
  const header = existing.trim() ? existing.trimEnd() : `# Project Memory (${PROJECT_MEMORY_FILE})\n\nConventions and lessons learned for this repository:`;
  const next = `${header}\n- ${cleanRule}\n`;
  return writeProjectMemory(workspaceDir, next);
}

/** Builds a clean reusable skill markdown draft from a chat workflow snippet. */
export function buildSkillDraft(name: string, steps: string): { slug: string; markdown: string } {
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'custom-skill';
  const body = steps.trim().slice(0, 4000);
  const markdown = `---\nname: ${slug}\ndescription: Saved workflow skill (${name.trim().slice(0, 80)})\n---\n\n# ${name.trim().slice(0, 80)}\n\n${body}\n`;
  return { slug, markdown };
}
