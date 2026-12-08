// 4.6.0 Phase 3.3: Mobile Push Approvals & Voice-to-Code Normalizer.
// Formats concise push-notification approval payloads (ntfy/APNs/Web Push)
// and normalizes spoken developer dictation into slash commands & @file mentions.

export interface MobileApprovalPayload {
  title: string;
  body: string;
  approvalId: string;
  approveUrl: string;
  denyUrl: string;
  priority: 'high' | 'default';
}

export function formatMobileApprovalPayload(input: {
  baseUrl: string;
  approvalId: string;
  toolName: string;
  summary: string;
  risky?: boolean;
}): MobileApprovalPayload {
  const base = input.baseUrl.replace(/\/+$/, '');
  const id = encodeURIComponent(input.approvalId);
  return {
    title: input.risky ? `Approve risky action: ${input.toolName}` : `Approval needed: ${input.toolName}`,
    body: input.summary.trim().slice(0, 220),
    approvalId: input.approvalId,
    approveUrl: `${base}/api/approvals/${id}/approve`,
    denyUrl: `${base}/api/approvals/${id}/deny`,
    priority: input.risky ? 'high' : 'default',
  };
}

/**
 * Converts spoken voice-to-code phrases into structured coder commands.
 * Examples:
 *   "slash test" -> "/test"
 *   "slash fix auth timeout" -> "/fix auth timeout"
 *   "check at file server dot ts" -> "check @server.ts"
 */
export function normalizeVoiceCodeCommand(transcript: string): string {
  let s = transcript.trim();
  if (!s) return '';
  s = s.replace(/^slash\s+(diff|test|fix|review|commit|verify|remember|skill)\b/i, (_, cmd: string) => `/${cmd.toLowerCase()}`);
  s = s.replace(
    /\bat\s+file\s+([a-z0-9_/-]+(?:\s+dot\s+[a-z0-9]+)?)/gi,
    (_, raw: string) => `@${raw.replace(/\s+dot\s+/gi, '.')}`,
  );
  return s;
}
