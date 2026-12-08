// 4.5.0: Visual Routine Builder presets & spec builder (When -> What -> Where) so users can
// create common recurring automations without writing cron expressions or raw prompts.

export const ROUTINE_SCHEDULES = [
  { id: 'morning', label: 'Every morning (7:30 AM)', cron: '30 7 * * *' },
  { id: 'weekdays', label: 'Weekdays (8:00 AM)', cron: '0 8 * * 1-5' },
  { id: 'evening', label: 'Every evening (6:00 PM)', cron: '0 18 * * *' },
  { id: 'nightly', label: 'Every night (2:00 AM)', cron: '0 2 * * *' },
  { id: 'weekly', label: 'Sunday evening (7:00 PM)', cron: '0 19 * * 0' },
];

export const ROUTINE_TEMPLATES = [
  {
    id: 'briefing',
    title: 'Morning briefing',
    schedule: 'morning',
    prompt: 'Give me a concise morning briefing: today’s calendar, weather, urgent emails, and top 3 priorities.',
  },
  {
    id: 'markets',
    title: 'Market & news digest',
    schedule: 'weekdays',
    prompt: 'Summarize today’s top market movers, my watchlist, and the 5 most important tech/world headlines.',
  },
  {
    id: 'nightly-tests',
    title: 'Nightly build & test check',
    schedule: 'nightly',
    prompt: 'Check the active project repository for uncommitted work, run the test suite, and leave a short morning report.',
  },
  {
    id: 'weekly-review',
    title: 'Weekly review',
    schedule: 'weekly',
    prompt: 'Review what we accomplished this week, open to-dos, and suggest the top 3 priorities for next week.',
  },
  {
    id: 'morning-triage',
    title: '7 AM Repo & Server Triage',
    schedule: 'morning',
    triggerKind: 'cron',
    prompt: 'Check open GitHub issues, recent CI failures, and server health, then post a prioritized briefing on Today.',
  },
  {
    id: 'pr-security-audit',
    title: 'Webhook PR Security Audit',
    schedule: 'morning',
    triggerKind: 'webhook',
    triggerSpec: 'github.pull_request.opened',
    prompt: 'Review the incoming pull request diff for security issues, missing tests, and breaking API changes.',
  },
  {
    id: 'watch-test-guard',
    title: 'Workspace Save Test Guard',
    schedule: 'nightly',
    triggerKind: 'file-watch',
    triggerSpec: 'src/**/*.ts',
    prompt: 'Run the fast unit test suite for changed modules and summarize any regressions.',
  },
];

/** Builds a clean automation payload from a visual When/What/Where selection. */
export function buildRoutineSpec({ templateId, scheduleId, customPrompt, channel = 'app' }) {
  const tpl = ROUTINE_TEMPLATES.find((x) => x.id === templateId) ?? ROUTINE_TEMPLATES[0];
  const sch = ROUTINE_SCHEDULES.find((x) => x.id === (scheduleId || tpl.schedule)) ?? ROUTINE_SCHEDULES[0];
  return {
    title: tpl.title,
    cron: sch.cron,
    prompt: (customPrompt && String(customPrompt).trim()) || tpl.prompt,
    channel: ['app', 'telegram', 'discord', 'email'].includes(channel) ? channel : 'app',
  };
}
