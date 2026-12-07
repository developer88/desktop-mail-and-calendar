# Agent Operating Guidelines & Project Rules

This document specifies mandatory rules, design constraints, and operational guidelines for all AI agents working on the `desktop-mail-and-calendar` (Desktop Mail & Desktop Calendar) repository.

---

## 1. Release & Tag Management Rules

* **Release Titles Strictly Version-Only:** GitHub release names and titles must be solely the version string (e.g. `0.3.1`, `0.3.2`), **NOT** prefixed with application names or 'v' (never `Desktop Mail & Desktop Calendar v0.3.1`).
* **Never Touch Past Releases:** Once a GitHub release is published, **do not** delete, re-upload, retag, or overwrite it unless the user explicitly and unambiguously requests a new release publish. Do not touch or rename past releases; this requirement applies to all subsequent releases.
* **Push to Master / Main:** All subsequent bug fixes, UI improvements, installer updates, and test expansions must be committed to the repository and pushed directly to `origin/main` (or `master`) without altering existing release assets.
* **Always Compile Both Standalone Exes & Setup Installers:** Local builds and `dist/` staging must always compile (`npm run build`) and maintain both standalone portable executables (`desktop-mail.exe`, `desktop-calendar.exe`) and setup installers (`desktop-mail-setup.exe`, `desktop-calendar-setup.exe`) alongside `SHA256SUMS.txt` and `release-manifest.json`. During the build/staging process, automatically close any running `desktop-mail.exe` / `desktop-calendar.exe` instances so `dist/` binaries are never locked.
* **Zero Modification Inside Google Web Pages:** Never inject CSS, modify DOM elements, or auto-dismiss Google alerts/toasts inside `mail.google.com` or `calendar.google.com`. Keep the wrapper titlebar (`shell.html`), native popup menu, and modal dialogs (`dialog.html`) strictly isolated from the untouched Google content WebView.
* **Exclude Standalone Executables from Releases:** For all future GitHub releases (when explicitly instructed by the user), **DO NOT add standalone .exe files (`desktop-mail.exe`, `desktop-calendar.exe`) to releases**. Release assets must strictly include only the setup installers (`desktop-mail-setup.exe`, `desktop-calendar-setup.exe`), `SHA256SUMS.txt`, and `release-manifest.json`.

---

## 2. Brand Identity & Visual Independence (Strictly No Google Affiliation)

* **Independent Third-Party Wrapper:** Desktop Mail and Desktop Calendar have **no affiliation, endorsement, or connection with Google LLC or Alphabet Inc.**
* **Never Use Google Trademarks or Visuals:**
  * **No Google Logos:** Do not use Google's 4-color "G", the Gmail 4-color envelope, or Google's multi-color calendar branding.
  * **No Google Blue:** Never use Google blue (`#1a73e8`) for custom branding or date labels.
* **Approved Visual Identity:**
  * **Desktop Mail:** Tactile orange envelope with soft shadow and white folded letter (`#ea580c` / `#f97316`).
  * **Desktop Calendar:** Crisp emerald green desk calendar with silver binding rings (`#15803d` / `#16a34a`). The default executable icon (`desktop-calendar.exe`), setup installer (`desktop-calendar-setup.exe`), and installer wizard sidebar must always display the official emerald green calendar with the "31" number.
* **Taskbar & Window Icon Behavior:**
  * **Desktop Mail:** Telegram-style vivid red pill unread counter badge (`#eb4034`) rendered on the top-right corner of the taskbar icon and taskbar overlay badge (formatting `1`–`999`, `K`, and `M`).
  * **Desktop Calendar:** When the application runs, it dynamically renders today's live day of the month (`1`–`31`) directly onto the white calendar card for the window/Alt-Tab icon. **Strictly no dot or corner overlay badges on Desktop Calendar** (never display the day as an overlay dot). If dynamic main taskbar icon modification is not natively supported by the Windows shell, the static "31" icon is displayed cleanly without any dots.

---

## 3. Toolchain & Environment Isolation (Critical Rule)

* **WSL Execution Only:** Per user rule, **ALWAYS** execute `node`, `npm`, and `cargo` inside WSL (e.g. `wsl bash -c '...'`). Never execute `node` or `npm` directly in Windows PowerShell or Command Prompt.
* **Export Toolchain PATH:** Always export PATH in WSL execution commands:
  ```bash
  export PATH="/home/andrey/.cargo/bin:/home/andrey/.local/bin:$PATH"
  ```

---

## 4. Google Trusted Types CSP & DOM Hygiene

* **Zero `innerHTML` Assignment:** Google Workspace pages enforce strict Trusted Types CSP policies (`This document requires 'TrustedHTML' assignment`).
  * **Never** assign to `.innerHTML` or `.outerHTML`.
  * **Never** call `insertAdjacentHTML`.
  * Any assignment to `.innerHTML` will throw a fatal `TypeError` and cause blank screens (such as the About dialog).
* **Pure DOM APIs:** Always construct elements and vector graphics using `document.createElement(...)` and `document.createElementNS('http://www.w3.org/2000/svg', ...)`.

---

## 5. Windows 11 Shell, Default Apps, & Installer Standards

* **Complete PE & Installer Metadata:**
  * Every executable and installer must have complete, valid `VERSIONINFO` metadata (`ProductName`, `FileDescription`, `CompanyName`, `LegalCopyright`, `FileVersion`, `ProductVersion`).
  * Never leave Windows File Properties &rarr; Details blank.
* **Installer High-DPI Awareness:**
  * NSIS installers must specify `ManifestDPIAware true` and use crisp 24-bit branding graphics (`shared/installer/wizard_mail.bmp` and `shared/installer/wizard_cal.bmp`). Never use pixelated low-res default 16-color NSIS bitmaps.
* **Windows Default Apps & Protocol Associations:**
  * The installer must register `RegisteredApplications`, `Capabilities`, and URL protocol associations:
    * **Desktop Mail:** `mailto:` URL protocol and `Clients\Mail\Desktop Mail`.
    * **Desktop Calendar:** `webcal:`, `webcals:`, and `.ics` file associations.
  * This ensures Windows Settings &rarr; Default Apps suggests Desktop Mail and Desktop Calendar when configuring email and calendar handlers.
* **Dynamic Taskbar Icon Rule:**
  * Never set `PKEY_APP_USER_MODEL_RELAUNCH_ICON_RESOURCE` on windows that use dynamic `WM_SETICON` updates. Setting that property forces Windows 11 Taskbar to lock to the executable's static icon resource, suppressing dynamic unread badges or calendar date updates.

---

## 6. Verification & Test Discipline

* **Run CI Before Reporting Completion:** Always run `npm test` and `scripts/ci.sh` inside WSL and verify 100% passing tests across:
  1. Rust unit tests (`cargo test --package desktop-apps-core`).
  2. UI & Trusted Types CSP tests (`node tests/about-dialog.test.js`).
  3. Icon resolution tests (`node tests/icon-assets.test.js`).
  4. Observer tests (`node tests/observers.test.js`).
  5. Update notification & background release checker tests (`node tests/update-notification.test.js`).
  6. Offline UI Screenshot tests (`node tests/screenshot-ui.test.js`).
  7. E2E bundle simulation tests (`node tests/e2e-bundle.test.js`).
  8. E2E binary, installer & metadata verification tests (`node tests/e2e-binaries.test.js`).
  9. Calendar date dynamic icon & clean taskbar E2E tests (`node tests/calendar-date-e2e.test.js`).
* **Never Report Completion Without Verification:** Always verify changes with command execution and test output.
* **Mandatory Test Coverage for Every Single Change:** No change—whether a new feature, bug fix, UI adjustment, refactor, or installer/packaging update—may be shipped without corresponding automated test coverage:
  * **Unit & Integration Tests:** Every code change must add or update unit tests (Rust `cargo test` and/or Node test suites under `tests/`) and integration tests (`tests/observers.test.js`, `tests/update-notification.test.js`, `tests/e2e-bundle.test.js`, `tests/e2e-binaries.test.js`, `tests/calendar-date-e2e.test.js`, etc.) covering the changed behavior, edge cases, and regressions.
  * **Mandatory Screenshot Tests for UI & Visual Changes:** Every user-facing feature, menu structure, dialog, icon/badge, or UI surface change must be covered by headless browser screenshot tests (`tests/screenshot-ui.test.js`) and inspected/verified against rendered output.
  * **No Untested Changes:** A task is incomplete if the modified or added behavior is not exercised by passing automated tests (unit, integration/E2E, and screenshot tests as applicable).
* **CI & Test Performance Guardrails (Preserve <1 min Warm CI):**
  * **Unified Runner (`tests/run-suite.js`):** Keep `test:ui` and `test:e2e` in `package.json` invoking `node tests/run-suite.js ...` rather than chaining separate `node tests/*.test.js && ...` processes; spawning separate Node processes over WSL `/mnt/c` adds ~30–40s per `jsdom`-using test. Register every new `tests/*.test.js` in `test:ui` or `test:e2e` (enforced by `tests/ci-config.test.js`).
  * **WSL ext4 Caches (`scripts/ci.sh`):** When running from `/mnt/*`, keep `CARGO_TARGET_DIR` and `DESKTOP_NODE_MODULES_CACHE` on native Linux ext4 (`$HOME/.cache/desktop-google-apps/`) to avoid 9p filesystem and Windows Defender overhead. Scripts that locate compiled binaries (`scripts/build-installers.js`, `scripts/prepare-release.js`, `tests/calendar-date-e2e.test.js`) must check `process.env.CARGO_TARGET_DIR` before falling back to `./target`.
  * **Parallel Screenshots & Installers:** Keep headless Edge captures/geometry checks in `tests/screenshot-ui.test.js` and NSIS builds in `scripts/build-installers.js` parallelized. Do not pass `--user-data-dir` on `/mnt/*` to headless Edge in `screenshot-ui.test.js` (slows 9p profile creation and alters DPI/scale baselines).
  * **LF Line Endings on `scripts/ci.sh`:** Never commit CRLF line endings to `scripts/ci.sh` (enforced by `.gitattributes` and `tests/ci-config.test.js`).

---

## 7. Trademark, Legal & Store Listing Guardrails (Mandatory)

All future updates, code changes, installers, and store/release listings (including Microsoft Store submissions) must strictly enforce the following legal and trademark guardrails:

* **No Ad-Blocking or Google DOM Edits:** Never inject CSS, modify DOM elements, hide or block ads/promotional widgets, or auto-dismiss Google alerts/toasts inside `mail.google.com` or `calendar.google.com`. Read-only title/badge observers and link-routing listeners are permitted; DOM mutation inside Google web pages is strictly prohibited.
* **No Bots, Scraping, or `accounts.google.com` Scripts:** Never implement automated bots, background data scraping, or automated form submission against Google services. Never inject or execute custom scripts, observers, or stylesheets on `accounts.google.com`, `myaccount.google.com`, or OAuth sign-in endpoints (`isAuthFlow()` must keep authentication flows 100% untouched).
* **No Google Logos, Colors, or Trademarks in App Titles & Store Listings:**
  * App titles, window titles, `tauri.conf.json` `productName`, PE `VERSIONINFO`, NSIS installers, and Microsoft Store / release listings must strictly use **"Desktop Mail"** and **"Desktop Calendar"**.
  * Never use **"Gmail"**, **"Google Calendar"**, or **"Google"** in app titles or package names.
  * Never use Google logos, Google app icons, or Google blue (`#1a73e8`).
* **Zero Telemetry & Zero Data Collection:** Never add analytics SDKs, tracking pixels, crash-reporting beacons, keystroke/activity logging, or third-party data collection. All credentials, emails, and calendar data must remain strictly between the local Edge WebView2 profile and Google's official servers.
* **Automated Guardrail Enforcement:** Any new feature or store metadata update must continue to pass `tests/legal-guardrails.test.js` and `cargo test --package desktop-apps-core`.

---

## 8. Visual, Layout & Interactive Quality Guardrails

* **Test Dialogs at Real Window Dimensions:** Never test fixed-size child dialogs (`welcome`, `settings`, `about`, `menu`) only at `1280x800`. Screenshot and layout geometry checks in `tests/screenshot-ui.test.js` must use the exact dimensions from `dialog_window_spec()` in `crates/core/src/host.rs` and assert zero unintended scrollbars (`scrollHeight <= clientHeight`) and unclipped action buttons.
* **Inspect Screenshots Before & After Updating Baselines:** Never run `npm run test:update-baselines` blindly. Whenever UI baselines change, visually inspect the updated PNGs and verify toggle alignment, button states, section descriptions, and brand assets.
* **Every User Action Requires Visible Feedback:** Any button invoking an async or OS-level command (e.g., `Register Associations`, `Check for Updates`, `Send test notification`) must have automated test coverage asserting **both** the IPC/backend call **and** immediate user-visible feedback (status label or disabled/progress state).
* **No Unwired Shell Bridges:** Every `window.__desktop_*` receiver defined in `shared/scripts/` must have an active caller in `crates/core/src/host.rs` and end-to-end test coverage.
* **Keep CI Fast (<1 min Warm):** Add new DOM/CSS geometry assertions to the existing parallel `--dump-dom` pool in `tests/screenshot-ui.test.js` and JSDOM suites in `tests/run-suite.js` rather than spawning extra browser or Node processes.
