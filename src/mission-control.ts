// 4.6.0 Phase 2.1: Visual Multi-Agent Mission Control Board.
// Tracks active & recent agent/crew runs with current tool/step, elapsed time,
// and live Pause / Steer controls so users can supervise multi-agent work visually.

export type MissionRole = 'architect' | 'coder' | 'tester' | 'reviewer' | 'helper';
export type MissionStatus = 'running' | 'paused' | 'done' | 'failed';

export interface MissionRun {
  id: string;
  title: string;
  role: MissionRole;
  status: MissionStatus;
  step: number;
  currentTool: string | null;
  startedAt: number;
  updatedAt: number;
  steeringNotes: string[];
  workspace?: string | null;
}

const MAX_RUNS = 40;
const runs = new Map<string, MissionRun>();

export function upsertMissionRun(input: {
  id: string;
  title: string;
  role?: MissionRole;
  status?: MissionStatus;
  step?: number;
  currentTool?: string | null;
  workspace?: string | null;
}): MissionRun {
  const now = Date.now();
  const prev = runs.get(input.id);
  const next: MissionRun = {
    id: input.id,
    title: input.title.slice(0, 160),
    role: input.role ?? prev?.role ?? 'helper',
    status: input.status ?? prev?.status ?? 'running',
    step: input.step ?? prev?.step ?? 1,
    currentTool: input.currentTool !== undefined ? input.currentTool : (prev?.currentTool ?? null),
    startedAt: prev?.startedAt ?? now,
    updatedAt: now,
    steeringNotes: prev?.steeringNotes ?? [],
    workspace: input.workspace !== undefined ? input.workspace : (prev?.workspace ?? null),
  };
  runs.set(input.id, next);
  if (runs.size > MAX_RUNS) {
    const oldest = [...runs.values()].sort((a, b) => a.updatedAt - b.updatedAt)[0];
    if (oldest) runs.delete(oldest.id);
  }
  return next;
}

export function listMissionRuns(): (MissionRun & { elapsedMs: number })[] {
  const now = Date.now();
  return [...runs.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((r) => ({ ...r, elapsedMs: Math.max(0, (r.status === 'running' ? now : r.updatedAt) - r.startedAt) }));
}

export function steerMissionRun(id: string, note: string): MissionRun | null {
  const r = runs.get(id);
  if (!r) return null;
  const clean = note.trim().slice(0, 400);
  if (clean) r.steeringNotes.push(clean);
  if (r.status === 'paused') r.status = 'running';
  r.updatedAt = Date.now();
  return r;
}

export function pauseMissionRun(id: string): MissionRun | null {
  const r = runs.get(id);
  if (!r) return null;
  r.status = r.status === 'paused' ? 'running' : 'paused';
  r.updatedAt = Date.now();
  return r;
}

export function clearMissionRuns(): void {
  runs.clear();
}
