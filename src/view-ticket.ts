// Short-lived, path-scoped view tickets for opening documents/PDFs in a new browser tab
// or external OS browser (e.g. from the Windows/Mac desktop app where the external browser
// does not share the embedded WebView's session cookie).
// Never grants access to any route other than the exact read-only document URL issued.
import { randomBytes } from 'node:crypto';

const DEFAULT_TTL_MS = 120_000;
const MAX_TICKETS = 512;

/**
 * Validates and normalizes a relative read-only document/file view URL.
 * Returns the canonical `pathname + search` (without `vt` or `#hash`), or null if disallowed.
 */
export function normalizeViewTicketTarget(rawUrl: string): string | null {
  const s = String(rawUrl ?? '').trim();
  if (!s || !s.startsWith('/') || s.startsWith('//') || s.includes('\\') || /[\r\n\0]/.test(s)) return null;
  let u: URL;
  try {
    u = new URL(s, 'http://local.invalid');
  } catch {
    return null;
  }
  if (u.origin !== 'http://local.invalid') return null;
  const p = u.pathname;
  if (p.includes('..')) return null;

  // Strictly allow only read-only document/file viewer & download endpoints.
  const ok =
    /^\/api\/library\/made\/[^/]+\/(?:view|file|preview)$/.test(p) ||
    /^\/api\/library\/[^/]+\/(?:view|file)$/.test(p) ||
    /^\/api\/files\/[^/]+(?:\/view)?$/.test(p) ||
    /^\/api\/workspaces\/[^/]+\/view$/.test(p);
  if (!ok) return null;

  const params = new URLSearchParams(u.search);
  params.delete('vt');
  const qs = params.toString();
  return qs ? `${p}?${qs}` : p;
}

interface TicketEntry {
  target: string;
  scope: string;
  expiresAt: number;
}

export class ViewTicketStore {
  readonly #tickets = new Map<string, TicketEntry>();

  #prune(now: number): void {
    for (const [k, v] of this.#tickets) {
      if (v.expiresAt <= now) this.#tickets.delete(k);
    }
    while (this.#tickets.size > MAX_TICKETS) {
      const oldest = this.#tickets.keys().next().value;
      if (oldest === undefined) break;
      this.#tickets.delete(oldest);
    }
  }

  /** Issue a short-lived ticket bound strictly to `rawUrl` and `scope` (spaceId). */
  issue(rawUrl: string, scope: string, ttlMs = DEFAULT_TTL_MS, now = Date.now()): { token: string; url: string; expiresAt: number } | null {
    const target = normalizeViewTicketTarget(rawUrl);
    if (!target) return null;
    this.#prune(now);
    const token = randomBytes(16).toString('hex');
    const expiresAt = now + Math.max(5_000, Math.min(ttlMs, 300_000));
    this.#tickets.set(token, { target, scope, expiresAt });

    // Preserve any #hash fragment (e.g. #page=1) while appending vt=<token>.
    const hashIdx = rawUrl.indexOf('#');
    const hash = hashIdx >= 0 ? rawUrl.slice(hashIdx) : '';
    const sep = target.includes('?') ? '&' : '?';
    return { token, url: `${target}${sep}vt=${token}${hash}`, expiresAt };
  }

  /** Verify a ticket for an incoming GET request; valid within TTL for the exact target and scope. */
  verify(token: string | null | undefined, rawUrl: string, scope: string, now = Date.now()): boolean {
    if (!token || !/^[a-f0-9]{32}$/.test(token)) return false;
    const entry = this.#tickets.get(token);
    if (!entry) return false;
    if (entry.expiresAt <= now) {
      this.#tickets.delete(token);
      return false;
    }
    if (entry.scope !== scope) return false;
    const target = normalizeViewTicketTarget(rawUrl);
    return target !== null && target === entry.target;
  }
}
