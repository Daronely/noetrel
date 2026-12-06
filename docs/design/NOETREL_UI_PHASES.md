# Noetrel UI Overhaul — Phased Plan (4.2.0 – 4.5.0)

## Goal

Make the shared web UI (browser, Windows WebView2, Android WebView, iOS web) calm, predictable, and easy to navigate while surfacing the capabilities already built in the harness. Ship in four incremental releases so each phase is small, tested, and releasable on its own through `docs/ops/RELEASE.md`.

## Decisions

1. **Preserve every DOM ID, `#view=` route, shortcut, and setting.** Nothing is deleted. Simplification comes from progressive disclosure (`Simple` vs `Expert`), task-first defaults, and grouping related places into tabbed workspaces.
2. **Phase 1 (4.2.0) — Calm Settings & Progressive Disclosure:**
   - Tag developer/ops/advanced `.settings-page` sections with `data-expert` so Simple mode shows ~20 everyday pages instead of 61 across 8 groups.
   - Add an inline `Simple / Expert` toggle at the bottom of the Settings rail, synced with `web/ui-level.js`.
   - Settings Search still searches all pages (including Expert pages in Simple mode), marks Expert hits with an `Expert` badge, and opens them on click; direct links (`#view=settings:<id>`) always open their target page.
   - Slim Settings Home (`web/settings-overview.js`, `web/settings-nav.js`): Search → Status & Needs Attention → Common Setup Tasks → collapsible category cards (`<details>`) instead of dumping all 61 links expanded.
3. **Phase 2 (4.3.0) — Focused Left Panel, Calm Top Bar & Mobile Bottom Nav:**
   - Default sidebar focuses on primary hubs (`Today`, `Chat`, `Projects`, `Studio`, `Work`, `Memory & Library`); secondary life tools live in `All places` and remain pinnable.
   - Deduplicate `#v4-strip` (one `Ctrl K`, one `Settings`, compact Day Controls popover for Capture / Focus / DND).
   - Add a phone-width (`<= 720px`) bottom navigation bar (`Chat`, `Today`, `Studio`, `Work`, `More`) plus mobile quick-jump trigger.
   - Add 1-click Workspace Profiles (`Personal`, `Creator`, `Builder`, `Everything`) that preset pins and Simple/Expert level.
4. **Phase 3 (4.4.0) — Unified Workspaces & Live Activity Tray:**
   - Group Studio (`Images`, `Audio & Video`, `Create`) and Work (`Desk`, `Runs & Approvals`, `Planner/Board/Calendar`) under shared workspace shells with browser Back support.
   - Promote `Today`, `Planner`, and `Library/Memory` from `<dialog>` overlays to workspace pages.
   - Unify live runs, approvals, and team status into one Live Activity popover with inline Allow / Deny.
5. **Phase 4 (4.3.0) — Contextual Capabilities, Holistic UI Polish & Uninterrupted Long Jobs:**
   - Inline GPU connect/test in Studio, model/thinking/budget popover in Chat, project defaults shortcut in Projects, and smart empty states (e.g., Model Checkup nudge when 2+ models are configured).
   - Holistic UI polish across Light & Dark modes: viewport-clamped fixed positioning for `#day-tools-pop`, `#activity-pop`, and `#next-pop` (avoiding `#v4-strip` `overflow: hidden` clipping), dedicated Activity bell icon, active/collapsed quota summary pills, single-row sidebar footer with anchored `#profile-menu`, unclipped active sidebar bar, CSS Grid for Settings Home `.sh-grid`, and high-contrast Light/Dark `.ws-switcher` and popovers.
   - Open budgets by default (`DEFAULT_TURN_BUDGETS.coding.on = false`, `DEFAULT_PERSIST.loops.dailyUsd = 0`), higher open step ceilings, and mid-turn / multi-step automatic context compression (`autoFoldDue` triggers on message volume as well as user turns, plus in-turn auto-compaction).

## Risks & Guards

- **Breaking existing tests or tours:** `test/settings3-*.test.ts`, `test/t209*.test.ts`, and `test/v3-design.test.ts` assert Settings groups, page ordering, and `homeModel()` structure. Keep `settingsPages({ all: true })` / Expert default compatibility intact and verify with `npm run check`.
- **i18n & tip coverage:** Every new UI string goes through `t()` with translations in `es`, `fr`, `de`, `pt-BR`, `it`; every new setting gets a `?` tip (`<= 260` chars). Verified by `node scripts/i18n-extract.ts` and `node scripts/tip-coverage.ts`.
- **No inline `style=` & non-optional safety layer:** All styling in CSS files; `src/safety.ts` untouched.

## Named Tests

- Phase 1: `test/ui-phase1-settings.test.ts` (Simple vs Expert Settings filtering, rail toggle sync, search still finds Expert pages with badge, collapsible category cards, direct links still open Expert pages) + existing `test/settings3-*.test.ts`, `test/t209c-settings.test.ts`, `test/t209d-level.test.ts`, `test/v3-design.test.ts`.
- Phase 2: `test/ui-phase2-nav.test.ts` (hub defaults, top bar dedupe, phone bottom bar, Workspace Profiles).
- Phase 3: `test/ui-phase3-workspaces.test.ts` (Studio/Work tabs, workspace promotion, Live Activity approvals tray).
- Phase 4: `test/ui-phase4-context.test.ts` (inline workspace controls, smart empty states, stylesheet layer check).
