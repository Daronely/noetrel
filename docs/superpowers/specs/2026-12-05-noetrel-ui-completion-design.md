# Noetrel UI completion design

Carry the approved Image Studio layout into Audio and Video and improve the existing Chat, Today and Runs surfaces. The shared web UI serves browser, WebView2, Android and iOS. Native shells keep their existing pairing, notification and sign-in contracts.

A CSS-only pass would leave routing and form access inconsistent. Separate platform implementations would duplicate the same server workflows. Extend the shared workspace routes for Audio and Video and improve the current Chat and Today entry points in place. Reuse the user's selected theme, compact navigation, existing media and companion artwork, and permission checks.

- Audio and Video opens as a full workspace with a shareable tab, a desktop rail and compact phone tabs, visible prerequisites, native media controls and session drafts. Browser Back returns to the last workspace. Keyboard users can switch tabs, exit and find their previous place.
- Chat and Today keep their main actions visible and organize existing live status, approvals and agenda in the first view. Older links and saved preferences keep working. Runs distinguishes active and recent work and describes where approvals are handled using replayable data already available in the app.
- Confirm workspaces in Chromium at 320, 390, 720 and 1440 pixels and in phone-sized WebKit. Verify theme and keyboard behavior and document checks that require physical devices. Keep real model spending and user defaults outside qualification.
- Check installer signing, release assets, README claims and previous-version upgrade behavior against the tested release tree.
