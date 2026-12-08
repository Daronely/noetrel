// 4.7.0 Sprint 2: Visual Context-Window Breakdown Meter.
// Estimates token distribution across system instructions, NOETREL.md memory,
// repo map, conversation history, and tool output so coders know when to compact.

export interface ContextBreakdownInput {
  systemChars?: number;
  projectMemoryChars?: number;
  repoMapChars?: number;
  historyChars?: number;
  toolOutputChars?: number;
  windowTokens?: number;
}

export interface ContextBreakdown {
  windowTokens: number;
  usedTokens: number;
  percentUsed: number;
  recommendCompact: boolean;
  buckets: {
    system: number;
    projectMemory: number;
    repoMap: number;
    history: number;
    toolOutput: number;
  };
}

const toTokens = (chars: number | undefined) => Math.max(0, Math.round(Number(chars || 0) / 4));

export function computeContextBreakdown(input: ContextBreakdownInput): ContextBreakdown {
  const windowTokens = Math.max(4096, Math.round(Number(input.windowTokens || 128_000)));
  const buckets = {
    system: toTokens(input.systemChars),
    projectMemory: toTokens(input.projectMemoryChars),
    repoMap: toTokens(input.repoMapChars),
    history: toTokens(input.historyChars),
    toolOutput: toTokens(input.toolOutputChars),
  };
  const usedTokens = buckets.system + buckets.projectMemory + buckets.repoMap + buckets.history + buckets.toolOutput;
  const percentUsed = Math.min(100, Math.round((usedTokens / windowTokens) * 100));
  return {
    windowTokens,
    usedTokens,
    percentUsed,
    recommendCompact: percentUsed >= 72,
    buckets,
  };
}
