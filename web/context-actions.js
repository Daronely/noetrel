// UI Overhaul Phase 4 (docs/design/NOETREL_UI_PHASES.md):
// Contextual inline workspace controls and smart capability nudges.
// Any element with [data-ctx-settings="<pageId>"] opens that Settings page directly from its workspace.
// Also shows a 1-click "Test my models" nudge in #ctx-sheet when 2+ providers/models are configured.
import { t } from './naming.js';

const $ = (s) => document.querySelector(s);

/** Allowed contextual jump targets (exported for unit tests). */
export const CONTEXT_SETTINGS_TARGETS = ['pj-defaults', 'models-gpu', 'models-default', 'models-mytests'];

/** Returns true when a smart Model Checkup nudge is helpful (owner, not demo, 2+ model options). */
export function shouldShowModelCheckupNudge({ member = false, demo = false, modelCount = 0 } = {}) {
  return !member && !demo && modelCount >= 2;
}

/** Updates visibility of the smart Model Checkup nudge inside #ctx-sheet. */
export function syncContextNudges(o = {}) {
  const nudge = $('#ctx-checkup-nudge');
  if (!nudge) return;
  const prov = $('#default-provider');
  const count = o.modelCount ?? (prov ? [...prov.options].filter((opt) => opt.value).length : 0);
  const show = shouldShowModelCheckupNudge({
    member: Boolean(o.isMember?.()),
    demo: Boolean(document.body?.classList?.contains('demo')),
    modelCount: count,
  });
  nudge.hidden = !show;
}

/** Wires contextual [data-ctx-settings] shortcuts and smart nudges. */
export function initPhase4Context(o = {}) {
  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-ctx-settings]') : null;
    if (!btn) return;
    const page = btn.dataset.ctxSettings;
    if (!page || !CONTEXT_SETTINGS_TARGETS.includes(page)) return;
    o.closeMenus?.();
    void o.openSettings?.(page);
  });
  $('#ctx-ring')?.addEventListener('click', () => syncContextNudges(o));
  syncContextNudges(o);
}
