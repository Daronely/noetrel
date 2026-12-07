// Authenticated "Open in a new tab" helper: exchanges a same-origin document/PDF view URL
// for a short-lived, path-scoped ticket (POST /api/view-ticket) so links open cleanly in
// external OS browsers (desktop app WebView -> Chrome/Edge/Safari) and new browser tabs
// without hitting "Sign in first."

/** Returns the relative pathname+search+hash if `href` is a ticketable document/file view URL, else null. */
export function ticketablePath(href) {
  if (!href) return null;
  let u;
  try {
    u = new URL(href, window.location.origin);
  } catch {
    return null;
  }
  if (u.origin !== window.location.origin) return null;
  const p = u.pathname;
  const ok =
    /^\/api\/library\/made\/[^/]+\/(?:view|file|preview)$/.test(p) ||
    /^\/api\/library\/[^/]+\/(?:view|file)$/.test(p) ||
    /^\/api\/files\/[^/]+(?:\/view)?$/.test(p) ||
    /^\/api\/workspaces\/[^/]+\/view$/.test(p);
  if (!ok) return null;
  return `${p}${u.search}${u.hash}`;
}

/** Fetches a short-lived path-scoped view ticket and opens it in a new tab / external browser. */
export async function openAuthedTab(rawUrl) {
  const rel = ticketablePath(rawUrl);
  if (!rel) {
    window.open(rawUrl, '_blank', 'noopener');
    return;
  }
  const inDesktop = Boolean(window.SaraDesktop);
  // In a regular browser, open the tab synchronously during the click gesture to avoid popup blockers.
  let win = null;
  if (!inDesktop) {
    win = window.open('about:blank', '_blank');
    if (win) win.opener = null;
  }
  let targetUrl = rel;
  try {
    const r = await fetch('/api/view-ticket', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: rel }),
    });
    if (r.ok) {
      const data = await r.json();
      if (data && typeof data.url === 'string' && data.url.startsWith('/api/')) targetUrl = data.url;
    }
  } catch {
    // Fall back to direct URL if ticket request fails.
  }
  if (win && !win.closed) {
    win.location.replace(targetUrl);
  } else {
    window.open(targetUrl, '_blank', 'noopener');
  }
}

let wired = false;

/** Delegated click handler that upgrades every same-origin document/PDF `target="_blank"` link automatically. */
export function initAuthedTabLinks() {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target?.closest?.('a[target="_blank"]');
    if (!a || a.hasAttribute('download')) return;
    const href = a.getAttribute('href');
    if (!ticketablePath(href)) return;
    e.preventDefault();
    void openAuthedTab(href);
  });
}
