// 4.5.0: Real per-model performance scorecard aggregated from recorded runs (latency, success rate, errors).
import type { DatabaseSync } from 'node:sqlite';

export interface ModelScoreRow {
  model: string;
  turns: number;
  ok: number;
  errors: number;
  successRate: number;
  avgMs: number;
}

/** Computes per-model reliability and latency over the last `days` days from the `runs` table. */
export function buildModelScorecard(db: DatabaseSync, days = 30, nowMs = Date.now()): ModelScoreRow[] {
  try {
    const since = new Date(nowMs - Math.max(1, days) * 86_400_000).toISOString();
    const rows = db
      .prepare(
        `SELECT policy, status, started_at, ended_at FROM runs
         WHERE started_at >= ? AND policy IS NOT NULL
         ORDER BY id DESC LIMIT 2000`,
      )
      .all(since) as { policy: string; status: string; started_at: string; ended_at: string | null }[];
    const agg = new Map<string, { turns: number; ok: number; errors: number; msSum: number; msCount: number }>();
    for (const r of rows) {
      let model = '';
      try {
        model = String((JSON.parse(r.policy) as { model?: string })?.model ?? '').trim();
      } catch {
        continue;
      }
      if (!model) continue;
      const cur = agg.get(model) ?? { turns: 0, ok: 0, errors: 0, msSum: 0, msCount: 0 };
      cur.turns++;
      if (r.status === 'ok' || r.status === 'done') cur.ok++;
      else if (r.status === 'error' || r.status === 'failed') cur.errors++;
      if (r.ended_at && r.started_at) {
        const dt = Date.parse(r.ended_at) - Date.parse(r.started_at);
        if (Number.isFinite(dt) && dt >= 0 && dt < 3_600_000) {
          cur.msSum += dt;
          cur.msCount++;
        }
      }
      agg.set(model, cur);
    }
    return [...agg.entries()]
      .map(([model, v]) => ({
        model,
        turns: v.turns,
        ok: v.ok,
        errors: v.errors,
        successRate: v.turns ? Math.round((v.ok / v.turns) * 100) : 0,
        avgMs: v.msCount ? Math.round(v.msSum / v.msCount) : 0,
      }))
      .sort((a, b) => b.turns - a.turns);
  } catch {
    return [];
  }
}
