# Agent Operating Guidelines & Project Rules

This document specifies mandatory rules, design constraints, and operational guidelines for all AI agents working on the `desktop-google-apps` (Desktop Mail & Desktop Calendar) repository.

---

## 1. Release & Tag Management Rules

* **Release Titles Strictly Version-Only:** GitHub release names and titles must be solely the version string (e.g. `0.3.1`, `0.3.2`), **NOT** prefixed with application names or 'v' (never `Desktop Mail & Desktop Calendar v0.3.1`).
* **Never Touch Past Releases:** Once a GitHub release is published, **do not** delete, re-upload, retag, or overwrite it unless the user explicitly and unambiguously requests a new release publish. Do not touch or rename past releases; this requirement applies to all subsequent releases.
* **Push to Main:** All subsequent bug fixes, UI improvements, installer updates, and test expansions must be committed to the repository and pushed directly to `origin/main` without altering existing release assets.
* **Always Compile WinUI 3 Apps & Setup Installers:** Local builds (`npm run dist:winui`) must compile and stage both WinUI 3 applications (`dist/desktop-mail/`, `dist/desktop-calendar/`) and setup installers (`dist/desktop-mail-setup.exe`, `dist/desktop-calendar-setup.exe`) alongside `SHA256SUMS.txt` and `release-manifest.json`. For visual/debug verification, `npm run dist:winui:debug` builds `dist-debug/` with `--debug-preview` baked in (always-on Update pill and Debug Preview links in Settings -> About). During the build/staging process, automatically close **only** `desktop-mail.exe` / `desktop-calendar.exe` instances running from `dist\` or `dist-debug\` (matched by full executable path), never installed user copies, so staged binaries are never locked.
* **Zero Modification Inside Google Web Pages:** Never inject CSS, modify DOM elements, or auto-dismiss Google alerts/toasts inside `mail.google.com` or `calendar.google.com` (including `new event` / `eventedit` pages). Keep the WinUI 3 shell (`winui/DesktopApps.Core/`), popup menu, and dialogs strictly isolated from the untouched Google WebView2 content.
* **Exclude Standalone Executables from Releases:** For all future GitHub releases (when explicitly instructed by the user), **DO NOT add standalone/portable `.exe` zips or binaries to releases**. Release assets must strictly include only the setup installers (`desktop-mail-setup.exe`, `desktop-calendar-setup.exe`), `SHA256SUMS.txt`, and `release-manifest.json`.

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
  * **Desktop Mail:** Telegram-style vivid red pill unread counter badge (`#eb4034`) rendered on the top-right corner of the taskbar overlay badge (formatting `1`–`999`, `K`, and `M`).
  * **Desktop Calendar:** When the application runs, it dynamically renders today's live day of the month (`1`–`31`) directly onto the white calendar card for the window/Alt-Tab icon. **Strictly no dot or corner overlay badges on Desktop Calendar** (never display the day as an overlay dot). If dynamic main taskbar icon modification is not natively supported by the Windows shell, the static "31" icon is displayed cleanly without any dots.

---

## 3. Toolchain & Environment (Native Windows)

* **Native Windows Execution:** Build, packaging, and CI scripts run directly on Windows via PowerShell (`scripts/ci.ps1`), `dotnet`, `makensis.exe` (NSIS), `node`, and `npm`. Do not introduce `wslpath` conversions or WSL-only `/mnt/c/` cache glue into build or CI scripts.
* **WinUI 3 (.NET 8) + Node Stack:** The repository is 100% WinUI 3 (`.NET 8 SDK` + `Windows App SDK 1.8`) with Node.js build/packaging/guardrail scripts (`winui/`, `scripts/`, `tests/`). Rust and Tauri 2 have been completely removed—do not reintroduce Rust, Cargo, or Tauri dependencies.

---

## 4. Google Trusted Types CSP & DOM Hygiene

* **Zero `innerHTML` Assignment:** Google Workspace pages enforce strict Trusted Types CSP policies (`This document requires 'TrustedHTML' assignment`).
  * **Never** assign to `.innerHTML` or `.outerHTML`.
  * **Never** call `insertAdjacentHTML`.
  * Any assignment to `.innerHTML` will throw a fatal `TypeError`.
* **Pure DOM APIs:** Always construct elements in injected browser scripts (`winui/DesktopApps.Core/ContentScriptLoader.cs` and its JS content scripts) using `document.createElement(...)` and `document.createElementNS('http://www.w3.org/2000/svg', ...)`.

---

## 5. Windows 11 Shell, Default Apps, & Installer Standards

* **Complete PE & Installer Metadata:**
  * Every executable and installer must have complete, valid `VERSIONINFO` metadata (`ProductName`, `FileDescription`, `CompanyName`, `LegalCopyright`, `FileVersion`, `ProductVersion`).
  * Never leave Windows File Properties -> Details blank.
* **Installer High-DPI Awareness:**
  * NSIS installers must specify `ManifestDPIAware true` and use crisp 24-bit branding graphics (`shared/installer/wizard_mail.bmp` and `shared/installer/wizard_cal.bmp`). Never use pixelated low-res default 16-color NSIS bitmaps.
* **Windows Default Apps & Protocol Associations:**
  * The installer must register `RegisteredApplications`, `Capabilities`, and URL protocol associations:
    * **Desktop Mail:** `mailto:` URL protocol and `Clients\Mail\Desktop Mail`.
    * **Desktop Calendar:** `webcal:`, `webcals:`, and `.ics` file associations.
  * This ensures Windows Settings -> Default Apps suggests Desktop Mail and Desktop Calendar when configuring email and calendar handlers.
* **Dynamic Taskbar Icon Rule:**
  * Never set `PKEY_APP_USER_MODEL_RELAUNCH_ICON_RESOURCE` on windows that use dynamic `WM_SETICON` updates. Setting that property forces Windows 11 Taskbar to lock to the executable's static icon resource, suppressing dynamic calendar date updates.
* **Alt+Tab & Window Icons:**
  * Always call `appWindow.SetIcon(BrandAssets.EnsureAppIcoPath(config))` on **every** window (`MainWindow`, `SettingsWindow`, `WelcomeWindow`) so Alt+Tab and Taskbar thumbnails always display the app icon.
* **Native Pixel-Size Taskbar Badges:**
  * Render `CreateMailUnreadOverlayHIcon` at exact native `GetSystemMetrics(SM_CXSMICON)` pixel size (`16px`–`32px`) so taskbar unread badges never appear blurred.
* **Caption Button & Titlebar Height Sync:**
  * Always sync Row 0 and `_titleBarGrid.Height` to `_appWindow.TitleBar.Height / scale` in `UpdateCaptionButtonsInset()` to prevent any 1px white line under the native caption buttons.

---

## 6. Verification & Test Discipline

* **Run CI Before Reporting Completion:** Always run `npm run ci` (native Windows `scripts/ci.ps1`) and verify 100% passing checks across:
  1. `npm audit`
  2. `npm run dist:winui` & `npm run dist:winui:debug`
  3. `npm run test:dotnet` (`dotnet test`, including `VisualBaselineTests` & `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>` in `DesktopApps.Core.csproj`)
  4. `npm run test:ui` (legal guardrails, CI config, icon assets, installer scripts)
  5. `npm run test:e2e` (compiled binaries, PE metadata, NSIS installers)
* **Debug Build Verification:** Run `npm run dist:winui:debug` when verifying `--debug-preview` builds (`dist-debug/`).
* **Never Report Completion Without Verification:** Always verify changes with command execution and test output.
* **Mandatory Test Coverage for Every Single Change:** No change—whether a new feature, bug fix, UI adjustment, refactor, or installer/packaging update—may be shipped without corresponding automated test coverage:
  * **Unit, Integration & Visual Baseline Tests:** Every code change must add or update unit/integration tests (`winui/DesktopApps.Core.Tests/` and/or `tests/`) and `VisualBaselineTests` for any UI/layout/visual change.
  * **No Untested Changes:** A task is incomplete if the modified or added behavior is not exercised by passing automated tests.
* **CI & Test Performance Guardrails:**
  * **Unified Runner (`tests/run-suite.js`):** Register every new `tests/*.test.js` in `test:ui` or `test:e2e` in `package.json` (enforced by `tests/ci-config.test.js`).
  * **LF Line Endings on `scripts/ci.sh`:** Never commit CRLF line endings to `scripts/ci.sh` (enforced by `.gitattributes` and `tests/ci-config.test.js`).

---

## 7. Trademark, Legal, Privacy & Login Guardrails (Mandatory)

All future updates, code changes, installers, and store/release listings (including Microsoft Store submissions) must strictly enforce the following legal and trademark guardrails:

* **No Ad-Blocking or Google DOM Edits:** Never inject CSS, modify DOM elements, hide or block ads/promotional widgets, or auto-dismiss Google alerts/toasts inside `mail.google.com` or `calendar.google.com`. Read-only title/badge observers and link-routing listeners are permitted; DOM mutation inside Google web pages is strictly prohibited.
* **No Bots, Scraping, or `accounts.google.com` Scripts:** Never implement automated bots, background data scraping, or automated form submission against Google services. Never inject or execute custom scripts, observers, or stylesheets on `accounts.google.com`, `myaccount.google.com`, or OAuth sign-in endpoints (`NavigationPolicy.IsAuthFlow` must keep authentication flows 100% untouched).
* **Login & Auth Flow Routing (`NavigationPolicy.IsAuthFlow`):** Auth flow detection must cover country-TLD Google auth hosts (`accounts.google.*`, `myaccount.google.*`), `gds.google.com`, `consent.google.*`, `accounts.youtube.com`, `/accounts/*` cookie-sync redirects (e.g. `www.google.de/accounts/SetSID`), and keep any `IsGoogleHost` redirect during an active auth flow inside the WebView. Never kick login or password completion out to the external browser.
* **No Google Logos, Colors, or Trademarks in App Titles & Store Listings:**
  * App titles, window titles, `.csproj` `Product`/`AssemblyTitle`, PE `VERSIONINFO`, NSIS installers, and Microsoft Store / release listings must strictly use **"Desktop Mail"** and **"Desktop Calendar"**.
  * Never use **"Gmail"**, **"Google Calendar"**, or **"Google"** in app titles or package names.
  * Never use Google logos, Google app icons, or Google blue (`#1a73e8`).
* **Zero Telemetry & Zero Data Collection:** Never add analytics SDKs, tracking pixels, crash-reporting beacons, keystroke/activity logging, or third-party data collection. All credentials, emails, and calendar data must remain strictly between the local Edge WebView2 profile and Google's official servers.
* **Automated Guardrail Enforcement:** Any new feature or store metadata update must continue to pass `tests/legal-guardrails.test.js` and `npm run test:dotnet`.

---

## 8. WinUI 3 Shared Components, Layout & User-Reported UI Rules (Mandatory)

All UI work must follow pure Windows 11 Fluent Design best practices and respect these strict rules derived from user feedback:

* **Shared Components First (Never Hardcode Duplicate UI):** Reuse `TitleBarAccountStack`, `FluentStyles.CreateIconTextButton` (optical vertical alignment), `CreateStandardButton`, `CreateDangerOutlineButton`, and `CreateAccentButton` across Desktop Mail and Desktop Calendar. Never hardcode inline icon+text stacks or per-app account switchers.
* **Titlebar Account Stack & Avatars:**
  * **True Jira-Style Overlap:** Render avatars in reverse order inside a `Grid` with `ZIndex = 20 - i` so each subsequent circle tucks cleanly beneath the previous one.
  * **Unclipped Active Ring & Hover:** Use an unclipped `30x30` `Button` (`CornerRadius(0)`) with the `27x27` active ring (`24x24` separator) fully inside so circles are never clipped and hover animations never look jagged.
  * **Real Avatar Images:** Render cached `avatars/` images inside a `21x21` `Border` (`CornerRadius(10.5)`) + `Image` (`Stretch.UniformToFill`) + `DefaultEdgeUserAgent` (never `ImageBrush` on `Ellipse`).
  * **Zero Blink on State Updates:** Update active ring and unread dot **in-place** (`_itemRefs`) without clearing/rebuilding `_avatarStack` on unrelated settings changes or account switches.
  * **No Stale Unread Dots:** Clear stale `UnreadCount` on startup and on `UrlCategory.Auth`; logged-out accounts must never display a red unread dot.
* **Titlebar Colors & Animation:** Both Desktop Mail and Desktop Calendar use 2 fixed titlebar colors — `#F6F8FC` light / `#1F1F1F` dark for Mail, and `#F8FAFD` light / `#1F1F1F` dark for Calendar — transitioning with 260ms `FluentStyles.AnimateBrushColor`. Do not scrape/sample screenshots via `CapturePreviewAsync`, poll header styles every 2 seconds, or run shimmer/splash-wave animations.
* **Dialogs & Neutral Surfaces:** Never use `MicaBackdrop` on `WelcomeWindow` or `SettingsWindow` (desktop wallpaper tint bleeds red/orange into Calendar's emerald theme and makes controls look overly contrasted/cheap); use neutral `#F3F3F3` / `#202020` surfaces with `#FFFFFF` / `#2B2B2B` cards.
* **Buttons, Update Pill & Buy Me a Coffee:**
  * Use Windows 11 elevation bevel brushes (`CreateControlElevationBrush` / `CreateAccentElevationBrush`) on buttons and `_updatePill`.
  * Provide explicit `PointerOver`/`Pressed` brushes on `_updatePill` so it never turns white/invisible on hover, and verify optical icon+text vertical alignment.
  * Keep `CreateDangerOutlineButton` hover neutral (no aggressive colored hover flash).
  * Render `Buy me a coffee` as a crisp native XAML vector pill (`CornerRadius(18)`), never a pixelated or clipped raster PNG.
* **Silent Auto-Update Flow:** Background update checker silently downloads the installer when available; clicking the titlebar Update pill closes the app, runs the installer in silent mode, and re-launches the app once installed.
* **Settings UX & Shortcut Recorder:**
  * Never use `TextBox` for shortcut recording (draws an `X` clear button and purple underline); use a clean `Button` keycap recorder.
  * Never call `SelectTab(...)` to rebuild whole Settings pages on Privacy reset or Account switch/remove; update toggles and `accountsListPanel` in-place to avoid whole-section blinks.
  * Wrap Debug Visual Preview links cleanly in a 2x2 `Grid` so `"Reset to Live View"` never clips.
* **Floating Menu Density:** Keep compact `216px` width and `30px` row height with crisp `14px` vector icons (never oversized or pixelated).
