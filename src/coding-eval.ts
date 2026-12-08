// 4.6.0 Phase 3.4: Reproducible In-App Model Coding Eval Suite.
// Deterministic coding micro-tasks with automated checks so users can objectively
// score local & cloud models right inside Noetrel's Model Scorecard.

export interface CodingEvalTask {
  id: string;
  title: string;
  prompt: string;
  /** Deterministic check that verifies a candidate model reply passes the task. */
  verify: (reply: string) => boolean;
}

export interface CodingEvalResult {
  taskId: string;
  title: string;
  passed: boolean;
}

export interface CodingEvalSummary {
  total: number;
  passed: number;
  score: number;
  results: CodingEvalResult[];
}

export const CODING_EVAL_TASKS: readonly CodingEvalTask[] = [
  {
    id: 'ts-safe-parse',
    title: 'Safe JSON parse helper',
    prompt: 'Write a TypeScript function `safeJsonParse<T>(raw: string, fallback: T): T` that never throws.',
    verify: (reply) => /function\s+safeJsonParse/.test(reply) && /try\s*\{/.test(reply) && /catch/.test(reply),
  },
  {
    id: 'path-traversal-guard',
    title: 'Path traversal check',
    prompt: 'Write a JS/TS function `isSafeRelPath(p: string): boolean` rejecting `..` and leading `/`.',
    verify: (reply) => /isSafeRelPath/.test(reply) && /\.\./.test(reply),
  },
  {
    id: 'debounce-fn',
    title: 'Debounce utility',
    prompt: 'Write a `debounce(fn, ms)` function using `setTimeout` and `clearTimeout`.',
    verify: (reply) => /debounce/.test(reply) && /clearTimeout/.test(reply) && /setTimeout/.test(reply),
  },
  {
    id: 'sql-param-query',
    title: 'Parameterized SQL query',
    prompt: 'Show a parameterized SQLite SELECT by `id` without string interpolation.',
    verify: (reply) => /SELECT\b/i.test(reply) && /\?|\$[0-9]+|:[a-z_]+/i.test(reply) && !/\$\{/.test(reply),
  },
];

export function scoreCodingEval(repliesByTaskId: Record<string, string>): CodingEvalSummary {
  const results: CodingEvalResult[] = CODING_EVAL_TASKS.map((t) => ({
    taskId: t.id,
    title: t.title,
    passed: t.verify(String(repliesByTaskId[t.id] ?? '')),
  }));
  const passed = results.filter((r) => r.passed).length;
  const total = results.length;
  return { total, passed, score: total ? Math.round((passed / total) * 100) : 0, results };
}
