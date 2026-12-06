// UI Overhaul Phase 3 (docs/design/NOETREL_UI_PHASES.md):
// 1. Unified Studio & Work workspace switchers in workspace headers (1-click switching between
//    Image Studio / Audio & Video / Create, and Work Desk / Runs & Approvals / Planner).
// 2. Live Activity & Approvals popover (#activity-btn / #activity-pop) in the top bar: reads
//    GET /api/phone-hub and supports inline Allow / Deny for plain approvals via
//    POST /api/phone-hub/approvals/:id, plus a 1-click jump to Runs and approvals.
import { t } from './naming.js';
import { api, el } from './track-kit.js';

const $ = (s) => document.querySelector(s);

/** Pure summary builder for the Activity tray (exported for unit tests). */
export function summarizeActivity(hub) {
  const approvals = Array.isArray(hub?.approvals) ? hub.approvals : [];
  const jobs = (Array.isArray(hub?.jobs) ? hub.jobs : []).filter((j) => j.status === 'running');
  const overnight = (Array.isArray(hub?.overnight) ? hub.overnight : []).filter((r) => ['waiting', 'running', 'paused'].includes(r.status));
  const gpu = (Array.isArray(hub?.gpu) ? hub.gpu : []).filter((g) => ['queued', 'waiting-host', 'running', 'review'].includes(g.state));
  const running = [
    ...jobs.map((j) => ({ kind: 'job', label: j.label || t('Job'), status: t('Running') })),
    ...overnight.map((r) => ({ kind: 'overnight', label: r.title || t('Overnight run'), status: t('Running') })),
    ...gpu.map((g) => ({ kind: 'gpu', label: g.label || t('GPU job'), status: t('Running') })),
  ];
  return {
    approvals,
    running,
    badgeCount: approvals.length + running.length,
  };
}

/** Hub switcher targets (id -> sidebar opener button id). */
export const WORKSPACE_SWITCH_TARGETS = {
  images: '#open-images',
  av: '#open-av',
  create: '#open-create',
  desk: '#open-desk',
  runs: '#open-runs',
  planner: '#open-planner',
};

function placeActivityPop(pop, anchor) {
  if (!pop || !anchor || typeof window === 'undefined') return;
  const r = anchor.getBoundingClientRect();
  if (!r || (!r.width && !r.height)) return;
  const w = Math.min(340, window.innerWidth - 16);
  pop.style.top = `${Math.round(r.bottom + 6)}px`;
  pop.style.left = `${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)))}px`;
}

function setTrayOpen(open, { focus = false } = {}) {
  const pop = $('#activity-pop');
  const btn = $('#activity-btn');
  if (!pop || !btn || pop.hidden === !open) return;
  pop.hidden = !open;
  btn.setAttribute('aria-expanded', String(open));
  if (open) {
    placeActivityPop(pop, btn);
    void refreshActivityTray();
    if (focus) pop.querySelector('button')?.focus();
  }
}

function updateBadge(n) {
  const badge = $('#activity-count');
  if (!badge) return;
  badge.textContent = n > 0 ? String(n) : '';
  badge.hidden = n <= 0;
}

async function decideApproval(id, approved, row) {
  row.replaceChildren(el('span', 'muted small', approved ? t('Allowed') : t('Not allowed')));
  try {
    await api(`/phone-hub/approvals/${encodeURIComponent(id)}`, { method: 'POST', body: { approved } });
    await refreshActivityTray();
  } catch (err) {
    row.replaceChildren(el('span', 'muted small', err.message));
  }
}

/** Fetches /api/phone-hub and renders the Activity & Approvals popover. */
export async function refreshActivityTray() {
  const body = $('#activity-body');
  if (!body) return;
  try {
    const hub = await api('/phone-hub');
    const summary = summarizeActivity(hub);
    updateBadge(summary.badgeCount);
    const nodes = [];
    if (summary.approvals.length) {
      nodes.push(el('h4', 'act-sec-h', t('Waiting for you')));
      for (const a of summary.approvals.slice(0, 6)) {
        const card = el('div', 'act-card');
        card.append(el('strong', 'act-title', a.summary || a.tool || t('Approval')));
        if (a.detail) card.append(el('p', 'muted small act-detail', a.detail));
        const actions = el('div', 'act-actions');
        if (a.phoneOk !== false) {
          const allow = el('button', 'small', t('Allow'));
          allow.type = 'button';
          allow.addEventListener('click', () => void decideApproval(a.id, true, actions));
          const deny = el('button', 'ghost small', t("Don't"));
          deny.type = 'button';
          deny.addEventListener('click', () => void decideApproval(a.id, false, actions));
          actions.append(allow, deny);
        } else {
          const openBtn = el('button', 'ghost small', t('Open Runs and approvals'));
          openBtn.type = 'button';
          openBtn.addEventListener('click', () => {
            setTrayOpen(false);
            $('#open-runs')?.click();
          });
          actions.append(openBtn);
        }
        card.append(actions);
        nodes.push(card);
      }
    }
    if (summary.running.length) {
      nodes.push(el('h4', 'act-sec-h', t('Running now')));
      for (const r of summary.running.slice(0, 6)) {
        const row = el('div', 'act-row');
        row.append(el('span', 'act-row-label', r.label), el('span', 'muted small', r.status));
        nodes.push(row);
      }
    }
    if (!nodes.length) {
      nodes.push(el('p', 'muted small act-empty', t('Nothing waiting or running right now.')));
    }
    body.replaceChildren(...nodes);
  } catch {
    body.replaceChildren(el('p', 'muted small act-empty', t('Nothing waiting or running right now.')));
    updateBadge(0);
  }
}

/** Wires workspace hub switchers and the Live Activity & Approvals tray. */
export function initPhase3Workspaces(o = {}) {
  // 1. Unified Studio & Work workspace switchers
  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-ws-switch]') : null;
    if (!btn || btn.getAttribute('aria-current') === 'page') return;
    const sel = WORKSPACE_SWITCH_TARGETS[btn.dataset.wsSwitch];
    if (sel) $(sel)?.click();
  });

  // 2. Live Activity & Approvals tray
  const aBtn = $('#activity-btn');
  const aPop = $('#activity-pop');
  if (aBtn && aPop) {
    aBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      o.closeMenus?.();
      setTrayOpen(aPop.hidden, { focus: e.detail === 0 });
    });
    $('#activity-open-runs')?.addEventListener('click', () => {
      setTrayOpen(false);
      $('#open-runs')?.click();
    });
    document.addEventListener('click', (e) => {
      if (!aPop.hidden && e.target instanceof Element && !e.target.closest('#activity-pop, #activity-btn')) setTrayOpen(false);
    }, true);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !aPop.hidden) {
        e.stopPropagation();
        setTrayOpen(false);
        aBtn.focus();
      }
    }, true);
    window.addEventListener('resize', () => {
      if (!aPop.hidden) placeActivityPop(aPop, aBtn);
    });
  }
}
