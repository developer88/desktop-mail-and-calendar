# Desktop Mail & Desktop Calendar (Windows 11)

[![Release](https://img.shields.io/badge/Version-1.0.0--rc6-blue.svg)](https://github.com/developer88/desktop-mail-and-calendar/releases)
[![.NET](https://img.shields.io/badge/.NET-8.0-512BD4.svg)](https://dotnet.microsoft.com/)
[![WinUI 3](https://img.shields.io/badge/WinUI-3%20(Windows%20App%20SDK%201.8)-0078D4.svg)](https://learn.microsoft.com/en-us/windows/apps/winui/winui3/)
[![Windows 11](https://img.shields.io/badge/Platform-Windows%2011-0078D4.svg)](https://www.microsoft.com/windows)
[![Privacy First](https://img.shields.io/badge/Privacy-Zero%20Telemetry-success.svg)](#-privacy--security-guarantees)
[![Changelog](https://img.shields.io/badge/Changelog-SemVer-purple.svg)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

Native-feeling, standalone Windows 11 desktop applications for **Gmail** and **Google Calendar** powered by **WinUI 3 (Windows App SDK 1.8)** and **Microsoft Edge WebView2**.

Engineered to provide a focused, lightweight desktop window for email and calendar management on Windows 11 without running a full web browser or cluttering your daily tabs.

---

## 📸 Screenshots

### Desktop Mail Main Window
*Focused Windows 11 Fluent interface for Gmail with native frameless titlebar, light/dark theme-synced header, hamburger menu, and companion sidebar.*

![Desktop Mail Main View](docs/screenshots/desktop-mail-main.png)

### Desktop Calendar Main Window
*Crisp Windows 11 Fluent layout with full-width header controls, companion sidebar support, and emerald green theme accents.*

![Desktop Calendar Main View](docs/screenshots/desktop-calendar-main.png)

### First-Run Terms, Privacy & Welcome Dialogs
*Clear privacy summary and mandatory license/non-affiliation acceptance screen (`Accept & Continue` / `Decline & Exit`) presented on first launch before any WebView loads. Accepting persists across future sessions.*

| Desktop Mail Welcome | Desktop Calendar Welcome |
| :---: | :---: |
| ![Desktop Mail Welcome](docs/screenshots/desktop-mail-welcome.png) | ![Desktop Calendar Welcome](docs/screenshots/desktop-calendar-welcome.png) |

### Native Settings & System Integration
*Integrated 4-tab WinUI 3 Settings window for notifications, global keyboard shortcuts, multi-account management, privacy permissions, automatic startup at Windows login, and a consolidated **Set as Default** button for Windows 11 Default Apps.*

| Desktop Mail Settings | Desktop Calendar Settings |
| :---: | :---: |
| ![Desktop Mail Settings](docs/screenshots/desktop-mail-settings.png) | ![Desktop Calendar Settings](docs/screenshots/desktop-calendar-settings.png) |

---

## 🔒 Privacy & Security Guarantees

* **Zero Telemetry & Tracking:** No analytics libraries, no tracking pixels, and no diagnostic beacon calls.
* **Zero Logging:** No user activity, keystrokes, or message contents are ever logged or sent to any third party.
* **No Underlying Data Access:** The wrapper does not read, modify, or store your emails, calendar events, contacts, or passwords. Your session and credentials reside exclusively between your local Edge WebView2 sandbox and Google's official servers.
* **100% Free & Open Source:** The entire source code is transparent, auditable, and freely available on GitHub.

---

## ✨ Features & Windows 11 Integration

* **Independent Lifecycles & Single-Instance One-Window Design:** Separate standalone executables (`desktop-mail.exe` and `desktop-calendar.exe`) enforced via a named Windows mutex & pipe (`SingleInstanceManager`). Launching a second instance—or opening `mailto:`, `webcal://`, `webcals://`, or `.ics` files—focuses the existing window and routes in-place instead of spawning duplicate windows. Closing the application window exits the process cleanly.
* **Windows 11 Fluent 2 Design & Native WinUI 3 Architecture:** Native WinUI 3 frameless titlebar isolated from untouched Google content WebViews, neutral Fluent 2 cards and elevation bevels across dialogs (`WelcomeWindow`, `SettingsWindow`) with shared, optically centered button components (`FluentStyles`), and smooth 260ms light/dark titlebar transitions (fixed `#F6F8FC` / `#1F1F1F` for Mail; `#F8FAFD` / `#1F1F1F` for Calendar).
* **Native Floating Menu (`Flyout`):** Compact `216px` WinUI 3 menu with crisp vector icons, **Reload** (`Ctrl+R`), inline **Zoom** pill (`−` `100%` `+`), **Fullscreen** (`F11`), **Settings...**, **About**, and **Exit** (`Alt+F4`).
* **Global Keyboard Shortcuts:** System-wide hotkeys (`Win+Alt+M` to focus Desktop Mail and open compose; `Win+Alt+C` to bring Desktop Calendar to the foreground and switch to Calendar view; `Win+Alt+T` to switch to Tasks view) configurable via a native keycap shortcut recorder in Settings.
* **Contextual Back Button & Zero-Reload Subviews:** Standalone subviews (such as Gmail's *"View entire message"*, Print, or Calendar's `eventedit`) open in an in-window overlay `"subview"` WebView while keeping the main SPA alive underneath—clicking the contextual `← Back` titlebar button (or pressing `Alt+Left`) returns instantaneously with zero reload.
* **Multi-Account Support:** Add, click-to-switch, and remove multiple Google accounts with isolated WebView2 profile directories, Jira-style overlapping titlebar avatar stack with Composition hover animations and cached profile photos, background unread/notification monitoring, and per-account toast attribution.
* **Native Notifications & 1-Click Join Video Call:** Bridges Web Notifications / ServiceWorker notifications to native Windows 11 `ToastGeneric` notifications, including automatic Google Meet / video call URL extraction and a **[ Join Video Call ]** toast action button.
* **Dynamic Taskbar Icons, Badges & Jump Lists:**
  * **Desktop Mail:** Renders a Telegram-style red unread counter pill badge on the taskbar icon (`1`–`999`, `K`, and `M` formatting) at native per-monitor DPI, controllable via the **Taskbar Unread Badge** toggle in Settings (enabled by default).
  * **Desktop Calendar:** Dynamically renders the current day of the month (`1`–`31`) in emerald green (`#15803d`) on the window icon and updates across midnight (clean static "31" taskbar icon with zero dots).
  * **Windows 11 Taskbar Jump Lists (`ICustomDestinationList`):** Right-click the taskbar icon for quick actions (**New Message**, **Inbox**, **Starred**, **Sent** for Mail; **Go to Today**, **Day View**, **5-Days Week**, **Week View**, **Tasks** for Calendar).
* **Smart External Link Routing:** Keeps first-party Mail/Calendar navigation and auth flows in-app while routing external links, Google redirectors (`google.com/url?q=...`), `meet.google.com`, `docs/sheets/slides/drive.google.com`, `g.co`, `goo.gl`, `maps`, and cross-service links to your default Windows browser.
* **Protocol & File Associations:** Supports `mailto:` (Desktop Mail) and `webcal://`, `webcals://`, and `.ics` files (Desktop Calendar), with full Windows Settings &rarr; Default Apps registration (`RegisteredApplications`, `Capabilities`, `FriendlyAppName`).
* **High-DPI NSIS Setup Installers & 4-Tab Settings Dialog:** Setup installers with High-DPI branding bitmaps, complete PE `VERSIONINFO` metadata, and a native 4-tab Settings window (**General**, **Accounts**, **Privacy & permissions**, **About**). In-page browser scripts (`ContentScriptLoader.cs`) use pure DOM APIs (`createElement` / `createElementNS`, zero `innerHTML`) for 100% Google Trusted Types CSP compliance.
* **Background Auto-Updater with SHA-256 Verification:** Automatically checks GitHub Releases in the background, downloads and verifies the official setup installer against `SHA256SUMS.txt` and PE headers, surfaces the titlebar **Update** pill once ready, and applies the update silently (`/S /RELAUNCH`) on click before relaunching the updated app.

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
   * **Protected Authentication Flow:** When navigating Google Accounts (`accounts.google.*`, `myaccount.google.*`, `gds.google.com`, `consent.google.*`, or OAuth sign-in endpoints), `NavigationPolicy.IsAuthFlow()` disables custom link interception, notification bridging, and DOM observers so sign-in pages operate 100% undisturbed. The frameless window titlebar (`MainWindow`), Welcome dialog (`WelcomeWindow`), Settings (`SettingsWindow`), and floating menu run as native WinUI 3 XAML controls completely isolated from the WebView2 content.

---

## 🛠️ Building & Testing from Source

### Prerequisites
* **Windows 11** with the **Windows App Runtime** (WinUI 3 framework-dependent deployment assumes the Windows App Runtime 1.8+ is already present on the machine—typically installed via Windows 11/Microsoft Store inbox apps, though it is **not** guaranteed on every minimal/clean Windows 11 image; if missing, install the [Windows App Runtime redistributable](https://learn.microsoft.com/en-us/windows/apps/windows-app-sdk/downloads))
* **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 11)
* **.NET 8 SDK** (for building and testing the WinUI 3 apps under `winui/`)
* **Node.js 18+ & NPM** (native Windows)
* **NSIS** (`makensis` installed for packaging setup installers)

### 1. Clone & Install Dependencies
```bash
git clone https://github.com/developer88/desktop-mail-and-calendar.git
cd desktop-mail-and-calendar
npm install
```

### 2. Build, Package & Test WinUI 3 Apps
The WinUI 3 solution under `winui/` uses framework-dependent deployment (assuming the **Windows App Runtime** 1.8+ is present on the Windows 11 machine):
```bash
# Run full CI (npm audit, Release apps + installers, .NET unit & visual tests, Node UI/E2E suites)
npm run ci

# Or run all test suites directly
npm test
```

To generate the published WinUI 3 app folders (`dist/desktop-mail/`, `dist/desktop-calendar/`) and NSIS setup installers (`dist/desktop-mail-setup.exe`, `dist/desktop-calendar-setup.exe`, `dist/SHA256SUMS.txt`, `dist/release-manifest.json`) on Windows:
```bash
# Release apps + NSIS installers -> dist/
npm run dist:winui

# Special Debug Preview build (always-on Update badge + About links to Startup & Error pages) -> dist-debug/
npm run dist:winui:debug
```
You can also pass `--debug-preview` to any build (`desktop-mail.exe --debug-preview`) to enable the always-on Update badge and About dialog preview links.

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
