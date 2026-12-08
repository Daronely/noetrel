// 4.6.0 Phase 2.3: Autonomous Visual Verification Loop.
// Safely inspects a local dev server URL (loopback only — strict SSRF guard),
// checks HTTP status, page title, and visible error/hydration/runtime markers,
// and produces a structured verification report for coder receipt cards.

export interface VisualVerifyReport {
  ok: boolean;
  url: string;
  status: number | null;
  title: string;
  errors: string[];
  checkedAt: string;
  summary: string;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const ERROR_PATTERNS: readonly { label: string; re: RegExp }[] = [
  { label: 'Unhandled runtime error', re: /unhandled\s+runtime\s+error/i },
  { label: 'React hydration mismatch', re: /hydration\s+failed|text\s+content\s+does\s+not\s+match/i },
  { label: 'Server error overlay', re: /internal\s+server\s+error|cannot\s+get\s+\/|vite\s+error/i },
  { label: 'Reference/Type error', re: /\b(?:ReferenceError|TypeError|SyntaxError):/ },
];

export function validateLocalVerifyUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; error: string } {
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// local URLs are allowed.' };
    }
    if (!LOOPBACK_HOSTS.has(u.hostname.toLowerCase())) {
      return { ok: false, error: 'Visual verification only inspects local dev servers (localhost / 127.0.0.1).' };
    }
    return { ok: true, url: u };
  } catch {
    return { ok: false, error: 'Invalid URL.' };
  }
}

export function analyzeHtmlForErrors(html: string): { title: string; errors: string[] } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? titleMatch[1]!.replace(/\s+/g, ' ').trim().slice(0, 120) : '';
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const errors: string[] = [];
  for (const { label, re } of ERROR_PATTERNS) {
    if (re.test(text)) errors.push(label);
  }
  return { title, errors };
}

export async function runLocalVisualVerify(rawUrl: string, timeoutMs = 8000): Promise<VisualVerifyReport> {
  const checkedAt = new Date().toISOString();
  const v = validateLocalVerifyUrl(rawUrl);
  if (!v.ok) {
    return { ok: false, url: rawUrl, status: null, title: '', errors: [v.error], checkedAt, summary: v.error };
  }
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const r = await fetch(v.url.toString(), { signal: ac.signal, redirect: 'follow' });
    const body = await r.text();
    const { title, errors } = analyzeHtmlForErrors(body.slice(0, 120_000));
    if (!r.ok) errors.unshift(`HTTP ${r.status}`);
    const ok = r.ok && errors.length === 0;
    const summary = ok
      ? `Verified ${v.url.toString()} (HTTP ${r.status}${title ? ` — ${title}` : ''}, 0 error markers).`
      : `Verification found ${errors.length} issue(s) on ${v.url.toString()}: ${errors.join('; ')}.`;
    return { ok, url: v.url.toString(), status: r.status, title, errors, checkedAt, summary };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, url: v.url.toString(), status: null, title: '', errors: [msg], checkedAt, summary: `Could not reach ${v.url.toString()}: ${msg}` };
  } finally {
    clearTimeout(timer);
  }
}
