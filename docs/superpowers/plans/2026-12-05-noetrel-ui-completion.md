# Noetrel UI Completion Implementation Plan

> Use subagent-driven development for independent slices and the full repository gate before committing the integrated tree.

**Goal:** Finish the desktop and mobile web surfaces and qualify the Noetrel release.

**Architecture:** Keep one responsive web UI for browser and native shells. Extend the workspace router and preserve feature APIs and access checks.

**Tech stack:** Node 24, TypeScript, plain JavaScript, CSS, Playwright fixtures and existing packaging scripts.

## Global constraints

Keep owner and member access, saved themes and existing preferences. Use local qualification data. Follow the repository release runbook, including release presentation and private pattern checks. Keep credentials out of output. Use production track only for any applicable store submission.

## Slices

- [ ] Audio and Video. Add browser coverage for route history, responsive width and draft retention in `scripts/check-browser.mjs`. Update the `#av` markup in `web/index.html`, its presentation in `web/av-studio.css`, its controller in `web/av-studio.js` and route integration in `web/app.js`. Update `docs/AUDIO_VIDEO.md`.
- [ ] Chat and Today. Qualify desktop and phone surfaces with keyboard and synthetic approval/agenda data. Improve the existing shell in `web/style.css` and Today and Runs presentation in `web/today.js` and `web/runhub.js`. Update the owning docs and translations.
- [ ] Release readiness. Verify signed packaging, private-export rules, current repository and distribution state. Capture screenshots, run the documented complete gate, and publish using `docs/ops/RELEASE.md` after qualification.
