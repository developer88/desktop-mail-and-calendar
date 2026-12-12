use crate::config::AppKind;
use url::Url;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum UrlCategory {
    InApp,
    Auth,
    Mailto,
    Webcal,
    External,
}

/// Identifies whether a given hostname belongs to the first-party Google ecosystem.
///
/// Rather than maintaining an exhaustive and fragile whitelist of individual subdomains
/// (which breaks when Google adds or changes internal API subdomains like `calendar-pa.clients6.google.com`),
/// we verify whether the host is legitimately owned by Google:
/// 1. Well-known Google infrastructure and top-level service base domains (and any of their subdomains).
/// 2. Google's `.google` top-level domain.
/// 3. Regional Google ccTLDs (e.g. `google.de`, `calendar.google.co.uk`, `accounts.google.co.jp`).
pub fn is_google_host(host: &str) -> bool {
    let host = host.trim().to_lowercase();
    if host.is_empty() {
        return false;
    }

    // Direct matches or subdomains of well-known Google base domains
    const GOOGLE_BASE_DOMAINS: &[&str] = &[
        "google.com",
        "googleapis.com",
        "gstatic.com",
        "googleusercontent.com",
        "googlevideo.com",
        "googlecode.com",
        "googleblog.com",
        "googletagmanager.com",
        "googletagservices.com",
        "google-analytics.com",
        "googleadservices.com",
        "appspot.com",
        "1e100.net",
        "ggpht.com",
        "gvt1.com",
        "gvt2.com",
        "youtube.com",
        "youtu.be",
        "ytimg.com",
        "g.co",
        "goo.gl",
    ];

    for base in GOOGLE_BASE_DOMAINS {
        if host == *base || host.ends_with(&format!(".{base}")) {
            return true;
        }
    }

    // Google top-level domain (*.google or google)
    if host == "google" || host.ends_with(".google") {
        return true;
    }

    // Regional Google ccTLDs:
    // e.g. google.de, calendar.google.de, google.co.uk, calendar-pa.clients6.google.co.uk
    let parts: Vec<&str> = host.split('.').collect();
    let n = parts.len();
    if n >= 2 {
        // google.<tld> or <subdomains>.google.<tld>
        // Example: ["google", "de"] or ["calendar", "google", "de"]
        if parts[n - 2] == "google" {
            return true;
        }

        // google.<cc>.<tld> or <subdomains>.google.<cc>.<tld>
        // Example: ["google", "co", "uk"] or ["calendar", "google", "com", "au"]
        if n >= 3
            && parts[n - 3] == "google"
            && (parts[n - 2] == "co"
                || parts[n - 2] == "com"
                || parts[n - 2] == "net"
                || parts[n - 2] == "org"
                || parts[n - 2] == "edu"
                || parts[n - 2] == "ac")
        {
            return true;
        }
    }

    false
}

/// Checks if a URL is a Google redirector (e.g. `google.com/url?q=...`) and extracts the target URL.
pub fn extract_redirect_target(url: &Url) -> Option<String> {
    let host = url.host_str()?;
    if !is_google_host(host) {
        return None;
    }
    if url.path() == "/url" {
        for (key, value) in url.query_pairs() {
            if key == "q" || key == "url" {
                return Some(value.into_owned());
            }
        }
    }
    None
}

/// Returns the resolved target URL that should be opened in the external browser.
/// If `raw_url` is a Google redirect link (`/url?q=https://external.com`), returns the unwrapped target.
pub fn get_external_browser_target(raw_url: &str) -> String {
    if let Ok(parsed) = Url::parse(raw_url) {
        if let Some(target) = extract_redirect_target(&parsed) {
            return target;
        }
    }
    raw_url.to_string()
}

/// Validates that an external URL uses strictly the `http` or `https` scheme and has a valid host.
pub fn validate_external_url(raw_url: &str) -> Result<Url, String> {
    let parsed = Url::parse(raw_url.trim()).map_err(|e| format!("Invalid external URL: {}", e))?;
    match parsed.scheme() {
        "http" | "https" => {
            if parsed.host_str().is_none() {
                return Err("External URL must include a valid host".to_string());
            }
            Ok(parsed)
        }
        scheme => Err(format!(
            "Blocked external URL with disallowed scheme '{}'; only http and https are allowed",
            scheme
        )),
    }
}

pub(crate) fn is_auth_host_or_path(host: &str, path: &str) -> bool {
    host == "accounts.google.com"
        || host.starts_with("accounts.google.")
        || host == "accounts.youtube.com"
        || host == "myaccount.google.com"
        || host == "oauth2.googleapis.com"
        || host == "apis.google.com"
        || ((host == "google.com" || host == "www.google.com" || host.starts_with("www.google."))
            && (path.starts_with("/accounts")
                || path.starts_with("/signin")
                || path.starts_with("/gmail")
                || path.starts_with("/calendar")
                || path.starts_with("/ServiceLogin")
                || path.starts_with("/CheckCookie")
                || path.starts_with("/SetOSID")
                || path.starts_with("/_/signin")
                || path.contains("signinchooser")))
}

fn is_external_google_web_app(host: &str, path: &str, app_kind: AppKind) -> bool {
    const ALWAYS_EXTERNAL_GOOGLE_HOSTS: &[&str] = &[
        "meet.google.com",
        "docs.google.com",
        "sheets.google.com",
        "slides.google.com",
        "forms.google.com",
        "drive.google.com",
        "sites.google.com",
        "chat.google.com",
        "workspace.google.com",
        "blog.google",
        "youtube.com",
        "youtu.be",
        "g.co",
        "goo.gl",
        "calendar.app.google",
        "maps.google.com",
        "photos.google.com",
        "gemini.google.com",
        "one.google.com",
        "support.google.com",
        "policies.google.com",
        "myactivity.google.com",
        "takeout.google.com",
        "store.google.com",
        "news.google.com",
        "translate.google.com",
        "groups.google.com",
        "classroom.google.com",
        "admin.google.com",
        "cloud.google.com",
        "developers.google.com",
        "script.google.com",
        "colab.research.google.com",
        "scholar.google.com",
        "books.google.com",
    ];

    for ext in ALWAYS_EXTERNAL_GOOGLE_HOSTS {
        if host == *ext || host.ends_with(&format!(".{ext}")) {
            return true;
        }
    }

    const REGIONAL_EXTERNAL_PREFIXES: &[&str] = &[
        "maps.google.",
        "news.google.",
        "translate.google.",
        "support.google.",
        "books.google.",
        "scholar.google.",
    ];
    for prefix in REGIONAL_EXTERNAL_PREFIXES {
        if host.starts_with(prefix) {
            return true;
        }
    }

    if (host == "google.com" || host == "www.google.com" || host.starts_with("www.google."))
        && (path.starts_with("/search")
            || path.starts_with("/maps")
            || path.starts_with("/flights")
            || path.starts_with("/travel")
            || path.starts_with("/shopping")
            || path.starts_with("/finance")
            || path.starts_with("/patents"))
    {
        return true;
    }

    match app_kind {
        AppKind::Mail => host == "calendar.google.com" || host.starts_with("calendar.google."),
        AppKind::Calendar => host == "mail.google.com" || host.starts_with("mail.google."),
    }
}

fn auth_continue_target_is_external(url: &Url, app_kind: AppKind) -> bool {
    for (key, value) in url.query_pairs() {
        if key == "continue" || key == "followup" {
            let target = value.as_ref();
            if target != url.as_str() && classify_url(target, app_kind) == UrlCategory::External {
                return true;
            }
        }
    }
    false
}

pub fn classify_url(raw_url: &str, app_kind: AppKind) -> UrlCategory {
    if raw_url.starts_with("mailto:") {
        return UrlCategory::Mailto;
    }
    if raw_url.starts_with("webcal:") || raw_url.starts_with("webcals:") {
        return UrlCategory::Webcal;
    }

    let parsed = match Url::parse(raw_url) {
        Ok(u) => u,
        Err(_) => return UrlCategory::External,
    };

    let scheme = parsed.scheme();
    // Browser-internal schemes must remain in-app
    if scheme == "about" || scheme == "blob" || scheme == "data" || scheme == "javascript" {
        return UrlCategory::InApp;
    }

    if scheme != "http" && scheme != "https" {
        return UrlCategory::External;
    }

    // Check if this is a Google redirector (e.g. google.com/url?q=https://external.com)
    if let Some(target_url_str) = extract_redirect_target(&parsed) {
        if target_url_str != raw_url {
            return classify_url(&target_url_str, app_kind);
        }
    }

    let host = match parsed.host_str() {
        Some(h) => h.to_lowercase(),
        None => return UrlCategory::External,
    };

    // If host is not in Google ecosystem, route to external browser
    if !is_google_host(&host) {
        return UrlCategory::External;
    }

    // Authentication & identity endpoints stay in-app as Auth,
    // unless their continue/followup target is an external web app (e.g. Meet, Docs).
    if is_auth_host_or_path(&host, parsed.path()) {
        if auth_continue_target_is_external(&parsed, app_kind) {
            return UrlCategory::External;
        }
        return UrlCategory::Auth;
    }

    // External Google web apps (Meet, Docs, Drive, YouTube, Maps, shortlinks, cross-service links) open in default browser
    if is_external_google_web_app(&host, parsed.path(), app_kind) {
        return UrlCategory::External;
    }

    // All other Google ecosystem infrastructure/widgets stay in-app
    UrlCategory::InApp
}

pub fn should_open_in_external_browser(raw_url: &str, app_kind: AppKind) -> bool {
    match classify_url(raw_url, app_kind) {
        UrlCategory::External => true,
        UrlCategory::Mailto => app_kind != AppKind::Mail,
        UrlCategory::Webcal => app_kind != AppKind::Calendar,
        _ => false,
    }
}

/// Determines whether a URL is a top-level standalone sub-view that lacks the main SPA
/// navigation bar (such as Gmail's "View entire message" `view=lg`, print `view=pt`,
/// standalone compose `view=cm`, or Calendar's `eventedit` / `addcalendar` / `export`),
/// or `Some(false)` for the main SPA view, or `None` for background/widget/iframe URLs.
pub fn is_standalone_subview_url(raw_url: &str, app_kind: AppKind) -> Option<bool> {
    let parsed = Url::parse(raw_url).ok()?;
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return None;
    }

    let host = parsed.host_str()?.to_lowercase();
    let path = parsed.path().to_lowercase();
    let query_lower = parsed.query().unwrap_or("").to_lowercase();

    // Ignore embedded widgets/sidebars/companion iframes
    if path.contains("/embed")
        || path.contains("/widget")
        || query_lower.contains("companion")
        || query_lower.contains("embed")
    {
        return None;
    }

    if is_auth_host_or_path(&host, parsed.path()) {
        return Some(true);
    }

    match app_kind {
        AppKind::Mail if host == "mail.google.com" || host.starts_with("mail.google.") => {
            let is_standalone = parsed.query_pairs().any(|(k, v)| {
                k.eq_ignore_ascii_case("view")
                    && matches!(v.to_ascii_lowercase().as_str(), "lg" | "pt" | "cm" | "om")
            });
            Some(is_standalone)
        }
        AppKind::Calendar
            if host == "calendar.google.com" || host.starts_with("calendar.google.") =>
        {
            let is_standalone = path.contains("/r/eventedit")
                || path.contains("/r/settings/addcalendar")
                || path.contains("/r/settings/export");
            Some(is_standalone)
        }
        _ => None,
    }
}

/// Returns `true` when `raw_url` is a standalone subview (e.g. Gmail's "View entire message"
/// `view=lg`, print `view=pt`, show-original `view=om`, or Calendar's `eventedit` /
/// `addcalendar` / `export`) that should open in an in-window overlay `"subview"` WebView
/// so the main SPA stays alive underneath for instant zero-reload Back navigation.
pub fn is_overlay_subview_url(raw_url: &str, app_kind: AppKind) -> bool {
    let Ok(parsed) = Url::parse(raw_url) else {
        return false;
    };
    let scheme = parsed.scheme();
    if scheme != "http" && scheme != "https" {
        return false;
    }
    let Some(host) = parsed.host_str().map(|h| h.to_lowercase()) else {
        return false;
    };
    let path = parsed.path().to_lowercase();
    let query_lower = parsed.query().unwrap_or("").to_lowercase();

    if path.contains("/embed")
        || path.contains("/widget")
        || query_lower.contains("companion")
        || query_lower.contains("embed")
    {
        return false;
    }

    match app_kind {
        AppKind::Mail if host == "mail.google.com" || host.starts_with("mail.google.") => {
            parsed.query_pairs().any(|(k, v)| {
                k.eq_ignore_ascii_case("view")
                    && matches!(v.to_ascii_lowercase().as_str(), "lg" | "pt" | "om")
            })
        }
        AppKind::Calendar
            if host == "calendar.google.com" || host.starts_with("calendar.google.") =>
        {
            path.contains("/r/eventedit")
                || path.contains("/r/settings/addcalendar")
                || path.contains("/r/settings/export")
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_internal_mail_navigation() {
        assert_eq!(
            classify_url("https://mail.google.com/mail/u/0/#inbox", AppKind::Mail),
            UrlCategory::InApp
        );
        assert!(!should_open_in_external_browser(
            "https://mail.google.com/mail/u/0/#inbox",
            AppKind::Mail
        ));
    }

    #[test]
    fn test_auth_keeps_in_app() {
        let auth_urls = [
            "https://accounts.google.com/signin/v2/identifier",
            "https://accounts.google.de/signin/challenge/pwd",
            "https://accounts.youtube.com/accounts/SetSID",
            "https://www.google.com/accounts/SetOSID?continue=https://mail.google.com",
            "https://www.google.com/CheckCookie?continue=https://mail.google.com",
            "https://www.google.com/ServiceLogin?service=mail",
        ];

        for url in auth_urls {
            assert_eq!(
                classify_url(url, AppKind::Mail),
                UrlCategory::Auth,
                "Expected {url} to be classified as Auth for Mail"
            );
            assert!(
                !should_open_in_external_browser(url, AppKind::Mail),
                "Expected {url} to stay in-app"
            );
        }
    }

    #[test]
    fn test_external_links_redirect() {
        let external_urls = [
            "https://github.com/rust-lang/rust",
            "https://nytimes.com/article",
            "http://example.org",
            "https://amazon.com/dp/123",
            "https://zoom.us/j/123456",
        ];

        for url in external_urls {
            assert_eq!(
                classify_url(url, AppKind::Mail),
                UrlCategory::External,
                "Expected {url} to be classified as External for Mail"
            );
            assert!(
                should_open_in_external_browser(url, AppKind::Mail),
                "Expected {url} to open in external browser"
            );
        }
    }

    #[test]
    fn test_google_redirect_to_external() {
        let redirect_url =
            "https://www.google.com/url?q=https://github.com/rust-lang/rust&source=gmail";
        assert_eq!(
            classify_url(redirect_url, AppKind::Mail),
            UrlCategory::External
        );
        assert!(should_open_in_external_browser(redirect_url, AppKind::Mail));
        assert_eq!(
            get_external_browser_target(redirect_url),
            "https://github.com/rust-lang/rust"
        );

        // Google Calendar target inside redirect stays in-app for Calendar, external for Mail
        let internal_redirect =
            "https://www.google.com/url?q=https://calendar.google.com/calendar/u/0/r";
        assert_eq!(
            classify_url(internal_redirect, AppKind::Calendar),
            UrlCategory::InApp
        );
        assert!(!should_open_in_external_browser(
            internal_redirect,
            AppKind::Calendar
        ));
        assert!(should_open_in_external_browser(
            internal_redirect,
            AppKind::Mail
        ));

        // Google Meet redirect must open in external browser for both apps
        let meet_redirect = "https://www.google.com/url?q=https://meet.google.com/abc-defg-hij";
        assert!(should_open_in_external_browser(
            meet_redirect,
            AppKind::Calendar
        ));
        assert!(should_open_in_external_browser(
            meet_redirect,
            AppKind::Mail
        ));
    }

    #[test]
    fn test_mailto_classification() {
        assert_eq!(
            classify_url("mailto:support@example.com", AppKind::Mail),
            UrlCategory::Mailto
        );
        assert!(!should_open_in_external_browser(
            "mailto:support@example.com",
            AppKind::Mail
        ));
    }

    #[test]
    fn test_webcal_classification() {
        assert_eq!(
            classify_url("webcal://example.com/cal.ics", AppKind::Calendar),
            UrlCategory::Webcal
        );
        assert_eq!(
            classify_url("webcals://example.com/cal.ics", AppKind::Calendar),
            UrlCategory::Webcal
        );
        // Calendar keeps webcal in-app for subscription routing
        assert!(!should_open_in_external_browser(
            "webcal://example.com/cal.ics",
            AppKind::Calendar
        ));
        // Mail delegates webcal to external handler/browser
        assert!(should_open_in_external_browser(
            "webcal://example.com/cal.ics",
            AppKind::Mail
        ));
    }

    #[test]
    fn test_google_ecosystem_endpoints_stay_in_app() {
        let shared_ecosystem_urls = [
            "https://calendar-pa.clients6.google.com/calendar/v3/users/me/calendarList",
            "https://clients4.google.com/inbox/sync",
            "https://tasks.google.com/embed",
            "https://keep.google.com/u/0",
            "https://contacts.google.com/widget",
            "https://ogs.google.com/widget/app",
            "https://play.google.com/log",
            "https://fonts.gstatic.com/s/roboto/v30/KFOmCnqEu92Fr1Mu4mxK.woff2",
            "https://lh3.googleusercontent.com/a/default-user=s64",
        ];

        for url in shared_ecosystem_urls {
            assert_eq!(
                classify_url(url, AppKind::Calendar),
                UrlCategory::InApp,
                "Expected {url} to be classified as InApp for Calendar"
            );
            assert!(!should_open_in_external_browser(url, AppKind::Calendar));

            assert_eq!(
                classify_url(url, AppKind::Mail),
                UrlCategory::InApp,
                "Expected {url} to be classified as InApp for Mail"
            );
            assert!(!should_open_in_external_browser(url, AppKind::Mail));
        }
    }

    #[test]
    fn test_external_google_apps_open_in_default_browser() {
        let external_google_urls = [
            "https://meet.google.com/abc-defg-hij",
            "https://drive.google.com/drive/u/0/my-drive",
            "https://docs.google.com/document/d/123/edit",
            "https://sheets.google.com/spreadsheets/d/123",
            "https://slides.google.com/presentation/d/123",
            "https://chat.google.com",
            "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            "https://workspace.google.com/products/calendar",
        ];

        for url in external_google_urls {
            assert_eq!(
                classify_url(url, AppKind::Calendar),
                UrlCategory::External,
                "Expected {url} to open in external browser for Calendar"
            );
            assert!(should_open_in_external_browser(url, AppKind::Calendar));

            assert_eq!(
                classify_url(url, AppKind::Mail),
                UrlCategory::External,
                "Expected {url} to open in external browser for Mail"
            );
            assert!(should_open_in_external_browser(url, AppKind::Mail));
        }

        // Cross-service links open in external browser
        assert!(should_open_in_external_browser(
            "https://calendar.google.com/calendar/u/0/r",
            AppKind::Mail
        ));
        assert!(should_open_in_external_browser(
            "https://mail.google.com/mail/u/0/#inbox",
            AppKind::Calendar
        ));

        // Shortlinks, Maps, Search, Support, Booking pages open externally
        let extra_external = [
            "https://g.co/meet/abc-defg-hij",
            "https://meet.app.goo.gl/xyz123",
            "https://maps.google.com/?q=Berlin",
            "https://www.google.com/maps/place/Berlin",
            "https://www.google.com/search?q=desktop+mail",
            "https://support.google.com/calendar",
            "https://calendar.app.google/abc123",
            "https://photos.google.com/",
            "https://gemini.google.com/",
        ];
        for url in extra_external {
            assert!(
                should_open_in_external_browser(url, AppKind::Calendar),
                "Expected {url} to open externally from Calendar"
            );
            assert!(
                should_open_in_external_browser(url, AppKind::Mail),
                "Expected {url} to open externally from Mail"
            );
        }

        // Auth chooser wrapping an external target (e.g. Meet) opens externally
        let auth_to_meet =
            "https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fmeet.google.com%2Fabc-defg-hij";
        assert!(should_open_in_external_browser(
            auth_to_meet,
            AppKind::Calendar
        ));
        assert!(should_open_in_external_browser(auth_to_meet, AppKind::Mail));

        // Auth chooser wrapping the app's own service stays in-app
        let auth_to_cal =
            "https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fcalendar.google.com%2Fcalendar%2Fu%2F0%2Fr";
        assert!(!should_open_in_external_browser(
            auth_to_cal,
            AppKind::Calendar
        ));

        // mailto: inside Calendar routes externally
        assert!(should_open_in_external_browser(
            "mailto:person@example.com",
            AppKind::Calendar
        ));
    }

    #[test]
    fn test_standalone_subview_detection_for_contextual_back() {
        // Gmail standalone views show Back button
        assert_eq!(
            is_standalone_subview_url(
                "https://mail.google.com/mail/u/0/?ui=2&ik=abc&view=lg&permmsgid=msg-f:123",
                AppKind::Mail
            ),
            Some(true)
        );
        assert_eq!(
            is_standalone_subview_url(
                "https://mail.google.com/mail/u/0/?view=pt&ik=abc",
                AppKind::Mail
            ),
            Some(true)
        );
        assert_eq!(
            is_standalone_subview_url(
                "https://mail.google.com/mail/u/0/?view=cm&fs=1&to=a@b.com",
                AppKind::Mail
            ),
            Some(true)
        );
        // Gmail main SPA hides Back button
        assert_eq!(
            is_standalone_subview_url("https://mail.google.com/mail/u/0/#inbox", AppKind::Mail),
            Some(false)
        );

        // Calendar standalone views show Back button
        assert_eq!(
            is_standalone_subview_url(
                "https://calendar.google.com/calendar/u/0/r/eventedit?text=Sync",
                AppKind::Calendar
            ),
            Some(true)
        );
        assert_eq!(
            is_standalone_subview_url(
                "https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid=http://x/a.ics",
                AppKind::Calendar
            ),
            Some(true)
        );
        // Calendar main SPA hides Back button
        assert_eq!(
            is_standalone_subview_url(
                "https://calendar.google.com/calendar/u/0/r",
                AppKind::Calendar
            ),
            Some(false)
        );

        // Background widget / API URLs do not alter Back button state
        assert_eq!(
            is_standalone_subview_url("https://ogs.google.com/widget/app", AppKind::Mail),
            None
        );
        assert_eq!(
            is_standalone_subview_url(
                "https://fonts.gstatic.com/s/roboto/v30.woff2",
                AppKind::Mail
            ),
            None
        );
    }

    #[test]
    fn test_overlay_subview_url_preserves_main_spa() {
        assert!(is_overlay_subview_url(
            "https://mail.google.com/mail/u/0/?ui=2&ik=abc&view=lg&permmsgid=msg-f:123",
            AppKind::Mail
        ));
        assert!(is_overlay_subview_url(
            "https://mail.google.com/mail/u/0/?view=pt&ik=abc",
            AppKind::Mail
        ));
        assert!(is_overlay_subview_url(
            "https://mail.google.com/mail/u/0/?view=om&th=123",
            AppKind::Mail
        ));
        assert!(!is_overlay_subview_url(
            "https://mail.google.com/mail/u/0/#inbox",
            AppKind::Mail
        ));
        assert!(!is_overlay_subview_url(
            "https://accounts.google.com/ServiceLogin",
            AppKind::Mail
        ));

        assert!(is_overlay_subview_url(
            "https://calendar.google.com/calendar/u/0/r/eventedit?text=Sync",
            AppKind::Calendar
        ));
        assert!(is_overlay_subview_url(
            "https://calendar.google.com/calendar/u/0/r/settings/addcalendar?cid=http://x/a.ics",
            AppKind::Calendar
        ));
        assert!(is_overlay_subview_url(
            "https://calendar.google.com/calendar/u/0/r/settings/export",
            AppKind::Calendar
        ));
        assert!(!is_overlay_subview_url(
            "https://calendar.google.com/calendar/u/0/r",
            AppKind::Calendar
        ));
    }

    #[test]
    fn test_spoofed_google_domains_are_external() {
        let spoofed_urls = [
            "https://google.evil.com/phishing",
            "https://notgoogle.com",
            "https://evil-google.com",
            "https://google.com.attacker.com",
        ];

        for url in spoofed_urls {
            assert_eq!(
                classify_url(url, AppKind::Calendar),
                UrlCategory::External,
                "Expected {url} to be classified as External"
            );
            assert!(
                should_open_in_external_browser(url, AppKind::Calendar),
                "Expected {url} to open in external browser"
            );
        }
    }

    #[test]
    fn test_validate_external_url_scheme_allowlist() {
        assert!(validate_external_url("https://example.com/path?a=1").is_ok());
        assert!(validate_external_url("  http://localhost:8080/test  ").is_ok());

        for bad in [
            "",
            "   ",
            "file:///C:/Windows/System32/calc.exe",
            "ms-msdt:/id PCWDiagnostic /skip force",
            "ms-settings:defaultapps",
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "\\\\evil-server\\share\\payload.exe",
            "//evil-server/share",
            "cmd:calc",
            "https://",
        ] {
            assert!(
                validate_external_url(bad).is_err(),
                "Expected external URL to be rejected: {bad}"
            );
        }
    }
}
