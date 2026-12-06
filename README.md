# Desktop Mail & Desktop Calendar (Windows 11)

[![Release](https://img.shields.io/badge/Version-0.9.0-blue.svg)](https://github.com/developer88/desktop-mail-and-calendar/releases)
[![Rust](https://img.shields.io/badge/Rust-1.80+-orange.svg)](https://www.rust-lang.org/)
[![Tauri](https://img.shields.io/badge/Tauri-v2.0-24C8DB.svg)](https://tauri.app/)
[![Windows 11](https://img.shields.io/badge/Platform-Windows%2011-0078D4.svg)](https://www.microsoft.com/windows)
[![Privacy First](https://img.shields.io/badge/Privacy-Zero%20Telemetry-success.svg)](#-privacy--security-guarantees)
[![Changelog](https://img.shields.io/badge/Changelog-SemVer-purple.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Native-feeling, standalone Windows 11 desktop applications for **Gmail** and **Google Calendar** powered by **Tauri 2.0** and **Microsoft Edge WebView2**.

Engineered to provide a focused, lightweight desktop window for email and calendar management on Windows 11 without running a full web browser or cluttering your daily tabs.

---

## 📸 Screenshots

### Desktop Mail Main Window
*Focused Windows 11 Fluent interface for Gmail with native frameless titlebar, adaptive theme header, hamburger menu, and companion sidebar.*

![Desktop Mail Main View](docs/screenshots/desktop-mail-main.png)

### Desktop Calendar Main Window
*Crisp Windows 11 Fluent layout with full-width header controls, companion sidebar support, and emerald green theme accents.*

![Desktop Calendar Main View](docs/screenshots/desktop-calendar-main.png)

### First-Run Privacy & Welcome Dialogs
*Clear privacy notice presented immediately on first launch before signing in. Dismissing once persists across all origins and future sessions.*

| Desktop Mail Welcome | Desktop Calendar Welcome |
| :---: | :---: |
| ![Desktop Mail Welcome](docs/screenshots/desktop-mail-welcome.jpg) | ![Desktop Calendar Welcome](docs/screenshots/desktop-calendar-welcome.jpg) |

### Native Settings & System Integration
*Integrated settings modal for notifications, automatic startup at Windows login, and one-click deep-link to Windows 11 Default Apps.*

| Desktop Mail Settings | Desktop Calendar Settings |
| :---: | :---: |
| ![Desktop Mail Settings](docs/screenshots/desktop-mail-settings.jpg) | ![Desktop Calendar Settings](docs/screenshots/desktop-calendar-settings.jpg) |

---

## 🔒 Privacy & Security Guarantees

* **Zero Telemetry & Tracking:** No analytics libraries, no tracking pixels, and no diagnostic beacon calls.
* **Zero Logging:** No user activity, keystrokes, or message contents are ever logged or sent to any third party.
* **No Underlying Data Access:** The wrapper does not read, modify, or store your emails, calendar events, contacts, or passwords. Your session and credentials reside exclusively between your local Edge WebView2 sandbox and Google's official servers.
* **100% Free & Open Source:** The entire source code is transparent, auditable, and freely available on GitHub.

---

## ✨ Features & Windows 11 Integration

* **Independent Lifecycles & Single-Instance One-Window Design:** Separate standalone executables (`desktop-mail.exe` and `desktop-calendar.exe`) enforced via `tauri-plugin-single-instance`. Launching a second instance—or opening `mailto:`, `webcal://`, `webcals://`, or `.ics` files—focuses the existing window and routes in-place instead of spawning duplicate windows. Closing the application window exits the process cleanly.
* **Windows 11 Fluent Design & Multi-WebView Architecture:** Custom 32px frameless titlebar (`shell.html`) isolated from untouched Google content WebViews, native Windows 11 Mica backdrop (`DwmSetWindowAttribute`), hardware-antialiased rounded corners (`DWMWA_WINDOW_CORNER_PREFERENCE`) on floating dialogs and menus, and automatic **Windows 11 Personalization Accent Color** synchronization (`DwmGetColorizationColor`).
* **Custom Floating Menu Window:** Modern borderless floating menu (`menu.html`) with crisp `geometricPrecision` SVG icons, **Reload** (`Ctrl+R`), inline **Zoom** pill (`−` `100%` `+`), **Fullscreen** (`F11`), **Settings...**, **About**, and **Exit** (`Alt+F4`).
* **Contextual Back Button & Zero-Reload Subviews:** Standalone subviews (such as Gmail's *"View entire message"*, Print, or Calendar's `eventedit`) open in an in-window overlay `"subview"` WebView while keeping the main SPA alive underneath—clicking the contextual `← Back` titlebar button (or pressing `Alt+Left`) returns instantaneously with zero reload.
* **Multi-Account Support:** Add, switch, and remove multiple Google accounts with isolated WebView2 profile directories, Jira-style overlapping titlebar avatar stack, background unread/notification monitoring, and per-account toast attribution.
* **Native Notifications & 1-Click Join Video Call:** Bridges Web Notifications / ServiceWorker notifications to native Windows 11 `ToastGeneric` notifications, including automatic Google Meet / video call URL extraction and a **[ Join Video Call ]** toast action button.
* **Dynamic Taskbar Icons, Badges & Jump Lists:**
  * **Desktop Mail:** Renders a Telegram-style red unread counter pill badge on the taskbar icon (`1`–`999`, `K`, and `M` formatting), controllable via the **Taskbar Unread Badge** toggle in Settings (enabled by default).
  * **Desktop Calendar:** Dynamically renders the current day of the month (`1`–`31`) in emerald green (`#15803d`) on the window icon and updates across midnight (clean static "31" taskbar icon with zero dots).
  * **Windows 11 Taskbar Jump Lists (`ICustomDestinationList`):** Right-click the taskbar icon for quick actions (**New Message**, **Inbox**, **Starred**, **Sent** for Mail; **New Event**, **Go to Today**, **Day View**, **Week View** for Calendar).
* **Smart External Link Routing:** Keeps first-party Mail/Calendar navigation and auth flows in-app while routing external links, Google redirectors (`google.com/url?q=...`), `meet.google.com`, `docs/sheets/slides/drive.google.com`, `g.co`, `goo.gl`, `maps`, and cross-service links to your default Windows browser.
* **Protocol & File Associations:** Supports `mailto:` (Desktop Mail) and `webcal://`, `webcals://`, and `.ics` files (Desktop Calendar), with full Windows Settings &rarr; Default Apps registration (`RegisteredApplications`, `Capabilities`, `FriendlyAppName`).
* **High-DPI NSIS Setup Installers & 4-Tab Settings Dialog:** Setup installers with High-DPI branding bitmaps (`984×1884`), complete PE `VERSIONINFO` metadata, and a pre-warmed 4-tab Settings dialog (**General**, **Accounts**, **Privacy & permissions**, **About**) built with strict DOM APIs (`createElementNS`) for 100% Google Trusted Types CSP compliance.
* **Background Auto-Updater with SHA-256 Verification:** Automatically checks GitHub Releases in the background, downloads and verifies the official setup installer against `SHA256SUMS.txt` and PE headers, surfaces the titlebar **Update** pill once ready, and launches the verified installer on click so users review and accept the terms before upgrading.

---

## 📁 Repository Structure

```text
desktop-mail-and-calendar/
├── apps/
│   ├── desktop-mail/                   # Desktop Mail (Tauri v2 application)
│   │   ├── tauri.conf.json             # "Desktop Mail" product & bundle configuration
│   │   ├── src-tauri/                  # Rust entrypoint, commands, Win32 hooks, resources
│   │   │   ├── Cargo.toml
│   │   │   ├── build.rs                # Windows PE VERSIONINFO & icon resource compiler
│   │   │   ├── icons/                  # 1024x1024, 512x512, 256x256, 128x128, 32x32 & ICO
│   │   │   └── src/ (main.rs, lib.rs)
│   │   └── ui/                         # shell.html, dialog.html, menu.html
│   │
│   └── desktop-calendar/               # Desktop Calendar (Tauri v2 application)
│       ├── tauri.conf.json             # "Desktop Calendar" product & bundle configuration
│       ├── src-tauri/
│       │   ├── Cargo.toml
│       │   ├── build.rs                # Windows PE VERSIONINFO & icon resource compiler
│       │   ├── icons/                  # 1024x1024, 512x512, blank_1024, blank_512 & ICO
│       │   └── src/ (main.rs, lib.rs)
│       └── ui/                         # shell.html, dialog.html, menu.html
│
├── crates/
│   └── core/                           # Shared Rust library (desktop-apps-core)
│       ├── Cargo.toml
│       └── src/
│           ├── lib.rs                  # Public exports
│           ├── accounts.rs             # Multi-account persistence, avatars & badge preferences
│           ├── aumid.rs                # Windows AUMID & icon registration
│           ├── config.rs               # Window dimensions, initial URLs, first-run tracking
│           ├── icon.rs                 # Win32 GDI+ HICON badge/date renderer & IPropertyStore
│           ├── jumplist.rs             # Windows 11 Taskbar Jump Lists (ICustomDestinationList)
│           ├── navigation.rs           # URL classifier, subview detection & redirect unwrapper
│           ├── protocol.rs             # RFC 6068 mailto, webcal, .ics & CLI arg resolver
│           ├── scripts.rs              # Consolidated CSS & JS bundle builders (shell/dialog/menu)
│           ├── theme.rs                # Windows 11 accent color, Mica & DWM rounded corners
│           └── toast.rs                # Native ToastGeneric XML & meeting URL extraction
│
├── docs/
│   └── screenshots/                    # High-resolution documentation screenshots
│       ├── desktop-calendar-main.png
│       ├── desktop-calendar-settings.jpg
│       ├── desktop-calendar-welcome.jpg
│       ├── desktop-mail-main.png
│       ├── desktop-mail-settings.jpg
│       └── desktop-mail-welcome.jpg
│
├── shared/
│   ├── installer/                      # High-DPI NSIS installer wizard bitmaps (984x1884)
│   ├── scripts/
│   │   ├── account-observer.js         # Google account profile, email & avatar extractor
│   │   ├── calendar-date-observer.js   # 512x512 live calendar date renderer
│   │   ├── menu.js                     # Custom floating hamburger menu (Option 1)
│   │   ├── navigation-interceptor.js   # Client-side link routing & keyboard shortcuts
│   │   ├── notification-bridge.js      # Web/ServiceWorker notification bridge to WinRT toast
│   │   ├── titlebar.js                 # Frameless titlebar, settings modal & updater
│   │   └── unread-observer.js          # 512x512 unread badge renderer & DOM/title observer
│   └── styles/
│       ├── shell.css                   # Titlebar, floating menu & account UI styles
│       └── win11-theme.css             # Windows 11 Fluent dialog & welcome modal styling
│
├── scripts/
│   ├── build-installers.js             # NSIS setup installer compiler
│   ├── ci.ps1                          # Windows PowerShell CI pipeline
│   ├── ci.sh                           # WSL / Linux Bash CI pipeline
│   ├── generate-icons.py               # 8x supersampled 1024x1024 PNG & ICO generator
│   ├── prepare-release.js              # Release manifest and SHA256SUMS generator
│   └── rc-shim.py                      # Cross-compilation Windows RC resource shim
│
├── tests/
│   ├── about-dialog.test.js            # Trusted Types CSP & SVG logo verification
│   ├── accent-color.test.js            # Windows 11 accent color sync verification
│   ├── calendar-date-e2e.test.js       # Calendar dynamic icon & clean taskbar E2E tests
│   ├── calendar-protocol.test.js       # .ics & webcal:// protocol & installer tests
│   ├── e2e-binaries.test.js            # E2E PE executable, installer & manifest verification
│   ├── e2e-bundle.test.js              # E2E JSDOM full bundle simulation (Mail/Calendar/Auth)
│   ├── icon-assets.test.js             # 1024x1024 & 512x512 PNG/ICO asset verification
│   ├── jumplist.test.js                # Windows 11 Taskbar Jump Lists verification
│   ├── mock-dom.js                     # Strict Trusted Types DOM mock
│   ├── multi-account.test.js           # Multi-account UI & account observer tests
│   ├── notification-bridge.test.js     # Notification bridge & toast action tests
│   ├── notification-e2e-simulation.test.js # End-to-end notification simulation suite
│   ├── observers.test.js               # Unread & calendar date observer verification
│   ├── screenshot-ui.test.js           # Headless Edge visual regression & DOM geometry tests
│   ├── shell-dialog-e2e.test.js        # Dual-webview shell, floating menu & dialog E2E tests
│   └── update-notification.test.js     # Update checker & titlebar pill tests
│
├── dist/                               # Staged release executables, installers & checksums
├── AGENTS.md                           # AI agent operating guidelines & brand constraints
├── Cargo.toml                          # Cargo workspace configuration
└── package.json                        # Monorepo build, test, E2E and CI scripts
```

---

## 🛠️ Building & Testing from Source

### Prerequisites
* **Rust 1.80+** (`rustup default stable`, target `x86_64-pc-windows-msvc`)
* **Node.js 18+ & NPM** (run inside WSL per developer guidelines)
* **NSIS** (`makensis` installed for packaging setup installers)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/developer88/desktop-mail-and-calendar.git
cd desktop-mail-and-calendar
npm install
```

### 2. Run the Test Suite (Unit, UI & E2E)
The repository includes Rust unit tests, UI/CSP asset tests, full JSDOM E2E bundle execution tests, and compiled PE binary/installer E2E verification tests:
```bash
# Run all Rust unit tests + UI asset tests + E2E tests
npm test

# Run only UI & Trusted Types CSP tests
npm run test:ui

# Run only End-to-End (E2E) bundle & binary verification tests
npm run test:e2e

# Run the full local CI pipeline (format check, Rust tests, UI/E2E tests, MSVC check, release staging)
npm run ci
```

### 3. Build Executables & NSIS Installers
```bash
# Compile release binaries
npm run build:mail
npm run build:calendar

# Package NSIS setup installers and stage release artifacts
npm run build:installers
npm run release:prepare
```
The compiled portable executables and setup installers are staged in `dist/`:
* `dist/desktop-mail.exe` & `dist/desktop-mail-setup.exe`
* `dist/desktop-calendar.exe` & `dist/desktop-calendar-setup.exe`
* `dist/SHA256SUMS.txt` & `dist/release-manifest.json`

---

## ⚖️ Legal Notice, Non-Affiliation Disclaimer & Privacy Terms

The following terms are presented in the setup installers ([`shared/installer/disclaimer.txt`](shared/installer/disclaimer.txt)) and apply to all distributions of Desktop Mail and Desktop Calendar:

1. **Independent Third-Party Wrapper:** This software is an independent, open-source desktop application created solely to provide a focused, native-feeling desktop window experience for Google Workspace services on Windows 11.
2. **No Affiliation with Google:** This software has **no affiliation, connection, sponsorship, or endorsement with Google LLC, Alphabet Inc., or any of their affiliates.** "Google", "Gmail", "Google Calendar", and all related trademarks, logos, service marks, web interfaces, and intellectual property are the exclusive property of Google LLC.
3. **Privacy & Zero Data Access:**
   * The application contains strictly **zero telemetry, analytics, or background tracking**.
   * The software does **not** read, inspect, intercept, alter, or transmit your emails, calendar events, contacts, or passwords to any developer or third-party server.
   * All session credentials and data reside exclusively between your local Microsoft Edge WebView2 runtime and Google's official servers.
4. **Technical Architecture:**
   * **Standard Windows 11 Edge User-Agent:** Both applications configure the WebView2 runtime with a standard Microsoft Edge on Windows 11 `User-Agent` string (`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0`) so Google Workspace services deliver full desktop functionality without flagging the embedded WebView2 suffix.
   * **Protected Authentication Flow:** When navigating Google Accounts (`accounts.google.com`, `myaccount.google.com`, or OAuth sign-in endpoints), the injection bundle's `isAuthFlow()` guard disables custom link interception and DOM observers so sign-in pages operate undisturbed. Only the universal `shell.css` frameless window titlebar and first-run dialog remain active so you can drag, minimize, maximize, or close the window during sign-in.

---

## 📄 MIT License & Limitation of Liability

Copyright (C) 2026 Andrey Eremin. This project is licensed under the [MIT License](LICENSE).

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
