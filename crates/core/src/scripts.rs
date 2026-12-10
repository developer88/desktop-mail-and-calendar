use crate::config::AppKind;

pub const SHELL_CSS: &str = include_str!("../../../shared/styles/shell.css");
pub const WIN11_THEME_CSS: &str = include_str!("../../../shared/styles/win11-theme.css");
pub const NAVIGATION_INTERCEPTOR_SCRIPT: &str =
    include_str!("../../../shared/scripts/navigation-interceptor.js");
pub const UNREAD_OBSERVER_SCRIPT: &str = include_str!("../../../shared/scripts/unread-observer.js");
pub const MAIL_THEME_OBSERVER_SCRIPT: &str =
    include_str!("../../../shared/scripts/mail-theme-observer.js");
pub const CALENDAR_DATE_SCRIPT: &str =
    include_str!("../../../shared/scripts/calendar-date-observer.js");
pub const NOTIFICATION_BRIDGE_SCRIPT: &str =
    include_str!("../../../shared/scripts/notification-bridge.js");
pub const ACCOUNT_OBSERVER_SCRIPT: &str =
    include_str!("../../../shared/scripts/account-observer.js");
pub const CMD_BUS_SCRIPT: &str = include_str!("../../../shared/scripts/cmd-bus.js");
pub const SVG_ICONS_SCRIPT: &str = include_str!("../../../shared/scripts/svg-icons.js");
pub const UPDATE_CHECKER_SCRIPT: &str = include_str!("../../../shared/scripts/update-checker.js");
pub const SETTINGS_DIALOG_SCRIPT: &str = include_str!("../../../shared/scripts/settings-dialog.js");
pub const WELCOME_SPLASH_SCRIPT: &str = include_str!("../../../shared/scripts/welcome-splash.js");
pub const SHELL_TITLEBAR_SCRIPT: &str = include_str!("../../../shared/scripts/shell-titlebar.js");
pub const MENU_SCRIPT: &str = include_str!("../../../shared/scripts/menu.js");

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct ProfilePayload {
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub avatar_url: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct ThemePayload {
    #[serde(default)]
    pub is_dark: bool,
    #[serde(default)]
    pub bg_color: Option<String>,
    #[serde(default)]
    pub bg_image_url: Option<String>,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, PartialEq, Eq)]
pub struct NotificationPayload {
    pub title: String,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub tag: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub silent: Option<bool>,
    #[serde(default)]
    pub meeting_url: Option<String>,
}

/// Decodes hex string into UTF-8 string
pub fn from_hex(hex: &str) -> Option<String> {
    if !hex.len().is_multiple_of(2) {
        return None;
    }
    let mut bytes = Vec::with_capacity(hex.len() / 2);
    for i in (0..hex.len()).step_by(2) {
        let b = u8::from_str_radix(&hex[i..i + 2], 16).ok()?;
        bytes.push(b);
    }
    String::from_utf8(bytes).ok()
}

/// Encodes UTF-8 string into hex string
pub fn to_hex(s: &str) -> String {
    s.as_bytes().iter().map(|b| format!("{:02x}", b)).collect()
}

/// Constructs the read-only JavaScript bundle injected into the Google content WebView.
/// Strictly injects ZERO CSS and ZERO DOM elements into Google's page.
pub fn get_content_bundle(app_kind: AppKind) -> String {
    let app_kind_str = match app_kind {
        AppKind::Mail => "mail",
        AppKind::Calendar => "calendar",
    };
    let primary_host = match app_kind {
        AppKind::Mail => "mail.google.com",
        AppKind::Calendar => "calendar.google.com",
    };
    let observer_script = match app_kind {
        AppKind::Mail => UNREAD_OBSERVER_SCRIPT,
        AppKind::Calendar => CALENDAR_DATE_SCRIPT,
    };
    let theme_observer_script = match app_kind {
        AppKind::Mail => MAIL_THEME_OBSERVER_SCRIPT,
        AppKind::Calendar => "",
    };

    format!(
        r#"
(function() {{
    window.__DESKTOP_APP_KIND__ = "{app_kind_str}";
    var APP_KIND = "{app_kind_str}";
    var PRIMARY_HOST = "{primary_host}";

    try {{
        if (window.self !== window.top || window.parent !== window || window.frameElement) {{
            return;
        }}
    }} catch (_) {{
        return;
    }}

    var host = (window.location.hostname || '').toLowerCase();
    var path = (window.location.pathname || '').toLowerCase();
    var search = (window.location.search || '').toLowerCase();

    if (search.includes('companion') || search.includes('embed') || path.includes('/embed') || path.includes('/htmlembed')) {{
        return;
    }}

    if (host !== PRIMARY_HOST && !host.includes('accounts.google.') && host !== 'accounts.google.com') {{
        return;
    }}

    function isAuthFlow() {{
        try {{
            if (host === 'accounts.google.com' || host.startsWith('accounts.google.') || host === 'myaccount.google.com') {{
                return true;
            }}
            if ((host === 'google.com' || host === 'www.google.com') &&
                (path.startsWith('/accounts') || path.startsWith('/signin') || path.startsWith('/servicelogin') || path.includes('signinchooser'))) {{
                return true;
            }}
        }} catch (_) {{}}
        return false;
    }}

    if (!isAuthFlow()) {{
        {cmd_bus}
        {notif}
        {nav}
        {observer}
        {theme_observer}
        {account_observer}
    }}
}})();
"#,
        app_kind_str = app_kind_str,
        primary_host = primary_host,
        cmd_bus = CMD_BUS_SCRIPT,
        notif = NOTIFICATION_BRIDGE_SCRIPT,
        nav = NAVIGATION_INTERCEPTOR_SCRIPT,
        observer = observer_script,
        theme_observer = theme_observer_script,
        account_observer = ACCOUNT_OBSERVER_SCRIPT,
    )
}

/// Constructs the JavaScript bundle for the dedicated 32px top Shell WebView (`shell.html`).
pub fn get_shell_bundle(app_kind: AppKind) -> String {
    let app_kind_str = match app_kind {
        AppKind::Mail => "mail",
        AppKind::Calendar => "calendar",
    };
    let primary_host = match app_kind {
        AppKind::Mail => "mail.google.com",
        AppKind::Calendar => "calendar.google.com",
    };
    let accent = crate::theme::get_windows_accent_color();
    let accent_css = crate::theme::generate_accent_css(&accent);
    let escaped_accent = accent_css.replace('\\', "\\\\").replace('`', "\\`");
    let escaped_shell = SHELL_CSS.replace('\\', "\\\\").replace('`', "\\`");
    let accent_hex = accent.to_hex_rgb();
    let app_version = env!("CARGO_PKG_VERSION");

    format!(
        r#"
(function() {{
    window.APP_VERSION = "{app_version}";
    window.__DESKTOP_APP_KIND__ = "{app_kind_str}";
    window.__DESKTOP_SHELL_ONLY__ = true;
    window.__DESKTOP_FIRST_RUN__ = false;
    window.__DESKTOP_ACCENT_COLOR__ = {{
        hex: "{accent_hex}",
        r: {accent_r},
        g: {accent_g},
        b: {accent_b},
        a: {accent_a}
    }};
    var APP_KIND = "{app_kind_str}";
    var PRIMARY_HOST = "{primary_host}";

    function applyShellOnlyStyles() {{
        var target = document.head || document.documentElement;
        if (!target) return;
        if (!document.getElementById('desktop-accent-theme')) {{
            var accentStyleEl = document.createElement('style');
            accentStyleEl.id = 'desktop-accent-theme';
            accentStyleEl.textContent = `{accent}`;
            target.appendChild(accentStyleEl);
        }}
        if (!document.getElementById('desktop-shell-theme')) {{
            var styleEl = document.createElement('style');
            styleEl.id = 'desktop-shell-theme';
            styleEl.textContent = "html, body {{ background: transparent !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }}\n" + `{shell}`;
            target.appendChild(styleEl);
        }}
    }}
    applyShellOnlyStyles();
    if (document.readyState === 'loading') {{
        document.addEventListener('DOMContentLoaded', applyShellOnlyStyles);
    }}

    {cmd_bus}
    {svg_icons}
    {update_checker}
    {shell_titlebar}
}})();
"#,
        app_kind_str = app_kind_str,
        primary_host = primary_host,
        accent_hex = accent_hex,
        accent_r = accent.r,
        accent_g = accent.g,
        accent_b = accent.b,
        accent_a = accent.a,
        accent = escaped_accent,
        shell = escaped_shell,
        cmd_bus = CMD_BUS_SCRIPT,
        svg_icons = SVG_ICONS_SCRIPT,
        update_checker = UPDATE_CHECKER_SCRIPT,
        shell_titlebar = SHELL_TITLEBAR_SCRIPT,
    )
}

/// Constructs the JavaScript bundle for the standalone child modal Dialog WebView (`dialog.html`).
pub fn get_dialog_bundle(app_kind: AppKind, mode: &str, is_first_run: bool) -> String {
    let app_kind_str = match app_kind {
        AppKind::Mail => "mail",
        AppKind::Calendar => "calendar",
    };
    let primary_host = match app_kind {
        AppKind::Mail => "mail.google.com",
        AppKind::Calendar => "calendar.google.com",
    };
    let accent = crate::theme::get_windows_accent_color();
    let accent_css = crate::theme::generate_accent_css(&accent);
    let escaped_accent = accent_css.replace('\\', "\\\\").replace('`', "\\`");
    let escaped_shell = SHELL_CSS.replace('\\', "\\\\").replace('`', "\\`");
    let escaped_theme = WIN11_THEME_CSS.replace('\\', "\\\\").replace('`', "\\`");
    let accent_hex = accent.to_hex_rgb();
    let app_version = env!("CARGO_PKG_VERSION");

    format!(
        r#"
(function() {{
    window.APP_VERSION = "{app_version}";
    window.__DESKTOP_APP_KIND__ = "{app_kind_str}";
    window.__DESKTOP_DIALOG_MODE__ = "{mode}";
    window.__DESKTOP_FIRST_RUN__ = {is_first_run};
    window.__DESKTOP_ACCENT_COLOR__ = {{
        hex: "{accent_hex}",
        r: {accent_r},
        g: {accent_g},
        b: {accent_b},
        a: {accent_a}
    }};
    var APP_KIND = "{app_kind_str}";
    var PRIMARY_HOST = "{primary_host}";

    function applyDialogStyles() {{
        var target = document.head || document.documentElement;
        if (!target) return;
        if (!document.getElementById('desktop-accent-theme')) {{
            var accentStyleEl = document.createElement('style');
            accentStyleEl.id = 'desktop-accent-theme';
            accentStyleEl.textContent = `{accent}`;
            target.appendChild(accentStyleEl);
        }}
        if (!document.getElementById('desktop-shell-theme')) {{
            var shellEl = document.createElement('style');
            shellEl.id = 'desktop-shell-theme';
            shellEl.textContent = `{shell}`;
            target.appendChild(shellEl);
        }}
        if (!document.getElementById('desktop-theme')) {{
            var themeEl = document.createElement('style');
            themeEl.id = 'desktop-theme';
            themeEl.textContent = `{theme}`;
            target.appendChild(themeEl);
        }}
    }}
    applyDialogStyles();
    if (document.readyState === 'loading') {{
        document.addEventListener('DOMContentLoaded', applyDialogStyles);
    }}

    {cmd_bus}
    {svg_icons}
    {update_checker}
    {welcome_splash}
    {settings_dialog}
}})();
"#,
        app_kind_str = app_kind_str,
        mode = mode,
        is_first_run = is_first_run,
        primary_host = primary_host,
        accent_hex = accent_hex,
        accent_r = accent.r,
        accent_g = accent.g,
        accent_b = accent.b,
        accent_a = accent.a,
        accent = escaped_accent,
        shell = escaped_shell,
        theme = escaped_theme,
        cmd_bus = CMD_BUS_SCRIPT,
        svg_icons = SVG_ICONS_SCRIPT,
        update_checker = UPDATE_CHECKER_SCRIPT,
        welcome_splash = WELCOME_SPLASH_SCRIPT,
        settings_dialog = SETTINGS_DIALOG_SCRIPT,
    )
}

/// Constructs the script injected into the pre-warmed floating "menu" WebView window.
pub fn get_menu_bundle(app_kind: AppKind) -> String {
    let app_kind_str = match app_kind {
        AppKind::Mail => "mail",
        AppKind::Calendar => "calendar",
    };
    let accent = crate::theme::get_windows_accent_color();
    let accent_css = crate::theme::generate_accent_css(&accent);
    let escaped_accent = accent_css.replace('\\', "\\\\").replace('`', "\\`");
    let escaped_shell = SHELL_CSS.replace('\\', "\\\\").replace('`', "\\`");

    format!(
        r#"
(function() {{
    window.__DESKTOP_APP_KIND__ = "{app_kind_str}";
    function applyMenuStyles() {{
        var target = document.head || document.documentElement;
        if (!target) return;
        if (!document.getElementById('desktop-accent-theme')) {{
            var accentEl = document.createElement('style');
            accentEl.id = 'desktop-accent-theme';
            accentEl.textContent = `{accent}`;
            target.appendChild(accentEl);
        }}
        if (!document.getElementById('desktop-shell-theme')) {{
            var shellEl = document.createElement('style');
            shellEl.id = 'desktop-shell-theme';
            shellEl.textContent = `{shell}`;
            target.appendChild(shellEl);
        }}
    }}
    applyMenuStyles();
    if (document.readyState === 'loading') {{
        document.addEventListener('DOMContentLoaded', applyMenuStyles);
    }}
    {menu}
}})();
"#,
        app_kind_str = app_kind_str,
        accent = escaped_accent,
        shell = escaped_shell,
        menu = MENU_SCRIPT,
    )
}

/// Constructs the complete consolidated JavaScript bundle (legacy single-webview helper for tests)
pub fn get_injected_bundle(app_kind: AppKind, is_first_run: bool) -> String {
    let app_kind_str = match app_kind {
        AppKind::Mail => "mail",
        AppKind::Calendar => "calendar",
    };
    let primary_host = match app_kind {
        AppKind::Mail => "mail.google.com",
        AppKind::Calendar => "calendar.google.com",
    };

    let accent = crate::theme::get_windows_accent_color();
    let accent_css = crate::theme::generate_accent_css(&accent);
    let escaped_accent = accent_css.replace('\\', "\\\\").replace('`', "\\`");
    let accent_hex = accent.to_hex_rgb();

    let escaped_shell = SHELL_CSS.replace('\\', "\\\\").replace('`', "\\`");
    let escaped_theme = WIN11_THEME_CSS.replace('\\', "\\\\").replace('`', "\\`");
    let unread_script = match app_kind {
        AppKind::Mail => UNREAD_OBSERVER_SCRIPT,
        AppKind::Calendar => CALENDAR_DATE_SCRIPT,
    };
    let app_version = env!("CARGO_PKG_VERSION");

    format!(
        r#"
(function() {{
    window.APP_VERSION = "{app_version}";
    window.__DESKTOP_APP_KIND__ = "{app_kind_str}";
    window.__DESKTOP_FIRST_RUN__ = {is_first_run};
    window.__DESKTOP_ACCENT_COLOR__ = {{
        hex: "{accent_hex}",
        r: {accent_r},
        g: {accent_g},
        b: {accent_b},
        a: {accent_a}
    }};
    var APP_KIND = "{app_kind_str}";
    var PRIMARY_HOST = "{primary_host}";

    // 1. Multi-Layer Subframe / Iframe / Companion Guard:
    // Never inject the desktop shell, titlebar, or modals into:
    // - Subframes or child iframes (window.self !== window.top)
    // - Embedded companion sidebars (e.g. companion inside mail)
    // - Non-primary service hosts (e.g. Mail must NEVER inject into calendar.google.com)
    try {{
        if (window.self !== window.top || window.parent !== window || window.frameElement) {{
            return;
        }}
    }} catch (_) {{
        return;
    }}

    var host = (window.location.hostname || '').toLowerCase();
    var path = (window.location.pathname || '').toLowerCase();
    var search = (window.location.search || '').toLowerCase();

    // Block embedded widgets / sidebars / companion panels
    if (search.includes('companion') || search.includes('embed') || path.includes('/embed') || path.includes('/htmlembed')) {{
        return;
    }}

    // Block injection into cross-service hosts (Mail app only runs on Mail, Calendar only on Calendar)
    if (host !== PRIMARY_HOST && !host.includes('accounts.google.') && host !== 'accounts.google.com') {{
        return;
    }}

    // 2. Authentication Flow Guard:
    // When on OAuth, Accounts, or Sign-In screens, do NOT alter DOM,
    // intercept navigation, or override window.open. Keeps auth flow 100% untouched.
    function isAuthFlow() {{
        try {{
            if (host === 'accounts.google.com' || host.startsWith('accounts.google.') || host === 'myaccount.google.com') {{
                return true;
            }}
            if ((host === 'google.com' || host === 'www.google.com') &&
                (path.startsWith('/accounts') || path.startsWith('/signin') || path.startsWith('/servicelogin') || path.includes('signinchooser'))) {{
                return true;
            }}
        }} catch (_) {{}}
        return false;
    }}

    // Shell UI styles: Titlebar, Personalization Accent, and first-run Welcome modal styles are ALWAYS applied
    // so wrapper controls and the welcome screen are properly rendered even during sign-in.
    function applyShellStyles() {{
        if (!document.getElementById('desktop-accent-theme')) {{
            var target = document.head || document.documentElement;
            if (target) {{
                var accentStyleEl = document.createElement('style');
                accentStyleEl.id = 'desktop-accent-theme';
                accentStyleEl.textContent = `{accent}`;
                target.appendChild(accentStyleEl);
            }}
        }}
        if (document.getElementById('desktop-shell-theme')) return;
        var target = document.head || document.documentElement;
        if (target) {{
            var styleEl = document.createElement('style');
            styleEl.id = 'desktop-shell-theme';
            styleEl.textContent = `{shell}`;
            target.appendChild(styleEl);
        }}
    }}
    applyShellStyles();
    if (document.readyState === 'loading') {{
        document.addEventListener('DOMContentLoaded', applyShellStyles);
    }}

    if (!isAuthFlow()) {{
        function applyStyles() {{
            if (document.getElementById('desktop-theme')) return;
            var target = document.head || document.documentElement;
            if (target) {{
                var styleEl = document.createElement('style');
                styleEl.id = 'desktop-theme';
                styleEl.textContent = `{theme}`;
                target.appendChild(styleEl);

                var accentEl = document.getElementById('desktop-accent-theme');
                if (accentEl) {{
                    target.appendChild(accentEl);
                }}
            }}
        }}

        applyStyles();
        if (document.readyState === 'loading') {{
            document.addEventListener('DOMContentLoaded', applyStyles);
        }}
    }}

    // Titlebar: Always provide native Windows 11 window controls (drag, minimize, maximize, close)
    {cmd_bus}
    {svg_icons}
    {update_checker}
    {welcome_splash}
    {settings_dialog}
    {shell_titlebar}

    // Interactive interceptors: only active within the main app
    if (!isAuthFlow()) {{
        {notif}
        {nav}
        {unread}
    }}
}})();
"#,
        app_kind_str = app_kind_str,
        is_first_run = is_first_run,
        primary_host = primary_host,
        accent_hex = accent_hex,
        accent_r = accent.r,
        accent_g = accent.g,
        accent_b = accent.b,
        accent_a = accent.a,
        accent = escaped_accent,
        shell = escaped_shell,
        theme = escaped_theme,
        cmd_bus = CMD_BUS_SCRIPT,
        notif = NOTIFICATION_BRIDGE_SCRIPT,
        nav = NAVIGATION_INTERCEPTOR_SCRIPT,
        unread = unread_script,
        svg_icons = SVG_ICONS_SCRIPT,
        update_checker = UPDATE_CHECKER_SCRIPT,
        welcome_splash = WELCOME_SPLASH_SCRIPT,
        settings_dialog = SETTINGS_DIALOG_SCRIPT,
        shell_titlebar = SHELL_TITLEBAR_SCRIPT,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_injected_bundle_generation() {
        let bundle = get_injected_bundle(AppKind::Mail, true);
        assert!(bundle.contains("APP_KIND = \"mail\""));
        assert!(bundle.contains("PRIMARY_HOST = \"mail.google.com\""));
        assert!(bundle.contains("window.__DESKTOP_FIRST_RUN__ = true"));
        assert!(bundle.contains("window.self !== window.top"));
        assert!(bundle.contains("isAuthFlow"));
        assert!(bundle.contains("desktop-shell-theme"));
        assert!(bundle.contains("desktop-accent-theme"));
        assert!(bundle.contains("window.__DESKTOP_ACCENT_COLOR__"));
        assert!(bundle.contains("desktop-theme"));
        assert!(bundle.contains("initNavigationInterceptor"));
        assert!(bundle.contains("initUnreadObserver"));
        assert!(bundle.contains("initTitlebarOverlay"));
        assert!(bundle.contains("Segoe UI Variable Text"));
        assert!(bundle.contains("desktop_first_run_completed"));
        assert!(bundle.contains("desktop-splash-overlay"));

        assert!(bundle.contains("DesktopNotification"));
        assert!(bundle.contains("__desktop_last_notif_time"));
        assert!(bundle.contains("isNotificationsAllowed"));

        let cal_bundle = get_injected_bundle(AppKind::Calendar, false);
        assert!(cal_bundle.contains("DesktopNotification"));
        assert!(cal_bundle.contains("APP_KIND = \"calendar\""));
        assert!(cal_bundle.contains("PRIMARY_HOST = \"calendar.google.com\""));
        assert!(cal_bundle.contains("window.__DESKTOP_FIRST_RUN__ = false"));
        assert!(cal_bundle.contains("initCalendarDateObserver"));
        assert!(cal_bundle.contains("#15803d"));
        assert!(!CALENDAR_DATE_SCRIPT.contains("#1a73e8"));
    }

    #[test]
    fn test_content_bundle_zero_google_dom_or_css_interference() {
        for kind in [AppKind::Mail, AppKind::Calendar] {
            let content = get_content_bundle(kind);
            assert!(
                !content.contains("desktop-theme"),
                "Content bundle must never inject CSS into Google pages"
            );
            assert!(
                !content.contains("desktop-shell-theme"),
                "Content bundle must never inject shell CSS into Google pages"
            );
            assert!(
                !content.contains("desktop-custom-titlebar"),
                "Content bundle must never inject titlebar DOM into Google pages"
            );
            assert!(
                !content.contains("dismissDataLoadToast"),
                "Content bundle must never auto-dismiss Google toasts"
            );
            assert!(
                content.contains("DesktopNotification"),
                "Content bundle must include notification bridge"
            );
            assert!(
                content.contains("initNavigationInterceptor"),
                "Content bundle must include navigation interceptor"
            );
            assert!(
                content.contains("__desktop_enqueue_cmd"),
                "Content bundle must include shared command bus"
            );

            let shell = get_shell_bundle(kind);
            assert!(shell.contains("__DESKTOP_SHELL_ONLY__ = true"));
            assert!(shell.contains("desktop-shell-theme"));
            assert!(shell.contains("__desktop_enqueue_cmd"));
            assert!(shell.contains("__shellTitlebarLoaded"));
            assert!(shell.contains("__updateCheckerLoaded"));
            assert!(
                !shell.contains("__settingsDialogLoaded"),
                "Shell bundle must not include settings-dialog.js"
            );
            assert!(
                !shell.contains("__welcomeSplashLoaded"),
                "Shell bundle must not include welcome-splash.js"
            );
            assert!(
                !shell.contains("toggleMenu"),
                "Dead legacy toggleMenu must be removed"
            );
            assert!(
                !shell.contains("createSubmenu"),
                "Dead legacy createSubmenu must be removed"
            );

            let dialog = get_dialog_bundle(kind, "settings", false);
            assert!(dialog.contains("__DESKTOP_DIALOG_MODE__ = \"settings\""));
            assert!(dialog.contains("desktop-theme"));
            assert!(dialog.contains("__desktop_enqueue_cmd"));
            assert!(dialog.contains("__settingsDialogLoaded"));
            assert!(dialog.contains("__welcomeSplashLoaded"));
            assert!(dialog.contains("__updateCheckerLoaded"));
            assert!(
                !dialog.contains("__shellTitlebarLoaded"),
                "Dialog bundle must not include shell-titlebar.js"
            );
            assert!(
                !dialog.contains("__DESKTOP_SHELL_ONLY__ = true"),
                "Dialog bundle must not set __DESKTOP_SHELL_ONLY__"
            );
            assert!(
                !dialog.contains("storage.ko-fi.com"),
                "Dialog bundle must not reference external Ko-fi CDN"
            );

            let about_dialog = get_dialog_bundle(kind, "about", false);
            assert!(about_dialog.contains("__DESKTOP_DIALOG_MODE__ = \"about\""));
            assert!(about_dialog.contains("desktop-accent-theme"));

            let welcome_dialog = get_dialog_bundle(kind, "welcome", true);
            assert!(welcome_dialog.contains("__DESKTOP_DIALOG_MODE__ = \"welcome\""));
            assert!(welcome_dialog.contains("__DESKTOP_FIRST_RUN__ = true"));

            let menu = get_menu_bundle(kind);
            assert!(menu.contains("window.__DESKTOP_APP_KIND__"));
            assert!(menu.contains("applyMenuStyles"));
            assert!(menu.contains("desktop-shell-theme"));
            assert!(menu.contains("desktop-accent-theme"));
        }
    }

    #[test]
    fn test_zero_inner_html_in_injected_bundles() {
        for kind in [AppKind::Mail, AppKind::Calendar] {
            let bundles = [
                get_injected_bundle(kind, true),
                get_content_bundle(kind),
                get_shell_bundle(kind),
                get_dialog_bundle(kind, "settings", true),
                get_menu_bundle(kind),
            ];
            for bundle in bundles {
                assert!(
                    !bundle.contains(".innerHTML"),
                    "Bundle for {:?} must not contain .innerHTML (violates Google Trusted Types CSP)",
                    kind
                );
                assert!(
                    !bundle.contains(".outerHTML"),
                    "Bundle for {:?} must not contain .outerHTML (violates Google Trusted Types CSP)",
                    kind
                );
                assert!(
                    !bundle.contains("insertAdjacentHTML"),
                    "Bundle for {:?} must not contain insertAdjacentHTML (violates Google Trusted Types CSP)",
                    kind
                );
            }
        }
    }

    #[test]
    fn test_bundle_version_matches_cargo_pkg_version() {
        let pkg_version = env!("CARGO_PKG_VERSION");
        let expected = format!("window.APP_VERSION = \"{}\";", pkg_version);
        for kind in [AppKind::Mail, AppKind::Calendar] {
            for bundle in [
                get_injected_bundle(kind, true),
                get_shell_bundle(kind),
                get_dialog_bundle(kind, "settings", false),
            ] {
                assert!(
                    bundle.contains(&expected),
                    "Bundle for {:?} must inject {}",
                    kind,
                    expected
                );
            }
        }
    }

    #[test]
    fn test_notification_hex_encoding_and_serialization() {
        let payload = NotificationPayload {
            title: "Andrey: New Mail! 🎉".to_string(),
            body: Some("Hey Andrey, let's meet tomorrow!\nBest regards.".to_string()),
            tag: Some("msg_12345".to_string()),
            icon: Some("https://mail.google.com/icon.png".to_string()),
            silent: Some(false),
            meeting_url: None,
        };

        let json = serde_json::to_string(&payload).expect("Serialization failed");
        let hex = to_hex(&json);
        assert_eq!(hex.len() % 2, 0);

        let decoded = from_hex(&hex).expect("Hex decoding failed");
        assert_eq!(decoded, json);

        let roundtrip: NotificationPayload =
            serde_json::from_str(&decoded).expect("Deserialization failed");
        assert_eq!(roundtrip, payload);

        // Edge cases
        assert!(from_hex("odd").is_none());
        assert!(from_hex("zz").is_none());
        assert_eq!(from_hex("").unwrap(), "");
    }

    #[test]
    fn test_mail_content_bundle_includes_theme_observer() {
        let mail_bundle = get_content_bundle(AppKind::Mail);
        assert!(
            mail_bundle.contains("initMailThemeObserver"),
            "Mail content bundle must include mail-theme-observer.js"
        );
        assert!(
            mail_bundle.contains("sync_shell_theme"),
            "Mail content bundle must invoke sync_shell_theme"
        );
        assert!(
            mail_bundle.contains("isAuthFlow()"),
            "Mail content bundle must guard theme observer behind isAuthFlow()"
        );

        let cal_bundle = get_content_bundle(AppKind::Calendar);
        assert!(
            !cal_bundle.contains("initMailThemeObserver"),
            "Calendar content bundle must not include mail-theme-observer.js"
        );
    }
}
