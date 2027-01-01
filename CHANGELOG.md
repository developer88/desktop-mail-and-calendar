# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - 2027-01-01

### Fixed
- **Drag-and-Drop Support:** Enabled host-level `AllowDrop = true` on `_webViewHost`, account `WebView2` instances, and `_subviewWebView` so dragging files/images into the compose window works without modifying Google web content.

### Changed
- **Lazy Subview Initialization:** Deferred `_subviewWebView` creation from startup (`ActivateAccountWebViewAsync`) to first use (`OpenSubviewAsync`), removing the idle `WebView2: about:blank` renderer process at launch (reducing baseline startup processes from 8 to 7 in Desktop Calendar).

## [1.0.0] - 2026-12-26

### Added
- **First-Run Terms & License Acceptance:** Added a mandatory Terms & License acceptance screen before loading the WebView.
- **Automated Default App & File Associations:** Added Windows default app / protocol / `.ics` file association handling with HKCU fallback and Settings integration, plus bringing the existing window to front when opening `.ics` files.

### Changed
- **First Stable 1.0.0 Release:** Removed the `-rc` suffix across manifests, binaries, installers, and documentation.
- **Native Windows Build & CI Pipeline:** Moved build, packaging, and CI scripts fully to native Windows PowerShell (`scripts/ci.ps1`) with path-scoped process shutdown during staging.
- **Settings & Visual Polish:** Centered Welcome and Settings popup windows over the main window, consolidated default app and association buttons, refined Mail's light titlebar to `#F6F8FC`, and improved Settings Accounts subtitles.
- **Architecture & Legal Guardrails:** Replaced Mail adaptive titlebar scraping with fixed light/dark colors, removed non-URL Google references, and expanded automated guardrail and security tests.

### Fixed
- **Security & Installer Hardening:** Hardened URL validation, path traversal checks, bridge scope, input bounds, runtime checks, aligned registry metadata, uninstall guards, and gated `ScreenshotHarness` behind `DEBUG`.
- **Correctness & Data Integrity:** Applied correctness and data integrity fixes across account storage and shell integrations.

## [1.0.0-rc5] - 2026-12-16

### Changed
- **Shared Fluent 2 Button Components & Elevation:** Unified `CreateStandardButton`, `CreateAccentButton`, `CreateDangerOutlineButton`, and `CreateIconTextButton` across Desktop Mail and Desktop Calendar with Windows 11 elevation bevels, optical vertical alignment, and neutral danger hover states.
- **Modular Window Architecture & Hardening:** Split `MainWindow` and `SettingsWindow` into focused partial/page components and hardened auth flow routing, single-instance IPC, zoom synchronization, ProgID registration, and background auto-update verification.
- **Calendar Jump List Cleanup:** Removed the **New Event** Jump List shortcut and associated in-page DOM automation from Desktop Calendar while keeping **Go to Today**, **Day View**, **5-Days Week**, **Week View**, and **Tasks**.

### Fixed
- **Active Account Removal & Resource Cleanup:** Fixed WebView cleanup when removing the active account and resolved resource leaks across window/icon lifecycles.

## [1.0.0-rc4] - 2026-12-13

### Added
- **Native Windows 11 (WinUI 3) Shell:** Rebuilt Desktop Mail and Desktop Calendar as native Windows 11 WinUI 3 applications with Fluent 2 styling, crisp DPI-aware window and Alt+Tab icons, and neutral Settings and Welcome dialogs.
- **Per-Account Adaptive Mail Titlebar:** Desktop Mail now shows a subtle iridescent waiting shimmer while your inbox loads, then smoothly fills the titlebar with a center-dot splash wave matching the top edge of your active Gmail theme. Each account remembers its own color and switches instantly without animation.
- **Quick-Create Event & 5-Days Week Taskbar Shortcuts:** Right-clicking Desktop Calendar on the taskbar now includes a **5-Days Week** view shortcut, and **New Event** opens the in-page quick-create event popup directly on your calendar (automatically switching from Tasks back to the calendar view when needed).
- **Polished Account Switcher & Settings:** Added overlapping circular profile avatars in the titlebar with smooth hover transitions, unclipped active rings, and click-anywhere account cards in Settings.

### Fixed
- **Google Sign-In & Profile Avatars:** Kept all Google sign-in and verification redirects inside the app window, cleared stale unread indicators on signed-out accounts, and ensured real account photos are cached instead of decorative rings.
- **Titlebar Alignment & Taskbar Unread Badge:** Eliminated the 1px gap beneath the window close/minimize/maximize buttons, rendered the Mail unread badge at exact native DPI size, and prevented Settings tabs from blinking when toggling privacy or account options.

## [1.0.0-rc3] - 2026-12-12

### Added
- **Desktop Calendar Tasks Shortcut & Global Hotkey:** Added a **Tasks** shortcut to the Desktop Calendar taskbar right-click Jump List and a dedicated global keyboard shortcut (`Win+Alt+T`, customizable in Settings) to jump directly to your Tasks view.
- **Adaptive Titlebar Theme & Loading Shimmer:** Desktop Mail and Desktop Calendar now synchronize their titlebar colors with your active light, dark, or custom Gmail background theme and display a subtle Fluent loading shimmer while pages load.

### Fixed
- **Frameless Dialog & Menu Borders:** Enabled window transparency on frameless Settings, About, Welcome, and floating menu windows to eliminate the thin Windows 11 DWM 1px top accent line.
- **Desktop Mail Unread Count & Startup Notifications:** Isolated unread count tracking to the top-level Inbox (ignoring other folders/labels) and suppressed noisy startup notification bursts when opening the app.
- **Pre-Release Update Detection:** Fixed SemVer pre-release version ordering in the update checker so newer release candidates and `1.0.0` releases are detected accurately.

## [1.0.0-rc2] - 2026-12-10

### Changed
- **HiDPI Avatars & Dialog Polish:** Upgraded titlebar account avatars for crisp high-DPI rendering, refined Mail unread indicator dots, and increased Settings/About dialog height with cleaner corner and close-button spacing.
- **Workspace Version Sync & Documentation:** Added `npm run version:sync` (`scripts/sync-version.js`) to keep all workspace manifests in sync and updated `README.md` authentication and legal documentation.

### Fixed
- **External Link Routing:** Improved external link interception and routing to the user's default web browser.

## [1.0.0-rc1] - 2026-12-08

### Added
- **Background Auto-Updater:** Added silent background installer staging with SHA-256 verification and a one-click **Restart to Update** titlebar pill.
- **Global Keyboard Hotkeys:** Added system-wide global hotkeys (`Win+Alt+M` for Mail compose, `Win+Alt+C` for Calendar) with enable/disable toggles and custom shortcut configuration in Settings.
- **Windows 11 Fluent 2 Settings & Floating Menu:** Redesigned Settings into a 4-tab Fluent 2 dialog (`General`, `Accounts`, `Privacy & permissions`, `About`), added modal window locking, and replaced the native Win32 popup menu with a custom floating WebView menu.
- **In-Window Overlay Subviews & Jump Lists:** Added single-instance enforcement, contextual titlebar Back / `Alt+Left` navigation for standalone subviews, and Windows 11 taskbar Jump Lists (`New Message`, `New Event`).
- **Taskbar Unread Badge Toggle:** Added a Settings toggle to show or hide the Desktop Mail taskbar unread badge.

### Changed
- **Architecture & Security Hardening:** Deduplicated Mail and Calendar Rust hosts into `crates/core`, split `titlebar.js` into modular scripts with Rust GDI+ icon rendering, serialized `document.title` IPC via `cmd-bus.js`, and tightened Tauri capability boundaries.

## [0.9.0] - 2026-11-27

### Added
- **Multi-Account Support (Desktop Mail & Desktop Calendar):** Each account runs in its own isolated WebView2 profile within the main window, persisting active account and profile list across restarts while keeping non-active accounts alive in the background for live unread counts and notifications.
- **Titlebar `+` Button & Jira-Style Avatar Stack:** Added a `+` button next to the hamburger menu; when 2 or more accounts are configured, a fixed-order overlapping circular avatar stack appears between `+` and the menu button for instant one-click switching.
- **Settings "Accounts" Tab:** Dedicated Accounts section in Settings to view all accounts, switch accounts, add new accounts, or remove accounts.
- **Aggregated Mail Unread Badge:** Desktop Mail sums unread message counts across all accounts for the window title, taskbar icon badge, and taskbar overlay badge.
- **Multi-Account Notifications:** Notifications fire from all accounts with the account's circular avatar and account attribution (`Inbox · <account>` / `Calendar · <account>`), and clicking a notification restores the window and switches directly to that account.
- **Windows 11 Mica Titlebar & Visual Regression Suite:** Enabled Windows 11 Mica backdrop on the frameless shell, pre-warmed child dialog windows for instant opening, and added baseline PNG pixel-diff visual regression and dual-webview E2E tests.

### Changed
- **Isolated Multi-WebView Shell Architecture:** Separated the 32px frameless titlebar (`shell.html`), native Windows popup menu, and modal dialogs (`dialog.html`) into dedicated webviews completely isolated from untouched Google Mail and Google Calendar content.

### Fixed
- **External Google Links Routing:** Google Meet, Docs, Sheets, Slides, Drive, YouTube, and cross-service links clicked inside Mail or Calendar now open in the user's default browser instead of navigating inside the app.
- **Calendar Event Editor Clearance & Shell Polish:** Polished Calendar event-edit clearance, titlebar update pill alignment, dialog scroll reset, and build-time auto-closing of running app instances.

## [0.8.0] - 2026-11-23

### Added
- **1-Click "Join Video Call" Toast Action:** Added direct 1-click video call join button to Google Calendar event reminder toast notifications. Automatically parses meeting URLs (Google Meet, Zoom, Microsoft Teams, Webex) and opens them immediately in the user's default browser alongside the "Open Calendar" window restoration action.
- **Calendar File & Protocol Associations (`.ics` & `webcal://`):** Registered `.ics` iCalendar file and `webcal:` / `webcals:` URL protocol handlers in the Windows Shell and NSIS installer (`RegisteredApplications` / `Capabilities`). Desktop Calendar automatically intercepts and opens imported calendar events.
- **Windows 11 Personalization Accent Color Synchronization:** Dynamically synchronizes application UI accents (titlebar controls, active indicators, modals, toggles) with native Windows 11 personalization settings via `DwmGetColorizationColor` with registry fallbacks, strictly scoped to wrapper UI elements without touching Google Workspace DOM.
- **NSIS Installer Legal Disclaimer Agreement:** Added explicit legal disclaimer agreement step to setup installers clarifying independent third-party wrapper status and non-affiliation with Google LLC.

### Changed
- **Streamlined Desktop Calendar Titlebar:** Aligned Desktop Calendar's window title bar with Desktop Mail's clean transparent design, eliminating backdrop blur edge artifacts and border lines.

## [0.7.0] - 2026-11-19

### Added
- **Native Windows 11 `ToastGeneric` Notifications:** Replaced legacy toast rendering with native WinRT `ToastGeneric` XML notifications featuring `appLogoOverride` app icons, structured title/body/attribution (`Inbox` / `Mail` / `Calendar`), foreground `"Open Mail"` / `"Open Calendar"` action buttons, tag-based replacement, and click-to-focus window restoration.

### Changed
- **High-DPI Unread Badge & Settings Polish:** Upgraded the Mail taskbar unread overlay badge to a crisp High-DPI charcoal dark style, enlarged app icons and unread overlay dot, and moved the **Send test notification** button inside the Desktop Notifications settings card.

### Fixed
- **AUMID Header Icons & Start Menu Shortcut Binding:** Registered standalone `app.png` and `app.ico` icons with `IconBackgroundColor = "0"` in `HKCU\Software\Classes\AppUserModelId` and stamped `System.AppUserModel.ID` (`VT_LPWSTR`) onto Start Menu `.lnk` shortcuts so Windows 11 displays the proper app icon in toast headers and Action Center.
- **Unified Notification Bridge Routing:** Removed the `plugin:notification|notify` bypass in `shared/scripts/notification-bridge.js` so all Mail and Calendar web notifications route consistently through the native Windows toast renderer.

## [0.6.0] - 2026-11-17

### Added
- **Native Windows Toast Notifications for Desktop Mail & Desktop Calendar:** Complete W3C `Notification` and `ServiceWorkerRegistration.showNotification` bridge injecting granted permissions and forwarding web notifications to Windows 10/11 Action Center native toasts. Clicking a toast notification unminimizes, focuses, and brings the application window to the foreground.
- **Dual-Trigger Unread Email Observer Fallback:** Added background unread observer fallback that fires native notifications when unread email counts increase even if web push notifications are suppressed by browser tab state or account settings.
- **Enabled Notifications by Default:** Desktop notifications are now enabled by default across both Desktop Mail and Desktop Calendar with customizable toggles in the Settings dialog.

### Fixed
- **Titlebar Update Pill Alignment & Compact Styling:** Refined vertical alignment, pill padding, typography, and contrast for the titlebar **↑ Update** pill, ensuring seamless integration with Windows 11 Fluent titlebar controls.

## [0.5.0] - 2026-11-16

### Added
- **Chrome-Style Non-Intrusive Update Notifications:** Lightweight background release checker periodically queries GitHub Releases API and displays a subtle, compact **↑ Update** pill directly in the window titlebar controls. Clicking the pill directly opens the GitHub release download page.
- **Redesigned Offline & Error Splash Screens:** Replaced generic vector outlines with official high-resolution branded vector icons (warm tactile orange envelope for Mail, emerald binder with silver rings and bold "31" for Calendar). Structured around a modern centered Fluent card with soft elevation shadows, offline status badge callout, comfortable spacing, and primary action buttons.
- **Ko-fi Support Badge in About Dialog:** Added official **Buy Me a Coffee** Ko-fi badge and link to the About tab of the Settings modal, constructed safely via standard DOM APIs to ensure 100% compliance with Google's strict Trusted Types Content Security Policy.
- **Robust Setup Installer Reinstalls & Upgrades:** Setup installers now forcefully close running app instances and WebView2 child processes via `taskkill.exe`, unlock and remove existing binaries with a retry mechanism, enforce `SetOverwrite on`, and package the freshest compiled binaries directly from `target/release`.

## [0.4.0] - 2026-11-15

### Added
- **Dynamic Window Caption, Alt-Tab & Task Manager Calendar Date:** Today's live date (`1`–`31`) is dynamically rendered on the window caption/title bar badge in the app, and dynamically set on the window via Win32 `WM_SETICON` (`ICON_BIG`, `ICON_SMALL`) and `GCLP_HICON`/`GCLP_HICONSM` with a High-DPI 256×256 icon so Alt-Tab switcher and Task Manager display today's actual date.
- **Clean Static Taskbar Icon for Desktop Calendar:** Restored clean official emerald green calendar with the "31" number for the taskbar icon, removing unsightly corner overlay dots/badges.
- **Installer Active Process Termination:** NSIS setup installers now terminate running application instances before file extraction during setup (`.onInit` and `Install` section), preventing file lock errors (`ERROR_SHARING_VIOLATION`) and guaranteeing seamless reinstalls and upgrades.
- **Offline UI Screenshot Test Suite:** Added comprehensive headless browser UI screenshot test suite (`tests/screenshot-ui.test.js`) validating 10 distinct UI states across Desktop Mail and Desktop Calendar (titlebars, dynamic calendar dates, welcome dialogs, settings, about modals) without requiring live Google services.
- **Dynamic Calendar Date & Clean Taskbar E2E Test Suite:** Added `tests/calendar-date-e2e.test.js` verifying dynamic date icon generation, Alt-Tab icon setting, in-app title bar date badge rendering, and clean static 31 taskbar icon configuration.
- **Release Naming Standardization:** Standardized GitHub release titles to strictly version-only format (e.g., `0.4.0`) per project guidelines in `AGENTS.md`.

## [0.3.1] - 2026-11-15

### Added
- **First-Run Welcome Screen Before Sign-In:** Welcome dialog is now presented immediately on initial launch before Google account sign-in on `accounts.google.com`. Once dismissed, it never reappears across origins or future app launches (persisted in `%LOCALAPPDATA%`).
- **Universal Shell Stylesheet:** Extracted native frameless titlebar and first-run dialog styles into `shared/styles/shell.css`, allowing controls and dialogs to render safely on sign-in pages without interfering with Google's authentication inputs.
- **High-Resolution Documentation Screenshots:** Embedded crisp, up-to-date screenshots into `README.md` showcasing Desktop Calendar main view, Desktop Mail and Desktop Calendar welcome dialogs, and the native Windows 11 Settings modals.

### Fixed
- **Google Calendar Window Width & Header Layout:** Increased default window width to 1380px (min width 800px, min height 600px), ensuring all header elements, user profile avatar, and action controls fit without horizontal cutoff.
- **Fixed CSS Transform Containing Block Bug:** Replaced `body` CSS transform with top margin in `win11-theme.css`, eliminating the CSS Transform Level 1 containing-block glitch that previously disrupted Google Calendar's companion sidebar and drawer coordinates.

## [0.3.0] - 2026-11-14

### Added
- **Windows 11 Default Apps Integration & Friendly Naming:** Registered `Software\Classes\Applications\<app>` and ProgID application metadata so Windows 11 Settings -> Default Apps and protocol pickers display friendly names ("Desktop Mail" and "Desktop Calendar") for `mailto:`, `webcal:`, and `.ics` files.
- **Ultra High-DPI NSIS Installer Wizard Graphics:** Upgraded installer sidebar wizard branding graphics to 6x High-DPI resolution (984×1884 uncompressed 24-bit bitmaps) with `ManifestDPIAware true` for razor-sharp rendering on 4K/high-DPI monitors.
- **Restored Dual Packaging in Release Pipeline:** Automated generation of both standalone portable binaries (`desktop-mail.exe`, `desktop-calendar.exe`) and setup installers (`desktop-mail-setup.exe`, `desktop-calendar-setup.exe`) alongside `SHA256SUMS.txt` and `release-manifest.json`.
- **Complete PE Resource Information:** Full Win32 `VERSIONINFO` metadata (ProductName, FileDescription, CompanyName, LegalCopyright, FileVersion, ProductVersion) across all binaries and setup installers so Windows File Properties -> Details is 100% complete.
- **Strict Brand Independence & Internal Workspace Refactoring:** Fully renamed internal directory names and variables to `desktop-mail` and `desktop-calendar` to eliminate Google trademarks from code identifiers; introduced `AGENTS.md` guidelines.
- **Comprehensive End-to-End (E2E) Test Suite:** Added end-to-end test coverage for full app lifecycles, Trusted Types CSP DOM safety, authentication flow guards, PE binary headers, and installer registry validation.

## [0.2.0] - 2026-11-12

### Added
- **Telegram-Style Taskbar Unread Counter Badge:** Dynamic unread email counter rendered on the Desktop Mail taskbar icon and overlay badge (supporting `1`–`999`, `K`, and `M` formatting).
- **Dynamic Calendar Date Icon:** Desktop Calendar automatically renders the current day of the month (`1`–`31`) in emerald green on its taskbar icon and updates across midnight.
- **High-Definition 1024×1024 & 512×512 Icon Suite:** Redesigned tactile orange envelope (Mail) and emerald green desk calendar (Calendar) icons at 1024×1024 and 512×512 resolutions, plus multi-size Windows `.ico` bundles.
- **Windows Shell & Jump List Metadata:** Embedded `VERSIONINFO` (`FileDescription`, `ProductName`) and Win32 `IPropertyStore` relaunch properties so taskbar right-click Jump Lists display "Desktop Mail" and "Desktop Calendar".
- **Automated UI & Asset Verification Suite:** Added CI tests enforcing Trusted Types CSP compliance, 1024×1024 icon asset dimensions, and observer configurations.

### Fixed
- **About Dialog Trusted Types CSP Compliance:** Rebuilt About dialog vector logos using strict DOM `createElementNS` APIs without `.innerHTML`.
- **Google Calendar Offline Sync & Navigation:** Inverted domain matching to allow the full Google ecosystem in-app while unwrapping external redirect URLs to the default browser; added automatic recovery for corrupt offline IndexedDB state.
- **Native Window Open Semantics:** Removed `window.open` monkey-patching so popup and print windows retain native browser semantics.
- **Adaptive Titlebar & Caption Controls:** Improved luminance detection, contrast drop-shadows, and sidebar/companion panel layout isolation.

## [0.1.0] - 2026-11-11

### Added
- **Desktop Mail Application:** Standalone, lightweight Windows 11 desktop app for Gmail powered by Tauri 2.0 and Microsoft Edge WebView2.
- **Desktop Calendar Application:** Standalone, lightweight Windows 11 desktop app for Google Calendar with dedicated window lifecycle.
- **Windows 11 Fluent Titlebar:** Custom frameless titlebar matching Windows 11 design guidelines, supporting Snap Assist, window dragging, minimize, maximize/restore, and close.
- **First-Run Welcome Splash:** Transparent introduction overlay outlining the open-source wrapper architecture and zero-telemetry privacy guarantees.
- **System Tray Integration:** Background daemon with minimize-to-tray capability, dynamic unread email badge counter on both Taskbar and Tray, and quick context menu.
- **In-App Update Checker:** Direct integration with GitHub Releases API in Settings to notify users when a new version is available with a 1-click external download link.
- **Configurable Protocol Handler:** Optional toggle in Settings -> General (off by default) to intercept and route `mailto:` links into Desktop Mail or `webcal:` calendar subscription links into Desktop Calendar.
- **Privacy & Security Architecture:**
  - 100% untouched Google Authentication & OAuth flow with no DOM alterations or script hooks during sign-in.
  - Zero analytics, zero telemetry beacons, and zero local activity logging.
  - Top-level subframe guard preventing duplicate UI injection inside embedded child iframes (Meet, Tasks, Keep).
- **Packaging & Distribution:**
  - Automated NSIS setup installers (`desktop-mail-setup.exe` and `desktop-calendar-setup.exe`, ~4 MB each).
  - MIT open-source license with explicit all-caps warranty and limitation of liability disclaimer.
