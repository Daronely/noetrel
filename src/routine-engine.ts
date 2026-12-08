// 4.6.0 Phase 3.1: Visual Autonomous Routine & Event Engine.
// Unified templates and spec validation combining cron schedules, webhook events,
// and workspace file watches for 1-click autonomous workflows.

export type RoutineTriggerKind = 'cron' | 'webhook' | 'file-watch';

export interface AutonomousRoutineTemplate {
  id: string;
  name: string;
  triggerKind: RoutineTriggerKind;
  triggerSpec: string;
  prompt: string;
  summary: string;
}

export const AUTONOMOUS_ROUTINE_TEMPLATES: readonly AutonomousRoutineTemplate[] = [
  {
    id: 'morning-triage',
    name: '7 AM Repo & Server Triage',
    triggerKind: 'cron',
    triggerSpec: '0 7 * * *',
    prompt: 'Check open GitHub issues, recent CI failures, and server health, then post a prioritized briefing on Today.',
    summary: 'Daily 7:00 AM briefing across issues, CI, and server status.',
  },
  {
    id: 'pr-security-audit',
    name: 'Webhook PR Security Audit',
    triggerKind: 'webhook',
    triggerSpec: 'github.pull_request.opened',
    prompt: 'Review the incoming pull request diff for security issues, missing tests, and breaking API changes.',
    summary: 'Runs automatically whenever a PR is opened via webhook.',
  },
  {
    id: 'watch-test-guard',
    name: 'Workspace Save Test Guard',
    triggerKind: 'file-watch',
    triggerSpec: 'src/**/*.ts',
    prompt: 'Run the fast unit test suite for changed modules and summarize any regressions.',
    summary: 'Watches source edits and verifies tests stay green.',
  },
  {
    id: 'nightly-deps-check',
    name: 'Nightly Dependency & Build Check',
    triggerKind: 'cron',
    triggerSpec: '0 2 * * *',
    prompt: 'Run typecheck, tests, and dependency audit; open a concise summary if anything regressed.',
    summary: 'Overnight build and security hygiene check at 2:00 AM.',
  },
];

const CRON_5_RE = /^[\d*,/-]+(?:\s+[\d*,/-]+){4}$/;

export function validateRoutineTrigger(kind: RoutineTriggerKind, spec: string): { ok: true } | { ok: false; error: string } {
  const s = spec.trim();
  if (!s) return { ok: false, error: 'Trigger specification is required.' };
  if (kind === 'cron') {
    if (!CRON_5_RE.test(s)) return { ok: false, error: 'Cron expression must have 5 fields (e.g. "0 7 * * *").' };
    return { ok: true };
  }
  if (kind === 'webhook') {
    if (!/^[a-z0-9._-]{2,80}$/i.test(s)) return { ok: false, error: 'Webhook event key must be alphanumeric with dots/dashes.' };
    return { ok: true };
  }
  if (kind === 'file-watch') {
    if (s.includes('..') || s.startsWith('/')) return { ok: false, error: 'File watch glob must stay inside the workspace.' };
    return { ok: true };
  }
  return { ok: false, error: 'Unsupported trigger kind.' };
}
