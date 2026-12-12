use crate::{accounts::AccountsState, AppKind};
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

#[derive(Clone, Copy)]
pub struct AppAssets {
    pub icon_512_png: &'static [u8],
    pub icon_ico: &'static [u8],
    pub calendar_blank_256_png: Option<&'static [u8]>,
    pub calendar_blank_512_png: Option<&'static [u8]>,
}

/// Locks an `AccountsState` mutex, recovering gracefully if a prior thread panicked while holding it.
pub fn lock_accounts(mutex: &Mutex<AccountsState>) -> MutexGuard<'_, AccountsState> {
    mutex
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

/// Returns `(width, height, title)` for the dialog window given `AppKind` and `mode`.
pub fn dialog_window_spec(kind: AppKind, mode: &str) -> (f64, f64, &'static str) {
    match (kind, mode) {
        (AppKind::Mail, "welcome") => (520.0, 560.0, "Welcome to Desktop Mail"),
        (AppKind::Mail, "about") => (740.0, 620.0, "About Desktop Mail"),
        (AppKind::Calendar, "welcome") => (520.0, 560.0, "Welcome to Desktop Calendar"),
        (AppKind::Calendar, "about") => (740.0, 620.0, "About Desktop Calendar"),
        (_, _) => (740.0, 620.0, "Settings"),
    }
}

/// Validates a CSS color string (`#hex`, `rgb(...)`, or `rgba(...)`) before forwarding it to the shell WebView.
pub fn is_valid_css_color(color: &str) -> bool {
    let s = color.trim();
    if s.is_empty() || s.len() > 64 {
        return false;
    }
    if let Some(hex) = s.strip_prefix('#') {
        return matches!(hex.len(), 3 | 4 | 6 | 8) && hex.bytes().all(|b| b.is_ascii_hexdigit());
    }
    if (s.starts_with("rgb(") || s.starts_with("rgba(")) && s.ends_with(')') {
        let inner = s
            .trim_start_matches("rgba(")
            .trim_start_matches("rgb(")
            .trim_end_matches(')');
        return !inner.is_empty()
            && inner
                .bytes()
                .all(|b| b.is_ascii_digit() || matches!(b, b',' | b'.' | b' ' | b'%' | b'/'));
    }
    false
}

/// Validates that a Gmail theme background image URL is HTTPS on an allowlisted Google CDN/Mail host.
pub fn is_allowed_theme_image_url(raw_url: &str) -> bool {
    let Ok(parsed) = url::Url::parse(raw_url.trim()) else {
        return false;
    };
    if parsed.scheme() != "https" || !parsed.username().is_empty() || parsed.password().is_some() {
        return false;
    }
    let Some(host) = parsed.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };
    if host.parse::<std::net::IpAddr>().is_ok() {
        return false;
    }
    host == "mail.google.com"
        || host == "ssl.gstatic.com"
        || host == "www.gstatic.com"
        || host == "fonts.gstatic.com"
        || host.ends_with(".gstatic.com")
        || host.ends_with(".googleusercontent.com")
}

/// Extracts unread count from natural Gmail titles, e.g. `"Inbox (66) - ..."`, `"(1,234) Inbox"`,
/// `"Inbox (99+)"`, `"Inbox (1.2k)"`.
pub fn parse_unread_count_from_title(title: &str) -> Option<u32> {
    let start = title.find('(')?;
    let end = title[start..].find(')')?;
    let inner = &title[start + 1..start + end];
    let raw = inner.replace(',', "");
    if let Some(prefix) = raw.strip_suffix('+') {
        prefix.parse::<u32>().ok()
    } else if raw.to_ascii_lowercase().ends_with('k') {
        raw[..raw.len().saturating_sub(1)]
            .parse::<f32>()
            .ok()
            .filter(|k| *k >= 0.0)
            .map(|k| (k * 1000.0) as u32)
    } else {
        raw.parse::<u32>().ok()
    }
}

/// Removes a directory tree with bounded retries so transient WebView2 file locks on close
/// do not prevent cleanup.
pub fn remove_dir_all_with_retry(path: &Path, attempts: usize, delay: Duration) {
    for attempt in 0..attempts.max(1) {
        if !path.exists() || std::fs::remove_dir_all(path).is_ok() {
            return;
        }
        if attempt + 1 < attempts {
            std::thread::sleep(delay);
        }
    }
}

#[cfg(target_os = "windows")]
mod windows_host {
    use super::{dialog_window_spec, lock_accounts, remove_dir_all_with_retry, AppAssets};
    use crate::{
        accounts::{
            account_id_from_webview_label, avatar_cache_path, download_avatar_to_cache,
            format_toast_attribution, profile_dir, webview_label, AccountInfo, AccountsState,
        },
        scripts::{
            get_content_bundle, get_dialog_bundle, get_menu_bundle, get_shell_bundle,
            ProfilePayload, ThemePayload,
        },
        AppKind, DesktopAppConfig,
    };
    use std::path::{Path, PathBuf};
    use std::sync::{
        atomic::{AtomicU64, Ordering},
        Mutex, OnceLock,
    };
    use tauri::{
        webview::WebviewBuilder, window::WindowBuilder, AppHandle, Manager, PhysicalPosition,
        PhysicalSize, Rect, Runtime, WebviewUrl, WebviewWindowBuilder, WindowEvent,
    };

    // Standard Microsoft Edge on Windows 11 User-Agent required by Google Services
    const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
    const TITLEBAR_LOGICAL_HEIGHT: f64 = 32.0;

    struct AppAccounts(Mutex<AccountsState>);
    struct AppHotkey(Mutex<Option<crate::hotkey::GlobalHotkeyManager>>);
    struct AppTasksHotkey(Mutex<Option<crate::hotkey::GlobalHotkeyManager>>);
    struct AppUpdater(Mutex<crate::updater::UpdateState>);

    fn lock_hotkey(
        mutex: &Mutex<Option<crate::hotkey::GlobalHotkeyManager>>,
    ) -> std::sync::MutexGuard<'_, Option<crate::hotkey::GlobalHotkeyManager>> {
        mutex
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn bring_mail_to_foreground_and_compose<R: Runtime>(app: &AppHandle<R>) {
        if let Some(w) = app.get_window("main") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
        if app.get_webview("subview").is_some() {
            close_subview(app);
        }
        let label = active_webview_label(app);
        if let Some(wv) = app.get_webview(&label) {
            let on_main_mail_spa = wv
                .url()
                .ok()
                .map(|cur| {
                    cur.host_str()
                        .map(|h| h == "mail.google.com" || h.starts_with("mail.google."))
                        .unwrap_or(false)
                        && crate::is_standalone_subview_url(cur.as_str(), AppKind::Mail)
                            == Some(false)
                })
                .unwrap_or(false);

            if on_main_mail_spa {
                let _ = wv.eval(
                    "var base = (window.location.hash || '#inbox').split('?')[0] || '#inbox'; window.location.hash = base + '?compose=new';",
                );
            } else if let Ok(parsed) =
                "https://mail.google.com/mail/u/0/#inbox?compose=new".parse::<tauri::Url>()
            {
                update_shell_back_state(app, parsed.as_str());
                let _ = wv.navigate(parsed);
            }
            let _ = wv.set_focus();
        }
    }

    fn bring_calendar_to_foreground_view<R: Runtime>(app: &AppHandle<R>, tasks_view: bool) {
        if let Some(w) = app.get_window("main") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
        if app.get_webview("subview").is_some() {
            close_subview(app);
        }
        let label = active_webview_label(app);
        if let Some(wv) = app.get_webview(&label) {
            let current_url = wv.url().ok().map(|u| u.to_string());
            if let Some(target_url) =
                crate::hotkey::calendar_view_target_url(current_url.as_deref(), tasks_view)
            {
                if let Ok(parsed) = target_url.parse::<tauri::Url>() {
                    update_shell_back_state(app, parsed.as_str());
                    let _ = wv.navigate(parsed);
                }
            }
            let _ = wv.set_focus();
        }
    }

    fn bring_calendar_to_foreground<R: Runtime>(app: &AppHandle<R>) {
        bring_calendar_to_foreground_view(app, false);
    }

    fn bring_calendar_tasks_to_foreground<R: Runtime>(app: &AppHandle<R>) {
        bring_calendar_to_foreground_view(app, true);
    }

    struct AppHostState {
        config: DesktopAppConfig,
        assets: AppAssets,
        zoom_bits: AtomicU64,
        icon_path: OnceLock<PathBuf>,
    }

    impl AppHostState {
        fn new(config: DesktopAppConfig, assets: AppAssets) -> Self {
            Self {
                config,
                assets,
                zoom_bits: AtomicU64::new(0x3ff0_0000_0000_0000), // 1.0f64
                icon_path: OnceLock::new(),
            }
        }

        fn zoom(&self) -> f64 {
            f64::from_bits(self.zoom_bits.load(Ordering::Relaxed))
        }

        fn set_zoom(&self, zoom: f64) -> f64 {
            let clamped = zoom.clamp(0.5, 2.5);
            self.zoom_bits.store(clamped.to_bits(), Ordering::Relaxed);
            clamped
        }

        fn app_id(&self) -> &'static str {
            self.config.app_id()
        }
    }

    fn get_zoom<R: Runtime>(app: &AppHandle<R>) -> f64 {
        app.state::<AppHostState>().zoom()
    }

    fn active_webview_label<R: Runtime>(app: &AppHandle<R>) -> String {
        let state = app.state::<AppAccounts>();
        let guard = lock_accounts(&state.0);
        webview_label(&guard.active_account_id)
    }

    fn set_zoom_level<R: Runtime>(app: &AppHandle<R>, zoom: f64) {
        let clamped = app.state::<AppHostState>().set_zoom(zoom);
        let label = active_webview_label(app);
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.set_zoom(clamped);
        }
    }

    fn titlebar_physical_height(scale_factor: f64) -> u32 {
        (TITLEBAR_LOGICAL_HEIGHT * scale_factor.max(1.0)).round() as u32
    }

    fn sync_child_webview_bounds<R: Runtime>(
        app: &AppHandle<R>,
        width: u32,
        height: u32,
        scale_factor: f64,
    ) {
        let bar_h = titlebar_physical_height(scale_factor).min(height);
        if let Some(shell) = app.get_webview("shell") {
            let _ = shell.set_bounds(Rect {
                position: PhysicalPosition::new(0, 0).into(),
                size: PhysicalSize::new(width, bar_h).into(),
            });
        }

        let labels: Vec<String> = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            guard
                .accounts
                .iter()
                .map(|a| webview_label(&a.id))
                .collect()
        };

        for label in labels {
            if let Some(content) = app.get_webview(&label) {
                let _ = content.set_bounds(Rect {
                    position: PhysicalPosition::new(0, bar_h as i32).into(),
                    size: PhysicalSize::new(width, height.saturating_sub(bar_h)).into(),
                });
            }
        }

        if let Some(subview) = app.get_webview("subview") {
            let _ = subview.set_bounds(Rect {
                position: PhysicalPosition::new(0, bar_h as i32).into(),
                size: PhysicalSize::new(width, height.saturating_sub(bar_h)).into(),
            });
        }
    }

    fn broadcast_accounts_state<R: Runtime>(app: &AppHandle<R>) {
        let json = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            serde_json::to_string(&*guard).unwrap_or_default()
        };
        if json.is_empty() {
            return;
        }
        let js = format!(
            "window.__desktop_update_accounts && window.__desktop_update_accounts({});",
            json
        );
        if let Some(shell) = app.get_webview("shell") {
            let _ = shell.eval(&js);
        }
        if let Some(dialog) = app.get_webview_window("dialog") {
            let _ = dialog.eval(&js);
        }
    }

    fn broadcast_update_state<R: Runtime>(app: &AppHandle<R>) {
        let json = {
            let state = app.state::<AppUpdater>();
            let guard = state
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            serde_json::to_string(&*guard).unwrap_or_default()
        };
        if json.is_empty() {
            return;
        }
        let js = format!(
            "window.__desktop_ui && window.__desktop_ui.setUpdateState && window.__desktop_ui.setUpdateState({});",
            json
        );
        if let Some(shell) = app.get_webview("shell") {
            let _ = shell.eval(&js);
        }
        if let Some(dialog) = app.get_webview_window("dialog") {
            let _ = dialog.eval(&js);
        }
    }

    fn run_background_update_check<R: Runtime>(app: AppHandle<R>) -> crate::updater::UpdateState {
        {
            let state = app.state::<AppUpdater>();
            let guard = state
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if matches!(
                guard.status,
                crate::updater::UpdateStatus::Checking
                    | crate::updater::UpdateStatus::Downloading
                    | crate::updater::UpdateStatus::Ready
            ) {
                return guard.clone();
            }
        }

        let (kind, app_id) = {
            let host = app.state::<AppHostState>();
            (host.config.kind, host.app_id().to_string())
        };

        let app_progress = app.clone();
        let result = crate::updater::check_and_stage_update(
            kind,
            env!("CARGO_PKG_VERSION"),
            &app_id,
            move |progress| {
                {
                    let state = app_progress.state::<AppUpdater>();
                    let mut guard = state
                        .0
                        .lock()
                        .unwrap_or_else(|poisoned| poisoned.into_inner());
                    *guard = progress;
                }
                broadcast_update_state(&app_progress);
            },
        );

        let final_state = match result {
            Ok(st) => st,
            Err(err) => {
                let mut st = crate::updater::UpdateState::idle(env!("CARGO_PKG_VERSION"));
                st.status = crate::updater::UpdateStatus::Error;
                st.error = Some(err);
                st
            }
        };

        {
            let state = app.state::<AppUpdater>();
            let mut guard = state
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            *guard = final_state.clone();
        }
        broadcast_update_state(&app);
        final_state
    }

    fn set_shell_back_visible<R: Runtime>(app: &AppHandle<R>, visible: bool) {
        if let Some(shell) = app.get_webview("shell") {
            let js = format!(
                "window.__desktop_set_back_visible && window.__desktop_set_back_visible({});",
                visible
            );
            let _ = shell.eval(&js);
        }
    }

    fn update_shell_back_state<R: Runtime>(app: &AppHandle<R>, url_str: &str) {
        let kind = app.state::<AppHostState>().config.kind;
        if let Some(visible) = crate::is_standalone_subview_url(url_str, kind) {
            set_shell_back_visible(app, visible);
        }
    }

    fn close_subview<R: Runtime>(app: &AppHandle<R>) {
        if let Some(sv) = app.get_webview("subview") {
            let _ = sv.close();
        }
        let label = active_webview_label(app);
        if let Some(wv) = app.get_webview(&label) {
            let _ = wv.show();
            let _ = wv.set_focus();
            if let Ok(url) = wv.url() {
                update_shell_back_state(app, url.as_str());
                return;
            }
        }
        set_shell_back_visible(app, false);
    }

    fn open_subview<R: Runtime>(app: &AppHandle<R>, account_id: &str, url: tauri::Url) {
        if let Some(sv) = app.get_webview("subview") {
            let _ = sv.close();
        }
        let Some(window) = app.get_window("main") else {
            return;
        };

        let host = app.state::<AppHostState>();
        let kind = host.config.kind;
        let app_id = host.app_id();
        let default_w = host.config.width as u32;
        let default_h = host.config.height as u32;

        let account_opt = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            guard.accounts.iter().find(|a| a.id == account_id).cloned()
        };

        let scale = window.scale_factor().unwrap_or(1.0);
        let size = window
            .inner_size()
            .unwrap_or(PhysicalSize::new(default_w, default_h));
        let bar_h = titlebar_physical_height(scale).min(size.height);

        let init_script = "window.addEventListener('keydown', function(e) { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); document.title = '__desktop_cmd__:subview_back'; } }, true);";

        let app_cmd = app.clone();
        let app_nav = app.clone();
        let app_win = app.clone();

        let mut builder = WebviewBuilder::new("subview", WebviewUrl::External(url))
            .user_agent(USER_AGENT)
            .initialization_script(init_script);

        if let Some(ref acc) = account_opt {
            if let Some(dir) = profile_dir(app_id, acc) {
                let _ = std::fs::create_dir_all(&dir);
                builder = builder.data_directory(dir);
            }
        }

        builder = builder
            .on_document_title_changed(move |_wv, title| {
                if title == "__desktop_cmd__:subview_back" {
                    close_subview(&app_cmd);
                }
            })
            .on_navigation(move |nav_url| {
                let url_str = nav_url.as_str();
                if crate::should_open_in_external_browser(url_str, kind) {
                    let target = crate::get_external_browser_target(url_str);
                    let _ = shell_open(&app_nav, target);
                    false
                } else if crate::is_standalone_subview_url(url_str, kind) == Some(false) {
                    // Returning to main SPA -> close overlay subview cleanly
                    close_subview(&app_nav);
                    false
                } else {
                    true
                }
            })
            .on_new_window(move |new_url, _features| {
                let url_str = new_url.as_str();
                if crate::should_open_in_external_browser(url_str, kind) {
                    let target = crate::get_external_browser_target(url_str);
                    let _ = shell_open(&app_win, target);
                } else if new_url.scheme() != "about" && new_url.scheme() != "javascript" {
                    if let Some(sv) = app_win.get_webview("subview") {
                        let _ = sv.navigate(new_url);
                    }
                }
                tauri::webview::NewWindowResponse::Deny
            });

        if let Ok(sv) = window.add_child(
            builder,
            PhysicalPosition::new(0, bar_h as i32),
            PhysicalSize::new(size.width, size.height.saturating_sub(bar_h)),
        ) {
            let active_label = active_webview_label(app);
            if let Some(content_wv) = app.get_webview(&active_label) {
                let _ = content_wv.hide();
            }
            let _ = sv.set_zoom(get_zoom(app));
            let _ = sv.set_focus();
            set_shell_back_visible(app, true);
        }
    }

    fn broadcast_notifications_enabled<R: Runtime>(app: &AppHandle<R>, enabled: bool) {
        let labels: Vec<String> = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            guard
                .accounts
                .iter()
                .map(|a| webview_label(&a.id))
                .collect()
        };
        let js = format!("window.__DESKTOP_NOTIFICATIONS_ENABLED__ = {};", enabled);
        for label in labels {
            if let Some(wv) = app.get_webview(&label) {
                let _ = wv.eval(&js);
            }
        }
    }

    fn switch_to_account<R: Runtime>(app: &AppHandle<R>, account_id: &str) -> AccountsState {
        if let Some(sv) = app.get_webview("subview") {
            let _ = sv.close();
        }
        let app_id = app.state::<AppHostState>().app_id();
        let (snapshot, labels_to_toggle) = {
            let state = app.state::<AppAccounts>();
            let mut guard = lock_accounts(&state.0);
            if guard.set_active(account_id) {
                let _ = guard.save(app_id);
            }
            let active_id = guard.active_account_id.clone();
            let toggles: Vec<(String, bool)> = guard
                .accounts
                .iter()
                .map(|a| (webview_label(&a.id), a.id == active_id))
                .collect();
            (guard.clone(), toggles)
        };

        for (label, is_active) in labels_to_toggle {
            if let Some(wv) = app.get_webview(&label) {
                if is_active {
                    let _ = wv.show();
                    let _ = wv.set_focus();
                    let _ = wv.set_zoom(get_zoom(app));
                    if let Ok(url) = wv.url() {
                        update_shell_back_state(app, url.as_str());
                    }
                    let _ = wv
                        .eval("window.__desktop_sync_theme && window.__desktop_sync_theme(true);");
                } else {
                    let _ = wv.hide();
                }
            }
        }

        broadcast_accounts_state(app);
        snapshot
    }

    fn update_mail_unread<R: Runtime>(
        app: &AppHandle<R>,
        win: &tauri::Window<R>,
        account_id: &str,
        count: u32,
    ) {
        let (changed, total) = {
            let state = app.state::<AppAccounts>();
            let mut guard = lock_accounts(&state.0);
            guard.set_unread_count(account_id, count)
        };
        if changed {
            broadcast_accounts_state(app);
        }
        let badge_count = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            if guard.show_unread_badge {
                total
            } else {
                0
            }
        };
        let icon_bytes = app.state::<AppHostState>().assets.icon_512_png;
        apply_unread_count(win, badge_count, icon_bytes);
    }

    fn spawn_account_webview<R: Runtime>(
        app: &AppHandle<R>,
        window: &tauri::Window<R>,
        account: &AccountInfo,
        url_str: &str,
        visible: bool,
        notifications_enabled: bool,
    ) {
        let label = webview_label(&account.id);
        if app.get_webview(&label).is_some() {
            return;
        }

        let Ok(parsed_url) = url_str.parse() else {
            return;
        };

        let host = app.state::<AppHostState>();
        let kind = host.config.kind;
        let app_id = host.app_id();
        let initial_url = host.config.initial_url.clone();
        let default_w = host.config.width as u32;
        let default_h = host.config.height as u32;

        let scale = window.scale_factor().unwrap_or(1.0);
        let size = window
            .inner_size()
            .unwrap_or(PhysicalSize::new(default_w, default_h));
        let bar_h = titlebar_physical_height(scale).min(size.height);

        let content_script = format!(
            "window.__DESKTOP_NOTIFICATIONS_ENABLED__ = {};\n{}",
            notifications_enabled,
            get_content_bundle(kind)
        );

        let app_cmd = app.clone();
        let win_cmd = window.clone();
        let app_nav = app.clone();
        let app_win = app.clone();
        let label_nav = label.clone();
        let label_win = label.clone();
        let acc_id_title = account.id.clone();
        let acc_id_nav = account.id.clone();
        let acc_id_win = account.id.clone();
        let initial_url_nav = initial_url.clone();
        let initial_url_win = initial_url;

        let mut content_builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed_url))
            .user_agent(USER_AGENT)
            .initialization_script(&content_script);

        if let Some(dir) = profile_dir(app_id, account) {
            let _ = std::fs::create_dir_all(&dir);
            content_builder = content_builder.data_directory(dir);
        }

        content_builder = content_builder
            .on_document_title_changed(move |_webview, title| {
                if let Some(cmd) = title.strip_prefix("__desktop_cmd__:") {
                    if let Some(hex_data) = cmd.strip_prefix("notify:") {
                        if let Some(json_str) = crate::scripts::from_hex(hex_data) {
                            if let Ok(payload) = serde_json::from_str::<
                                crate::scripts::NotificationPayload,
                            >(&json_str)
                            {
                                let meeting_url =
                                    crate::toast::resolve_notification_meeting_url(&payload);
                                show_native_toast(
                                    &app_cmd,
                                    &payload.title,
                                    payload.body.as_deref().unwrap_or(""),
                                    payload.tag.as_deref(),
                                    payload.silent.unwrap_or(false),
                                    meeting_url.as_deref(),
                                    Some(&acc_id_title),
                                );
                            }
                        }
                        return;
                    }
                    if let Some(hex_data) = cmd.strip_prefix("profile:") {
                        if let Some(json_str) = crate::scripts::from_hex(hex_data) {
                            if let Ok(profile) = serde_json::from_str::<ProfilePayload>(&json_str) {
                                let avatar_url_to_fetch = {
                                    let state = app_cmd.state::<AppAccounts>();
                                    let mut guard = lock_accounts(&state.0);
                                    let (changed, avatar_changed) = guard.update_profile(
                                        &acc_id_title,
                                        profile.email,
                                        profile.name,
                                        profile.avatar_url.clone(),
                                    );
                                    if changed {
                                        let _ = guard.save(app_id);
                                    }
                                    if avatar_changed {
                                        profile.avatar_url
                                    } else {
                                        None
                                    }
                                };
                                broadcast_accounts_state(&app_cmd);
                                if let Some(url) = avatar_url_to_fetch {
                                    let app_dl = app_cmd.clone();
                                    let acc_dl = acc_id_title.clone();
                                    std::thread::spawn(move || {
                                        if let Some(path) =
                                            download_avatar_to_cache(app_id, &acc_dl, &url)
                                        {
                                            let state = app_dl.state::<AppAccounts>();
                                            let mut guard = lock_accounts(&state.0);
                                            if guard.set_avatar_local_path(&acc_dl, &path) {
                                                let _ = guard.save(app_id);
                                            }
                                        }
                                    });
                                }
                            }
                        }
                        return;
                    }
                    if let Some(hex_data) = cmd.strip_prefix("open_external:") {
                        if let Some(raw_url) = crate::scripts::from_hex(hex_data) {
                            let target = crate::get_external_browser_target(&raw_url);
                            if crate::should_open_in_external_browser(&target, kind)
                                || crate::should_open_in_external_browser(&raw_url, kind)
                            {
                                if let Ok(parsed) = crate::validate_external_url(&target) {
                                    let _ = shell_open(&app_cmd, parsed.as_str());
                                }
                            }
                        }
                        return;
                    }
                    if cmd == "theme_loading:1" {
                        if _webview.label() == active_webview_label(&app_cmd) {
                            apply_shell_theme_loading(&app_cmd, true);
                        }
                        return;
                    }
                    if let Some(hex_data) = cmd.strip_prefix("theme:") {
                        if _webview.label() == active_webview_label(&app_cmd) {
                            if let Some(json_str) = crate::scripts::from_hex(hex_data) {
                                if let Ok(payload) = serde_json::from_str::<ThemePayload>(&json_str)
                                {
                                    if let Some(bg) = payload.bg_color.as_deref() {
                                        apply_shell_theme(&app_cmd, payload.is_dark, Some(bg));
                                    } else if let Some(img_url) = payload.bg_image_url {
                                        if crate::host::is_allowed_theme_image_url(&img_url) {
                                            if let Some((is_dark, rgb)) =
                                                get_cached_theme_color(app_id, &img_url)
                                            {
                                                apply_shell_theme(&app_cmd, is_dark, Some(&rgb));
                                            } else {
                                                let app_bg = app_cmd.clone();
                                                let label_bg = _webview.label().to_string();
                                                let fallback_dark = payload.is_dark;
                                                std::thread::spawn(move || {
                                                    let sampled = sample_theme_image_top_color(
                                                        app_id, &img_url,
                                                    );
                                                    if active_webview_label(&app_bg) != label_bg {
                                                        return;
                                                    }
                                                    match sampled {
                                                        Some((is_dark, rgb)) => {
                                                            store_cached_theme_color(
                                                                app_id, &img_url, is_dark, &rgb,
                                                            );
                                                            apply_shell_theme(
                                                                &app_bg,
                                                                is_dark,
                                                                Some(&rgb),
                                                            );
                                                        }
                                                        None => {
                                                            let fallback_bg = if fallback_dark {
                                                                "#1f1f1f"
                                                            } else {
                                                                "#f6f8fc"
                                                            };
                                                            apply_shell_theme(
                                                                &app_bg,
                                                                fallback_dark,
                                                                Some(fallback_bg),
                                                            );
                                                        }
                                                    }
                                                });
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        return;
                    }
                    if kind == AppKind::Mail {
                        if let Some(unread_str) = cmd.strip_prefix("unread:") {
                            if let Ok(count) = unread_str.parse::<u32>() {
                                update_mail_unread(&app_cmd, &win_cmd, &acc_id_title, count);
                            }
                        }
                    }
                }
            })
            .on_navigation(move |url| {
                if url.scheme() == "desktop-app" {
                    return false;
                }

                let url_str = url.as_str();
                if kind == AppKind::Calendar
                    && (url.scheme() == "webcal" || url.scheme() == "webcals")
                {
                    let target = crate::to_calendar_subscribe_url(url_str);
                    if let Ok(parsed_target) = target.parse() {
                        if let Some(wv) = app_nav.get_webview(&label_nav) {
                            let _ = wv.navigate(parsed_target);
                        }
                    }
                    return false;
                }

                if let Some(host) = url.host_str() {
                    if host == "workspace.google.com" {
                        if let Some(wv) = app_nav.get_webview(&label_nav) {
                            if let Ok(target_json) = serde_json::to_string(&initial_url_nav) {
                                let _ =
                                    wv.eval(format!("window.location.replace({});", target_json));
                            }
                        }
                        return false;
                    }
                }

                if crate::should_open_in_external_browser(url_str, kind) {
                    let target = crate::get_external_browser_target(url_str);
                    let _ = shell_open(&app_nav, target);
                    false
                } else if crate::is_overlay_subview_url(url_str, kind) {
                    let open_overlay = match kind {
                        AppKind::Mail => true,
                        AppKind::Calendar => app_nav
                            .get_webview(&label_nav)
                            .and_then(|wv| wv.url().ok())
                            .map(|u| {
                                u.as_str() != url_str && u.as_str().contains("calendar.google.")
                            })
                            .unwrap_or(false),
                    };
                    if open_overlay {
                        open_subview(&app_nav, &acc_id_nav, url.clone());
                        false
                    } else {
                        update_shell_back_state(&app_nav, url_str);
                        true
                    }
                } else {
                    if label_nav == active_webview_label(&app_nav) {
                        if let Some(host) = url.host_str() {
                            let h = host.to_ascii_lowercase();
                            if (kind == AppKind::Mail && h == "mail.google.com")
                                || (kind == AppKind::Calendar && h == "calendar.google.com")
                            {
                                apply_shell_theme_loading(&app_nav, true);
                            } else if h.contains("accounts.google.") || h == "myaccount.google.com"
                            {
                                apply_shell_theme_loading(&app_nav, false);
                            }
                        }
                    }
                    update_shell_back_state(&app_nav, url_str);
                    true
                }
            })
            .on_new_window(move |url, _features| {
                let url_str = url.as_str();
                if kind == AppKind::Calendar
                    && (url.scheme() == "webcal" || url.scheme() == "webcals")
                {
                    let target = crate::to_calendar_subscribe_url(url_str);
                    if let Ok(parsed_target) = target.parse() {
                        if let Some(wv) = app_win.get_webview(&label_win) {
                            let _ = wv.navigate(parsed_target);
                        }
                    }
                    return tauri::webview::NewWindowResponse::Deny;
                }

                if let Some(host) = url.host_str() {
                    if host == "workspace.google.com" {
                        if let Some(wv) = app_win.get_webview(&label_win) {
                            if let Ok(target_json) = serde_json::to_string(&initial_url_win) {
                                let _ =
                                    wv.eval(format!("window.location.replace({});", target_json));
                            }
                        }
                        return tauri::webview::NewWindowResponse::Deny;
                    }
                }

                if crate::should_open_in_external_browser(url_str, kind) {
                    let target = crate::get_external_browser_target(url_str);
                    let _ = shell_open(&app_win, target);
                    tauri::webview::NewWindowResponse::Deny
                } else {
                    if kind == AppKind::Mail && url.scheme() == "mailto" {
                        if let Some(compose_url) = crate::resolve_mail_target_url(url_str) {
                            if let Ok(parsed) = compose_url.parse() {
                                update_shell_back_state(&app_win, &compose_url);
                                if let Some(wv) = app_win.get_webview(&label_win) {
                                    let _ = wv.navigate(parsed);
                                }
                            }
                        }
                    } else if url.scheme() != "about" && url.scheme() != "javascript" {
                        if crate::is_overlay_subview_url(url_str, kind) {
                            open_subview(&app_win, &acc_id_win, url);
                        } else {
                            update_shell_back_state(&app_win, url_str);
                            if let Some(wv) = app_win.get_webview(&label_win) {
                                let _ = wv.navigate(url);
                            }
                        }
                    }
                    tauri::webview::NewWindowResponse::Deny
                }
            });

        if let Ok(wv) = window.add_child(
            content_builder,
            PhysicalPosition::new(0, bar_h as i32),
            PhysicalSize::new(size.width, size.height.saturating_sub(bar_h)),
        ) {
            if visible {
                let _ = wv.set_zoom(get_zoom(app));
                if (kind == AppKind::Mail && url_str.contains("mail.google.com"))
                    || (kind == AppKind::Calendar && url_str.contains("calendar.google.com"))
                {
                    apply_shell_theme_loading(app, true);
                }
            } else {
                let _ = wv.hide();
            }
        }
    }

    fn position_dialog_over_main<R: Runtime>(
        app: &AppHandle<R>,
        dlg: &tauri::WebviewWindow<R>,
        w: f64,
        h: f64,
    ) {
        if let Some(main_win) = app.get_window("main") {
            if !main_win.is_minimized().unwrap_or(false) {
                if let (Ok(main_pos), Ok(main_size)) =
                    (main_win.outer_position(), main_win.outer_size())
                {
                    let scale = main_win.scale_factor().unwrap_or(1.0);
                    let dlg_w = (w * scale).round() as i32;
                    let dlg_h = (h * scale).round() as i32;
                    let x = main_pos.x + (main_size.width as i32 - dlg_w) / 2;
                    let y = main_pos.y + (main_size.height as i32 - dlg_h) / 2;
                    let _ = dlg.set_position(tauri::PhysicalPosition::new(x, y));
                    return;
                }
            }
        }
        let _ = dlg.center();
    }

    fn set_main_modal_locked<R: Runtime>(app: &AppHandle<R>, locked: bool) {
        if let Some(main_win) = app.get_window("main") {
            if let Ok(hwnd) = main_win.hwnd() {
                unsafe {
                    crate::set_window_enabled_win32(hwnd.0 as isize, !locked);
                }
            }
            if !locked {
                let _ = main_win.set_focus();
            }
        }
    }

    fn open_dialog_window_impl<R: Runtime>(
        app: &AppHandle<R>,
        mode: &str,
        is_first_run: bool,
        show_immediately: bool,
    ) {
        let kind = app.state::<AppHostState>().config.kind;
        let (w, h, title) = dialog_window_spec(kind, mode);

        if let Some(existing) = app.get_webview_window("dialog") {
            let _ = existing.set_title(title);
            let _ = existing.set_size(tauri::LogicalSize::new(w, h));
            let js = format!(
                "window.__desktop_open_dialog_mode && window.__desktop_open_dialog_mode('{}');",
                mode
            );
            let _ = existing.eval(&js);
            broadcast_accounts_state(app);
            broadcast_update_state(app);
            if show_immediately {
                position_dialog_over_main(app, &existing, w, h);
                set_main_modal_locked(app, true);
                let _ = existing.show();
                let _ = existing.set_focus();
            }
            return;
        }

        let dialog_script = get_dialog_bundle(kind, mode, is_first_run);
        let mut builder =
            WebviewWindowBuilder::new(app, "dialog", WebviewUrl::App("dialog.html".into()))
                .title(title)
                .inner_size(w, h)
                .resizable(false)
                .decorations(false)
                // Prevent Windows 11 DWM from painting an accent-colored 1px top line
                // in tao's WM_NCCALCSIZE top_inset non-client strip.
                .transparent(true)
                .shadow(true)
                .visible(show_immediately)
                .focused(show_immediately)
                .center()
                .initialization_script(&dialog_script);

        if let Some(main_win) = app.get_window("main") {
            if let Ok(hwnd) = main_win.hwnd() {
                builder = builder.owner_raw(hwnd);
            }
        }

        match builder.build() {
            Ok(dlg) => {
                if let Ok(hwnd_obj) = dlg.hwnd() {
                    unsafe {
                        crate::apply_window_rounded_corners_win32(hwnd_obj.0 as isize);
                    }
                }
                position_dialog_over_main(app, &dlg, w, h);
                if show_immediately {
                    set_main_modal_locked(app, true);
                    let _ = dlg.set_focus();
                }
                let dlg_hide = dlg.clone();
                let app_for_event = app.clone();
                dlg.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        set_main_modal_locked(&app_for_event, false);
                        let _ = dlg_hide.hide();
                    }
                    WindowEvent::Destroyed => {
                        set_main_modal_locked(&app_for_event, false);
                    }
                    _ => {}
                });
            }
            Err(e) => {
                eprintln!("[Dialog] Failed to open {} dialog: {}", mode, e);
            }
        }
    }

    fn ensure_menu_window_impl<R: Runtime>(app: &AppHandle<R>) -> Option<tauri::WebviewWindow<R>> {
        if let Some(existing) = app.get_webview_window("menu") {
            return Some(existing);
        }

        let kind = app.state::<AppHostState>().config.kind;
        let menu_script = get_menu_bundle(kind);
        let mut builder =
            WebviewWindowBuilder::new(app, "menu", WebviewUrl::App("menu.html".into()))
                .title("Menu")
                .inner_size(268.0, 250.0)
                .resizable(false)
                .decorations(false)
                // Prevent Windows 11 DWM from painting an accent-colored 1px top line
                // in tao's WM_NCCALCSIZE top_inset non-client strip.
                .transparent(true)
                .shadow(true)
                .visible(false)
                .skip_taskbar(true)
                .initialization_script(&menu_script);

        if let Some(main_win) = app.get_window("main") {
            if let Ok(hwnd) = main_win.hwnd() {
                builder = builder.owner_raw(hwnd);
            }
        }

        match builder.build() {
            Ok(menu_win) => {
                if let Ok(hwnd_obj) = menu_win.hwnd() {
                    unsafe {
                        crate::apply_window_rounded_corners_win32(hwnd_obj.0 as isize);
                    }
                }
                let win_hide = menu_win.clone();
                menu_win.on_window_event(move |event| match event {
                    WindowEvent::CloseRequested { api, .. } => {
                        api.prevent_close();
                        let _ = win_hide.hide();
                    }
                    WindowEvent::Focused(false) => {
                        let _ = win_hide.hide();
                    }
                    _ => {}
                });
                Some(menu_win)
            }
            Err(e) => {
                eprintln!("[Menu] Failed to create floating menu window: {}", e);
                None
            }
        }
    }

    #[allow(deprecated)]
    fn shell_open<R: Runtime>(app: &AppHandle<R>, url: impl AsRef<str>) -> Result<(), String> {
        use tauri_plugin_shell::ShellExt;
        let url_str = url.as_ref();
        app.shell()
            .open(url_str, None)
            .map_err(|e| format!("Failed to open external url {}: {}", url_str, e))
    }

    fn navigate_active_target<R: Runtime>(app: &AppHandle<R>, target_url: &str) {
        if let Some(window) = app.get_window("main") {
            let _ = window.show();
            let _ = window.unminimize();
            let _ = window.set_focus();
        }
        let label = active_webview_label(app);
        if let Some(wv) = app.get_webview(&label) {
            if let Ok(parsed) = target_url.parse() {
                let _ = wv.navigate(parsed);
            }
        }
    }

    fn dirs_local_data(app_id: &str) -> PathBuf {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir)
            .join(app_id)
    }

    static THEME_COLOR_CACHE: OnceLock<Mutex<std::collections::HashMap<String, (bool, String)>>> =
        OnceLock::new();

    fn get_cached_theme_color(app_id: &str, image_url: &str) -> Option<(bool, String)> {
        let map_lock = THEME_COLOR_CACHE.get_or_init(|| {
            let path = dirs_local_data(app_id).join("theme_cache.json");
            let loaded = std::fs::read_to_string(path)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();
            Mutex::new(loaded)
        });
        let guard = map_lock
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        guard.get(image_url).cloned()
    }

    fn store_cached_theme_color(app_id: &str, image_url: &str, is_dark: bool, rgb: &str) {
        let map_lock =
            THEME_COLOR_CACHE.get_or_init(|| Mutex::new(std::collections::HashMap::new()));
        let snapshot = {
            let mut guard = map_lock
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if guard.len() > 32 {
                guard.clear();
            }
            guard.insert(image_url.to_string(), (is_dark, rgb.to_string()));
            serde_json::to_string(&*guard).ok()
        };
        if let Some(json) = snapshot {
            let dir = dirs_local_data(app_id);
            let _ = std::fs::create_dir_all(&dir);
            let _ = std::fs::write(dir.join("theme_cache.json"), json);
        }
    }

    #[derive(Clone, Default, serde::Serialize)]
    struct ShellThemeState {
        is_dark: bool,
        bg_color: Option<String>,
        is_loading: bool,
    }

    static CURRENT_SHELL_THEME: OnceLock<Mutex<ShellThemeState>> = OnceLock::new();

    fn shell_theme_lock() -> &'static Mutex<ShellThemeState> {
        CURRENT_SHELL_THEME.get_or_init(|| Mutex::new(ShellThemeState::default()))
    }

    fn apply_shell_theme_loading<R: Runtime>(app: &AppHandle<R>, is_loading: bool) {
        {
            let mut guard = shell_theme_lock()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            guard.is_loading = is_loading;
        }
        if let Some(shell_wv) = app.get_webview("shell") {
            let js = format!(
                "window.__desktop_shell_set_theme && window.__desktop_shell_set_theme(false, null, {});",
                is_loading
            );
            let _ = shell_wv.eval(&js);
        }
    }

    fn apply_shell_theme<R: Runtime>(app: &AppHandle<R>, is_dark: bool, bg_color: Option<&str>) {
        let safe_bg = bg_color
            .map(str::trim)
            .filter(|c| crate::host::is_valid_css_color(c));
        {
            let mut guard = shell_theme_lock()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            guard.is_dark = is_dark;
            guard.bg_color = safe_bg.map(str::to_string);
            guard.is_loading = false;
        }
        if let Some(shell_wv) = app.get_webview("shell") {
            let bg_json = serde_json::to_string(&safe_bg).unwrap_or_else(|_| "null".into());
            let js = format!(
                "window.__desktop_shell_set_theme && window.__desktop_shell_set_theme({}, {}, false);",
                is_dark, bg_json
            );
            let _ = shell_wv.eval(&js);
        }
    }

    fn sample_theme_image_top_color(app_id: &str, image_url: &str) -> Option<(bool, String)> {
        use std::os::windows::ffi::OsStrExt;
        use std::os::windows::process::CommandExt;

        if !crate::host::is_allowed_theme_image_url(image_url) {
            return None;
        }
        let parsed = url::Url::parse(image_url.trim()).ok()?;
        let base_dir = dirs_local_data(app_id);
        let _ = std::fs::create_dir_all(&base_dir);
        let tmp = base_dir.join("theme_bg.tmp");

        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let status = std::process::Command::new("curl.exe")
            .args([
                "-sSL",
                "--proto",
                "=https",
                "--max-redirs",
                "3",
                "--max-time",
                "8",
                "-H",
                "Referer: https://mail.google.com/",
                "-o",
                &tmp.to_string_lossy(),
                "--",
                parsed.as_str(),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .ok()?;

        if !status.success() {
            let _ = std::fs::remove_file(&tmp);
            return None;
        }

        let wide_path: Vec<u16> = tmp
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        #[repr(C)]
        struct GdiplusStartupInput {
            version: u32,
            debug_callback: usize,
            suppress_background_thread: i32,
            suppress_external_codecs: i32,
        }

        type StartupFn = unsafe extern "system" fn(
            *mut usize,
            *const GdiplusStartupInput,
            *mut std::ffi::c_void,
        ) -> i32;
        type ShutdownFn = unsafe extern "system" fn(usize);
        type CreateBitmapFromFileFn =
            unsafe extern "system" fn(*const u16, *mut *mut std::ffi::c_void) -> i32;
        type GetImageDimFn = unsafe extern "system" fn(*mut std::ffi::c_void, *mut u32) -> i32;
        type BitmapGetPixelFn =
            unsafe extern "system" fn(*mut std::ffi::c_void, u32, u32, *mut u32) -> i32;
        type DisposeImageFn = unsafe extern "system" fn(*mut std::ffi::c_void) -> i32;

        let result = unsafe {
            let hmod = windows_sys::Win32::System::LibraryLoader::LoadLibraryA(
                c"gdiplus.dll".as_ptr().cast(),
            );
            if hmod.is_null() {
                None
            } else {
                let p_startup = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdiplusStartup".as_ptr().cast(),
                );
                let p_shutdown = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdiplusShutdown".as_ptr().cast(),
                );
                let p_load = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdipCreateBitmapFromFile".as_ptr().cast(),
                );
                let p_width = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdipGetImageWidth".as_ptr().cast(),
                );
                let p_height = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdipGetImageHeight".as_ptr().cast(),
                );
                let p_pixel = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdipBitmapGetPixel".as_ptr().cast(),
                );
                let p_dispose = windows_sys::Win32::System::LibraryLoader::GetProcAddress(
                    hmod,
                    c"GdipDisposeImage".as_ptr().cast(),
                );

                let mut sampled = None;
                if let (
                    Some(startup_addr),
                    Some(shutdown_addr),
                    Some(load_addr),
                    Some(width_addr),
                    Some(height_addr),
                    Some(pixel_addr),
                    Some(dispose_addr),
                ) = (
                    p_startup, p_shutdown, p_load, p_width, p_height, p_pixel, p_dispose,
                ) {
                    let startup: StartupFn = std::mem::transmute(startup_addr);
                    let shutdown: ShutdownFn = std::mem::transmute(shutdown_addr);
                    let create_bitmap: CreateBitmapFromFileFn = std::mem::transmute(load_addr);
                    let get_width: GetImageDimFn = std::mem::transmute(width_addr);
                    let get_height: GetImageDimFn = std::mem::transmute(height_addr);
                    let get_pixel: BitmapGetPixelFn = std::mem::transmute(pixel_addr);
                    let dispose_image: DisposeImageFn = std::mem::transmute(dispose_addr);

                    let mut token: usize = 0;
                    let input = GdiplusStartupInput {
                        version: 1,
                        debug_callback: 0,
                        suppress_background_thread: 0,
                        suppress_external_codecs: 0,
                    };
                    if startup(&mut token, &input, std::ptr::null_mut()) == 0 {
                        let mut bmp: *mut std::ffi::c_void = std::ptr::null_mut();
                        if create_bitmap(wide_path.as_ptr(), &mut bmp) == 0 && !bmp.is_null() {
                            let mut w: u32 = 0;
                            let mut h: u32 = 0;
                            if get_width(bmp, &mut w) == 0
                                && get_height(bmp, &mut h) == 0
                                && w > 0
                                && h > 0
                            {
                                let top_h = (h / 12).clamp(1, 24);
                                let step_x = (w / 24).max(1);
                                let step_y = (top_h / 4).max(1);
                                let mut r_sum: u64 = 0;
                                let mut g_sum: u64 = 0;
                                let mut b_sum: u64 = 0;
                                let mut count: u64 = 0;

                                let mut y = 0;
                                while y < top_h {
                                    let mut x = 0;
                                    while x < w {
                                        let mut argb: u32 = 0;
                                        if get_pixel(bmp, x, y, &mut argb) == 0 {
                                            let a = (argb >> 24) & 0xff;
                                            if a > 16 {
                                                r_sum += ((argb >> 16) & 0xff) as u64;
                                                g_sum += ((argb >> 8) & 0xff) as u64;
                                                b_sum += (argb & 0xff) as u64;
                                                count += 1;
                                            }
                                        }
                                        x += step_x;
                                    }
                                    y += step_y;
                                }

                                if let (Some(r), Some(g), Some(b)) = (
                                    r_sum.checked_div(count),
                                    g_sum.checked_div(count),
                                    b_sum.checked_div(count),
                                ) {
                                    let r = r as u32;
                                    let g = g as u32;
                                    let b = b as u32;
                                    let lum = (r * 299 + g * 587 + b * 114) / 1000;
                                    sampled =
                                        Some((lum < 128, format!("rgb({}, {}, {})", r, g, b)));
                                }
                            }
                            let _ = dispose_image(bmp);
                        }
                        shutdown(token);
                    }
                }
                sampled
            }
        };

        let _ = std::fs::remove_file(&tmp);
        result
    }

    mod commands {
        use super::*;

        #[tauri::command]
        pub fn open_external_url<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), String> {
            let parsed = crate::validate_external_url(&url)?;
            shell_open(&app, parsed.as_str())
        }

        #[tauri::command]
        pub fn get_accounts_state<R: Runtime>(app: AppHandle<R>) -> AccountsState {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            guard.clone()
        }

        #[tauri::command]
        pub fn add_account<R: Runtime>(app: AppHandle<R>) -> Result<AccountsState, String> {
            let host = app.state::<AppHostState>();
            let app_id = host.app_id();
            let initial_url = host.config.initial_url.clone();

            let (new_acc, snapshot, to_hide, notif_enabled) = {
                let state = app.state::<AppAccounts>();
                let mut guard = lock_accounts(&state.0);
                let prev_labels: Vec<String> = guard
                    .accounts
                    .iter()
                    .map(|a| webview_label(&a.id))
                    .collect();
                let new_acc = guard.add_account();
                let _ = guard.save(app_id);
                (
                    new_acc,
                    guard.clone(),
                    prev_labels,
                    guard.notifications_enabled,
                )
            };

            for label in to_hide {
                if let Some(wv) = app.get_webview(&label) {
                    let _ = wv.hide();
                }
            }

            if let Some(window) = app.get_window("main") {
                let app_spawn = app.clone();
                let win_spawn = window.clone();
                std::thread::spawn(move || {
                    spawn_account_webview(
                        &app_spawn,
                        &win_spawn,
                        &new_acc,
                        &initial_url,
                        true,
                        notif_enabled,
                    );
                });
            }

            broadcast_accounts_state(&app);
            Ok(snapshot)
        }

        #[tauri::command]
        pub fn switch_account<R: Runtime>(
            app: AppHandle<R>,
            account_id: String,
        ) -> Result<AccountsState, String> {
            Ok(switch_to_account(&app, &account_id))
        }

        #[tauri::command]
        pub fn remove_account<R: Runtime>(
            app: AppHandle<R>,
            account_id: String,
        ) -> Result<AccountsState, String> {
            let host = app.state::<AppHostState>();
            let kind = host.config.kind;
            let app_id = host.app_id();
            let icon_bytes = host.assets.icon_512_png;

            let removal = {
                let state = app.state::<AppAccounts>();
                let mut guard = lock_accounts(&state.0);
                let res = guard.remove_account(&account_id);
                if res.is_some() {
                    let _ = guard.save(app_id);
                }
                (res, guard.total_unread(), guard.clone())
            };

            let (Some((removed, next_active)), total_unread, _snapshot) = removal else {
                return Ok(removal.2);
            };

            let removed_label = webview_label(&removed.id);
            if let Some(wv) = app.get_webview(&removed_label) {
                let _ = wv.close();
            }

            if kind == AppKind::Mail {
                if let Some(window) = app.get_window("main") {
                    let show_badge = {
                        let state = app.state::<AppAccounts>();
                        let guard = lock_accounts(&state.0);
                        guard.show_unread_badge
                    };
                    apply_unread_count(
                        &window,
                        if show_badge { total_unread } else { 0 },
                        icon_bytes,
                    );
                }
            }

            std::thread::spawn(move || {
                if let Some(dir) = profile_dir(app_id, &removed) {
                    remove_dir_all_with_retry(&dir, 8, std::time::Duration::from_millis(125));
                }
                let avatar_path = avatar_cache_path(app_id, &removed.id);
                let _ = std::fs::remove_file(avatar_path);
            });

            Ok(switch_to_account(&app, &next_active))
        }

        #[tauri::command]
        pub fn set_notifications_enabled<R: Runtime>(
            app: AppHandle<R>,
            enabled: bool,
        ) -> Result<(), String> {
            let app_id = app.state::<AppHostState>().app_id();
            {
                let state = app.state::<AppAccounts>();
                let mut guard = lock_accounts(&state.0);
                guard.notifications_enabled = enabled;
                let _ = guard.save(app_id);
            }
            broadcast_notifications_enabled(&app, enabled);
            Ok(())
        }

        #[tauri::command]
        pub fn set_unread_badge_enabled<R: Runtime>(
            app: AppHandle<R>,
            enabled: bool,
        ) -> Result<(), String> {
            let host = app.state::<AppHostState>();
            let app_id = host.app_id();
            let icon_bytes = host.assets.icon_512_png;

            let total = {
                let state = app.state::<AppAccounts>();
                let mut guard = lock_accounts(&state.0);
                guard.show_unread_badge = enabled;
                let _ = guard.save(app_id);
                guard.total_unread()
            };
            broadcast_accounts_state(&app);
            if let Some(window) = app.get_window("main") {
                apply_unread_count(&window, if enabled { total } else { 0 }, icon_bytes);
            }
            Ok(())
        }

        #[tauri::command]
        pub fn update_unread_badge<R: Runtime>(
            app: AppHandle<R>,
            webview: tauri::Webview<R>,
            count: u32,
        ) -> Result<(), String> {
            let acc_id = account_id_from_webview_label(webview.label())
                .unwrap_or("default")
                .to_string();
            let icon_bytes = app.state::<AppHostState>().assets.icon_512_png;

            let (changed, total, show_badge) = {
                let state = app.state::<AppAccounts>();
                let mut guard = lock_accounts(&state.0);
                let (changed, total) = guard.set_unread_count(&acc_id, count);
                (changed, total, guard.show_unread_badge)
            };
            if changed {
                broadcast_accounts_state(&app);
            }

            if let Some(window) = app.get_window("main") {
                apply_unread_count(&window, if show_badge { total } else { 0 }, icon_bytes);
            }
            Ok(())
        }

        #[tauri::command]
        pub fn handle_mailto<R: Runtime>(app: AppHandle<R>, mailto: String) -> Result<(), String> {
            if let Some(target_url) = crate::resolve_mail_target_url(&mailto) {
                navigate_active_target(&app, &target_url);
            }
            Ok(())
        }

        #[tauri::command]
        pub fn handle_mail_url<R: Runtime>(
            app: AppHandle<R>,
            url_or_path: String,
        ) -> Result<(), String> {
            if let Some(target_url) = crate::resolve_mail_target_url(&url_or_path) {
                navigate_active_target(&app, &target_url);
            }
            Ok(())
        }

        #[tauri::command]
        pub fn register_mail_jumplist<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
            let app_id = app.state::<AppHostState>().app_id();
            crate::register_jump_list(app_id, &crate::get_mail_jumplist_tasks())
        }

        #[tauri::command]
        pub fn register_mail_protocols() -> Result<(), String> {
            crate::register_mail_protocol_handlers(None)
        }

        #[tauri::command]
        pub fn handle_calendar_url<R: Runtime>(
            app: AppHandle<R>,
            url_or_path: String,
        ) -> Result<(), String> {
            if let Some(target_url) = crate::resolve_calendar_target_url(&url_or_path) {
                navigate_active_target(&app, &target_url);
            }
            Ok(())
        }

        #[tauri::command]
        pub fn register_calendar_protocols() -> Result<(), String> {
            crate::register_calendar_protocol_handlers(None)
        }

        #[tauri::command]
        pub fn register_calendar_jumplist<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
            let app_id = app.state::<AppHostState>().app_id();
            crate::register_jump_list(app_id, &crate::get_calendar_jumplist_tasks())
        }

        #[tauri::command]
        pub fn update_calendar_date_icon<R: Runtime>(
            app: AppHandle<R>,
            day: u32,
        ) -> Result<(), String> {
            if let Some(window) = app.get_window("main") {
                if let Ok(hwnd_obj) = window.hwnd() {
                    let hwnd = hwnd_obj.0 as isize;
                    if (1..=31).contains(&day) {
                        if let Some(blank_bytes) =
                            app.state::<AppHostState>().assets.calendar_blank_512_png
                        {
                            if let Ok(img) = tauri::image::Image::from_bytes(blank_bytes) {
                                unsafe {
                                    let hicon = crate::icon::windows::render_calendar_date_hicon(
                                        img.rgba(),
                                        day,
                                    );
                                    if hicon != 0 {
                                        crate::icon::windows::set_window_hicon(hwnd, hicon);
                                    }
                                }
                            }
                        }
                    }
                }
            }
            Ok(())
        }

        #[tauri::command]
        pub fn navigate_back<R: Runtime>(app: AppHandle<R>) {
            if app.get_webview("subview").is_some() {
                close_subview(&app);
                return;
            }
            let label = active_webview_label(&app);
            let fallback = app.state::<AppHostState>().config.initial_url.clone();
            if let Some(wv) = app.get_webview(&label) {
                let js = format!(
                    "if (window.history.length > 1) {{ window.history.back(); }} else {{ window.location.replace('{}'); }}",
                    fallback
                );
                let _ = wv.eval(&js);
            }
        }

        #[tauri::command]
        pub fn drag_window<R: Runtime>(app: AppHandle<R>) {
            if let Some(w) = app.get_window("main") {
                let _ = w.start_dragging();
            }
        }

        #[tauri::command]
        pub fn minimize_window<R: Runtime>(app: AppHandle<R>) {
            if let Some(w) = app.get_window("main") {
                let _ = w.minimize();
            }
        }

        #[tauri::command]
        pub fn maximize_window<R: Runtime>(app: AppHandle<R>) {
            if let Some(w) = app.get_window("main") {
                if let Ok(is_max) = w.is_maximized() {
                    if is_max {
                        let _ = w.unmaximize();
                    } else {
                        let _ = w.maximize();
                    }
                }
            }
        }

        #[tauri::command]
        pub fn get_windows_accent_color() -> crate::AccentColor {
            crate::get_windows_accent_color()
        }

        fn hotkey_status_from_slot(
            mutex: &Mutex<Option<crate::hotkey::GlobalHotkeyManager>>,
            fallback_cfg: crate::hotkey::HotkeyConfig,
        ) -> crate::hotkey::HotkeyStatus {
            let guard = lock_hotkey(mutex);
            if let Some(ref mgr) = *guard {
                return mgr.status();
            }
            crate::hotkey::HotkeyStatus {
                enabled: fallback_cfg.enabled,
                shortcut: fallback_cfg.shortcut,
                registered: false,
                error: None,
            }
        }

        fn update_hotkey_slot<R: Runtime>(
            app: &AppHandle<R>,
            mutex: &Mutex<Option<crate::hotkey::GlobalHotkeyManager>>,
            default_shortcut: &str,
            enabled: bool,
            shortcut: String,
            save_to_accounts: impl FnOnce(&mut crate::accounts::AccountsState, &str),
        ) -> Result<crate::hotkey::HotkeyStatus, String> {
            let app_id = app.state::<AppHostState>().app_id();
            let canonical_shortcut = if shortcut.trim().is_empty() {
                default_shortcut.to_string()
            } else if enabled {
                crate::hotkey::parse_hotkey(&shortcut)?.canonical
            } else {
                crate::hotkey::normalize_hotkey(&shortcut)
                    .unwrap_or_else(|_| shortcut.trim().to_string())
            };

            {
                let acc_state = app.state::<AppAccounts>();
                let mut acc_guard = lock_accounts(&acc_state.0);
                save_to_accounts(&mut acc_guard, &canonical_shortcut);
                let _ = acc_guard.save(app_id);
            }

            let cfg = crate::hotkey::HotkeyConfig {
                enabled,
                shortcut: canonical_shortcut.clone(),
            };
            let status = {
                let guard = lock_hotkey(mutex);
                if let Some(ref mgr) = *guard {
                    mgr.update_config(cfg)
                } else {
                    crate::hotkey::HotkeyStatus {
                        enabled,
                        shortcut: canonical_shortcut,
                        registered: false,
                        error: None,
                    }
                }
            };

            broadcast_accounts_state(app);
            Ok(status)
        }

        #[tauri::command]
        pub fn get_global_hotkey_status<R: Runtime>(
            app: AppHandle<R>,
        ) -> crate::hotkey::HotkeyStatus {
            let kind = app.state::<AppHostState>().config.kind;
            let cfg = {
                let acc_state = app.state::<AppAccounts>();
                let acc_guard = lock_accounts(&acc_state.0);
                acc_guard.effective_global_hotkey(kind)
            };
            hotkey_status_from_slot(&app.state::<AppHotkey>().0, cfg)
        }

        #[tauri::command]
        pub fn set_global_hotkey<R: Runtime>(
            app: AppHandle<R>,
            enabled: bool,
            shortcut: String,
        ) -> Result<crate::hotkey::HotkeyStatus, String> {
            let kind = app.state::<AppHostState>().config.kind;
            let default_shortcut = crate::hotkey::default_shortcut_for_app(kind);
            update_hotkey_slot(
                &app,
                &app.state::<AppHotkey>().0,
                default_shortcut,
                enabled,
                shortcut,
                |acc, canonical| {
                    acc.global_hotkey_enabled = enabled;
                    acc.global_hotkey_shortcut = Some(canonical.to_string());
                },
            )
        }

        #[tauri::command]
        pub fn get_tasks_hotkey_status<R: Runtime>(
            app: AppHandle<R>,
        ) -> crate::hotkey::HotkeyStatus {
            let cfg = {
                let acc_state = app.state::<AppAccounts>();
                let acc_guard = lock_accounts(&acc_state.0);
                acc_guard.effective_tasks_hotkey()
            };
            hotkey_status_from_slot(&app.state::<AppTasksHotkey>().0, cfg)
        }

        #[tauri::command]
        pub fn set_tasks_hotkey<R: Runtime>(
            app: AppHandle<R>,
            enabled: bool,
            shortcut: String,
        ) -> Result<crate::hotkey::HotkeyStatus, String> {
            update_hotkey_slot(
                &app,
                &app.state::<AppTasksHotkey>().0,
                crate::hotkey::DEFAULT_CALENDAR_TASKS_HOTKEY,
                enabled,
                shortcut,
                |acc, canonical| {
                    acc.tasks_hotkey_enabled = enabled;
                    acc.tasks_hotkey_shortcut = Some(canonical.to_string());
                },
            )
        }

        #[tauri::command]
        pub fn close_window<R: Runtime>(app: AppHandle<R>) {
            app.exit(0);
        }

        #[tauri::command]
        pub fn close_dialog<R: Runtime>(app: AppHandle<R>) {
            set_main_modal_locked(&app, false);
            if let Some(d) = app.get_webview_window("dialog") {
                let _ = d.hide();
            }
        }

        #[tauri::command]
        pub fn resize_dialog<R: Runtime>(app: AppHandle<R>, mode: String) {
            let kind = app.state::<AppHostState>().config.kind;
            if let Some(d) = app.get_webview_window("dialog") {
                let (w, h, title) = dialog_window_spec(kind, &mode);
                let _ = d.set_title(title);
                let _ = d.set_size(tauri::LogicalSize::new(w, h));
                position_dialog_over_main(&app, &d, w, h);
            }
        }

        #[tauri::command]
        pub fn mark_first_run_completed<R: Runtime>(app: AppHandle<R>) {
            let app_id = app.state::<AppHostState>().app_id();
            crate::config::mark_first_run_completed(app_id);
        }

        #[tauri::command]
        pub fn open_default_apps<R: Runtime>(app: AppHandle<R>) {
            let _ = shell_open(&app, "ms-settings:defaultapps");
        }

        #[tauri::command]
        pub fn register_app_protocols<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
            match app.state::<AppHostState>().config.kind {
                AppKind::Mail => crate::register_mail_protocol_handlers(None),
                AppKind::Calendar => crate::register_calendar_protocol_handlers(None),
            }
        }

        #[tauri::command]
        pub fn set_autostart_on<R: Runtime>(app: AppHandle<R>) {
            let reg_name = app.state::<AppHostState>().config.autostart_reg_value();
            let _ = crate::protocol::set_windows_autostart(reg_name, true);
        }

        #[tauri::command]
        pub fn set_autostart_off<R: Runtime>(app: AppHandle<R>) {
            let reg_name = app.state::<AppHostState>().config.autostart_reg_value();
            let _ = crate::protocol::set_windows_autostart(reg_name, false);
        }

        #[tauri::command]
        pub fn sync_shell_theme<R: Runtime>(
            app: AppHandle<R>,
            webview: tauri::Webview<R>,
            is_dark: bool,
            bg_color: Option<String>,
        ) {
            if webview.label() != active_webview_label(&app) {
                return;
            }
            apply_shell_theme(&app, is_dark, bg_color.as_deref());
        }

        #[tauri::command]
        pub fn get_shell_theme_state() -> ShellThemeState {
            shell_theme_lock()
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner())
                .clone()
        }

        #[tauri::command]
        pub fn get_update_state<R: Runtime>(app: AppHandle<R>) -> crate::updater::UpdateState {
            let state = app.state::<AppUpdater>();
            let guard = state
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            guard.clone()
        }

        #[tauri::command]
        pub async fn check_for_updates<R: Runtime>(
            app: AppHandle<R>,
        ) -> Result<crate::updater::UpdateState, String> {
            let app_clone = app.clone();
            tauri::async_runtime::spawn_blocking(move || run_background_update_check(app_clone))
                .await
                .map_err(|e| format!("Update check task failed: {}", e))
        }

        #[tauri::command]
        pub fn restart_to_update<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
            let installer_path = {
                let state = app.state::<AppUpdater>();
                let guard = state
                    .0
                    .lock()
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                if guard.status != crate::updater::UpdateStatus::Ready {
                    return Err("No update is staged and ready to install".to_string());
                }
                guard
                    .installer_path
                    .clone()
                    .ok_or_else(|| "Staged installer path is missing".to_string())?
            };
            let app_id = app.state::<AppHostState>().app_id();
            crate::updater::launch_staged_installer(app_id, std::path::Path::new(&installer_path))?;
            app.exit(0);
            Ok(())
        }

        #[tauri::command]
        pub fn show_app_menu<R: Runtime>(app: AppHandle<R>, x: f64, y: f64) -> Result<(), String> {
            let Some(main_win) = app.get_window("main") else {
                return Ok(());
            };
            let Some(menu_win) = ensure_menu_window_impl(&app) else {
                return Ok(());
            };

            if menu_win.is_visible().unwrap_or(false) {
                let _ = menu_win.hide();
                return Ok(());
            }

            let scale = main_win.scale_factor().unwrap_or(1.0);
            let main_pos = main_win
                .inner_position()
                .unwrap_or(PhysicalPosition::new(0, 0));
            let menu_w = 268.0_f64;
            let offset_x = (x + 46.0 - menu_w).max(8.0);
            let target_x = main_pos.x + (offset_x * scale).round() as i32;
            let target_y = main_pos.y + ((y + 4.0) * scale).round() as i32;

            let zoom_pct = (get_zoom(&app) * 100.0).round() as u32;
            let _ = menu_win.eval(format!(
                "window.__desktop_set_menu_zoom && window.__desktop_set_menu_zoom({});",
                zoom_pct
            ));
            let _ = menu_win.set_position(PhysicalPosition::new(target_x, target_y));
            let _ = menu_win.show();
            let _ = menu_win.set_focus();
            Ok(())
        }

        #[tauri::command]
        pub fn close_menu<R: Runtime>(app: AppHandle<R>) {
            if let Some(m) = app.get_webview_window("menu") {
                let _ = m.hide();
            }
        }

        #[tauri::command]
        pub fn menu_zoom<R: Runtime>(app: AppHandle<R>, delta: f64) -> u32 {
            set_zoom_level(&app, get_zoom(&app) + delta);
            (get_zoom(&app) * 100.0).round() as u32
        }

        #[tauri::command]
        pub fn menu_zoom_reset<R: Runtime>(app: AppHandle<R>) -> u32 {
            set_zoom_level(&app, 1.0);
            100
        }

        #[tauri::command]
        pub fn menu_action<R: Runtime>(app: AppHandle<R>, action: String) {
            if let Some(m) = app.get_webview_window("menu") {
                let _ = m.hide();
            }
            let active_label = active_webview_label(&app);
            match action.as_str() {
                "reload" => {
                    if let Some(wv) = app.get_webview(&active_label) {
                        let _ = wv.reload();
                    }
                }
                "fullscreen" => {
                    if let Some(w) = app.get_window("main") {
                        if let Ok(is_full) = w.is_fullscreen() {
                            let _ = w.set_fullscreen(!is_full);
                        }
                    }
                }
                "settings" => {
                    let app_dlg = app.clone();
                    std::thread::spawn(move || {
                        open_dialog_window_impl(&app_dlg, "settings", false, true);
                    });
                }
                "about" => {
                    let app_dlg = app.clone();
                    std::thread::spawn(move || {
                        open_dialog_window_impl(&app_dlg, "about", false, true);
                    });
                }
                "exit" => app.exit(0),
                _ => {}
            }
        }
    }

    fn show_native_toast<R: Runtime>(
        app: &AppHandle<R>,
        title: &str,
        body: &str,
        tag: Option<&str>,
        silent: bool,
        meeting_url: Option<&str>,
        account_id: Option<&str>,
    ) {
        let host = app.state::<AppHostState>();
        let app_id = host.app_id();
        let app_name = host.config.title.as_str();
        let fallback_channel = host.config.toast_fallback_channel();
        let open_label = host.config.open_label();

        let (attribution_str, avatar_path_opt, multi_account) = {
            let state = app.state::<AppAccounts>();
            let guard = lock_accounts(&state.0);
            let total = guard.accounts.len();
            let acc = account_id.and_then(|id| guard.get_account(id));
            let attr = format_toast_attribution(fallback_channel, acc, total);
            let avatar = if total > 1 {
                acc.and_then(|a| a.avatar_local_path.as_deref())
                    .map(std::path::PathBuf::from)
                    .filter(|p| p.exists())
            } else {
                None
            };
            (attr, avatar, total > 1)
        };

        let icon_crop_circle = avatar_path_opt.is_some();
        let effective_icon: Option<&Path> = avatar_path_opt
            .as_deref()
            .or_else(|| host.icon_path.get().map(|p| p.as_path()));

        let app_click = app.clone();
        let opts = crate::toast::ToastOptions {
            aumid: app_id,
            app_name,
            title,
            body,
            icon_path: effective_icon,
            icon_crop_circle,
            attribution: if multi_account {
                Some(attribution_str.as_str())
            } else {
                None
            },
            open_label,
            tag,
            silent,
            meeting_url,
            account_id,
        };
        let action_app = app_click.clone();
        if let Err(e) = crate::toast::show_windows_toast(&opts, move |action| match action {
            crate::toast::ToastAction::JoinMeeting(url) => {
                if let Ok(parsed) = crate::validate_external_url(&url) {
                    let _ = shell_open(&action_app, parsed.as_str());
                }
            }
            crate::toast::ToastAction::OpenApp(target_acc) => {
                if let Some(w) = action_app.get_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
                if let Some(acc_id) = target_acc {
                    switch_to_account(&action_app, &acc_id);
                }
            }
        }) {
            eprintln!(
                "[Notification] WinRT ToastGeneric failed: {}, falling back",
                e
            );
            use tauri_plugin_notification::NotificationExt;
            let _ = app.notification().builder().title(title).body(body).show();
        }
    }

    fn apply_unread_count<R: Runtime>(
        window: &tauri::Window<R>,
        count: u32,
        base_icon_png: &'static [u8],
    ) {
        let title = if count > 0 {
            format!("Desktop Mail ({})", count)
        } else {
            "Desktop Mail".to_string()
        };
        let _ = window.set_title(&title);

        if let Ok(hwnd_obj) = window.hwnd() {
            let hwnd = hwnd_obj.0 as isize;
            unsafe {
                if count > 0 {
                    if let Ok(img) = tauri::image::Image::from_bytes(base_icon_png) {
                        let hicon =
                            crate::icon::windows::render_mail_badged_hicon(img.rgba(), count);
                        if hicon != 0 {
                            crate::icon::windows::set_window_hicon(hwnd, hicon);
                        }
                    }

                    let ol_hicon = crate::icon::windows::render_overlay_hicon(count);
                    if ol_hicon != 0 {
                        let desc = format!("{} unread", count);
                        crate::icon::windows::set_taskbar_overlay_icon(hwnd, ol_hicon, &desc);
                    }
                } else {
                    crate::icon::windows::set_taskbar_overlay_icon(hwnd, 0, "");
                    if let Ok(img) = tauri::image::Image::from_bytes(base_icon_png) {
                        let hicon = crate::icon::windows::create_hicon_from_rgba(
                            img.rgba(),
                            img.width(),
                            img.height(),
                        );
                        if hicon != 0 {
                            crate::icon::windows::set_window_hicon(hwnd, hicon);
                        }
                    }
                }
            }
        }
    }

    fn start_calendar_date_icon_loop(window: tauri::Window, base_bytes: &'static [u8]) {
        std::thread::spawn(move || {
            let mut last_day = 0u32;
            let base_img = tauri::image::Image::from_bytes(base_bytes).ok();

            let update_icon = |win: &tauri::Window, current_day: u32| {
                if let Some(ref img) = base_img {
                    unsafe {
                        if let Some(rgba) =
                            crate::icon::windows::render_calendar_date_rgba(img.rgba(), current_day)
                        {
                            let _ = win.set_icon(tauri::image::Image::new_owned(
                                rgba.clone(),
                                256,
                                256,
                            ));
                            if let Ok(hwnd_obj) = win.hwnd() {
                                let hwnd = hwnd_obj.0 as isize;
                                if hwnd != 0 {
                                    let hicon = crate::icon::windows::create_hicon_from_rgba(
                                        &rgba, 256, 256,
                                    );
                                    if hicon != 0 {
                                        crate::icon::windows::set_window_hicon(hwnd, hicon);
                                    }

                                    // Ensure taskbar has no overlay badge/dot for calendar day
                                    crate::icon::windows::set_taskbar_overlay_icon(hwnd, 0, "");

                                    crate::icon::windows::notify_shell_icon_cache_change();
                                }
                            }
                        }
                    }
                }
            };

            let startup_delays_ms = [50, 100, 200, 400, 800, 1500, 3000];
            for &delay in &startup_delays_ms {
                std::thread::sleep(std::time::Duration::from_millis(delay));
                let day = unsafe { crate::icon::windows::get_local_day() };
                last_day = day;
                update_icon(&window, day);
            }

            loop {
                std::thread::sleep(std::time::Duration::from_secs(10));
                let day = unsafe { crate::icon::windows::get_local_day() };
                if day != last_day {
                    last_day = day;
                    update_icon(&window, day);
                }
            }
        });
    }

    pub fn run_desktop_app(
        config: DesktopAppConfig,
        assets: AppAssets,
        context: tauri::Context<tauri::Wry>,
    ) {
        let kind = config.kind;
        let app_id = config.app_id();

        let mut initial_accounts = AccountsState::load(app_id);
        if kind == AppKind::Mail {
            for acc in &mut initial_accounts.accounts {
                acc.unread_count = 0;
            }
        }

        let start_url = crate::resolve_launch_target_from_args(std::env::args(), kind)
            .unwrap_or_else(|| config.initial_url.clone());

        let mut builder = tauri::Builder::<tauri::Wry>::default()
            .plugin(tauri_plugin_single_instance::init(move |app, args, _cwd| {
                if let Some(w) = app.get_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
                if let Some(target_url) = crate::resolve_launch_target_from_args(&args, kind) {
                    if let Ok(parsed) = target_url.parse::<tauri::Url>() {
                        match kind {
                            AppKind::Mail => {
                                let label = active_webview_label(app);
                                if let Some(wv) = app.get_webview(&label) {
                                    let on_main_mail_spa = wv
                                        .url()
                                        .ok()
                                        .map(|cur| {
                                            cur.host_str()
                                                .map(|h| {
                                                    h == "mail.google.com"
                                                        || h.starts_with("mail.google.")
                                                })
                                                .unwrap_or(false)
                                                && crate::is_standalone_subview_url(
                                                    cur.as_str(),
                                                    AppKind::Mail,
                                                ) == Some(false)
                                        })
                                        .unwrap_or(false);

                                    if on_main_mail_spa {
                                        if let Some(fragment) = parsed.fragment() {
                                            if fragment == "inbox?compose=new" {
                                                let _ = wv.eval(
                                                    "var base = (window.location.hash || '#inbox').split('?')[0] || '#inbox'; window.location.hash = base + '?compose=new';",
                                                );
                                                return;
                                            } else if !fragment.is_empty() {
                                                if let Ok(hash_json) =
                                                    serde_json::to_string(&format!("#{}", fragment))
                                                {
                                                    let _ = wv.eval(format!(
                                                        "window.location.hash = {};",
                                                        hash_json
                                                    ));
                                                    return;
                                                }
                                            }
                                        }
                                    }

                                    update_shell_back_state(app, &target_url);
                                    let _ = wv.navigate(parsed);
                                }
                            }
                            AppKind::Calendar => {
                                if crate::is_overlay_subview_url(&target_url, AppKind::Calendar) {
                                    let active_acc = {
                                        let state = app.state::<AppAccounts>();
                                        let guard = lock_accounts(&state.0);
                                        guard.active_account_id.clone()
                                    };
                                    open_subview(app, &active_acc, parsed);
                                } else {
                                    update_shell_back_state(app, &target_url);
                                    let label = active_webview_label(app);
                                    if let Some(wv) = app.get_webview(&label) {
                                        let _ = wv.navigate(parsed);
                                    }
                                }
                            }
                        }
                    }
                }
            }))
            .manage(AppAccounts(Mutex::new(initial_accounts)))
            .manage(AppHotkey(Mutex::new(None)))
            .manage(AppTasksHotkey(Mutex::new(None)))
            .manage(AppUpdater(Mutex::new(crate::updater::UpdateState::idle(
                env!("CARGO_PKG_VERSION"),
            ))))
            .manage(AppHostState::new(config.clone(), assets))
            .plugin(tauri_plugin_shell::init())
            .plugin(tauri_plugin_notification::init());

        builder = match kind {
            AppKind::Mail => builder.invoke_handler(tauri::generate_handler![
                commands::open_external_url,
                commands::get_accounts_state,
                commands::add_account,
                commands::switch_account,
                commands::remove_account,
                commands::set_notifications_enabled,
                commands::set_unread_badge_enabled,
                commands::update_unread_badge,
                commands::handle_mailto,
                commands::handle_mail_url,
                commands::register_mail_protocols,
                commands::register_mail_jumplist,
                commands::get_windows_accent_color,
                commands::navigate_back,
                commands::drag_window,
                commands::minimize_window,
                commands::maximize_window,
                commands::close_window,
                commands::close_dialog,
                commands::resize_dialog,
                commands::show_app_menu,
                commands::close_menu,
                commands::menu_action,
                commands::menu_zoom,
                commands::menu_zoom_reset,
                commands::mark_first_run_completed,
                commands::open_default_apps,
                commands::register_app_protocols,
                commands::set_autostart_on,
                commands::set_autostart_off,
                commands::sync_shell_theme,
                commands::get_shell_theme_state,
                commands::get_global_hotkey_status,
                commands::set_global_hotkey,
                commands::get_tasks_hotkey_status,
                commands::set_tasks_hotkey,
                commands::get_update_state,
                commands::check_for_updates,
                commands::restart_to_update
            ]),
            AppKind::Calendar => builder.invoke_handler(tauri::generate_handler![
                commands::open_external_url,
                commands::get_accounts_state,
                commands::add_account,
                commands::switch_account,
                commands::remove_account,
                commands::set_notifications_enabled,
                commands::handle_calendar_url,
                commands::register_calendar_protocols,
                commands::register_calendar_jumplist,
                commands::get_windows_accent_color,
                commands::update_calendar_date_icon,
                commands::navigate_back,
                commands::drag_window,
                commands::minimize_window,
                commands::maximize_window,
                commands::close_window,
                commands::close_dialog,
                commands::resize_dialog,
                commands::show_app_menu,
                commands::close_menu,
                commands::menu_action,
                commands::menu_zoom,
                commands::menu_zoom_reset,
                commands::mark_first_run_completed,
                commands::open_default_apps,
                commands::register_app_protocols,
                commands::set_autostart_on,
                commands::set_autostart_off,
                commands::sync_shell_theme,
                commands::get_shell_theme_state,
                commands::get_global_hotkey_status,
                commands::set_global_hotkey,
                commands::get_tasks_hotkey_status,
                commands::set_tasks_hotkey,
                commands::get_update_state,
                commands::check_for_updates,
                commands::restart_to_update
            ]),
        };

        let app_title = config.title.clone();
        builder
            .on_menu_event(|app, event| {
                let active_label = active_webview_label(app);
                match event.id().as_ref() {
                    "view_reload" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.reload();
                        }
                    }
                    "edit_undo" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('undo');");
                        }
                    }
                    "edit_redo" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('redo');");
                        }
                    }
                    "edit_cut" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('cut');");
                        }
                    }
                    "edit_copy" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('copy');");
                        }
                    }
                    "edit_paste" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('paste');");
                        }
                    }
                    "edit_select_all" => {
                        if let Some(wv) = app.get_webview(&active_label) {
                            let _ = wv.eval("document.execCommand('selectAll');");
                        }
                    }
                    "view_zoom_reset" => set_zoom_level(app, 1.0),
                    "view_zoom_in" => set_zoom_level(app, get_zoom(app) + 0.1),
                    "view_zoom_out" => set_zoom_level(app, get_zoom(app) - 0.1),
                    "view_fullscreen" => {
                        if let Some(w) = app.get_window("main") {
                            if let Ok(is_full) = w.is_fullscreen() {
                                let _ = w.set_fullscreen(!is_full);
                            }
                        }
                    }
                    "win_minimize" => {
                        if let Some(w) = app.get_window("main") {
                            let _ = w.minimize();
                        }
                    }
                    "win_maximize" => {
                        if let Some(w) = app.get_window("main") {
                            if let Ok(is_max) = w.is_maximized() {
                                if is_max {
                                    let _ = w.unmaximize();
                                } else {
                                    let _ = w.maximize();
                                }
                            }
                        }
                    }
                    "win_close" | "file_exit" => app.exit(0),
                    "app_settings" => {
                        let app_dlg = app.clone();
                        std::thread::spawn(move || {
                            open_dialog_window_impl(&app_dlg, "settings", false, true);
                        });
                    }
                    "app_about" => {
                        let app_dlg = app.clone();
                        std::thread::spawn(move || {
                            open_dialog_window_impl(&app_dlg, "about", false, true);
                        });
                    }
                    _ => {}
                }
            })
            .setup(move |app| {
                match kind {
                    AppKind::Mail => {
                        let _ = crate::register_mail_protocol_handlers(None);
                    }
                    AppKind::Calendar => {
                        let _ = crate::register_calendar_protocol_handlers(None);
                    }
                }

                let icon_path = crate::register_aumid_with_icons(
                    app_id,
                    &config.title,
                    Some(assets.icon_512_png),
                    Some(assets.icon_ico),
                );
                if let Some(p) = icon_path {
                    let _ = app.state::<AppHostState>().icon_path.set(p);
                }

                let tasks = match kind {
                    AppKind::Mail => crate::get_mail_jumplist_tasks(),
                    AppKind::Calendar => crate::get_calendar_jumplist_tasks(),
                };
                let _ = crate::register_jump_list(app_id, &tasks);

                use tauri_plugin_notification::NotificationExt;
                let app_click = app.handle().clone();
                let _ = app.notification().on_action(move |_action| {
                    if let Some(w) = app_click.get_window("main") {
                        let _ = w.show();
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                });

                let is_first_run = crate::config::is_first_run(app_id);
                let shell_script = get_shell_bundle(kind);

                let mut builder = WindowBuilder::new(app, "main")
                    .title(&config.title)
                    .inner_size(config.width, config.height)
                    .min_inner_size(config.min_width, config.min_height)
                    .center()
                    .resizable(true)
                    .decorations(false)
                    .transparent(true)
                    .shadow(true);

                if kind == AppKind::Calendar {
                    if let Some(blank_bytes) = assets.calendar_blank_256_png {
                        let day = unsafe { crate::icon::windows::get_local_day() };
                        if let Ok(base_img) = tauri::image::Image::from_bytes(blank_bytes) {
                            if let Some(rgba) = unsafe {
                                crate::icon::windows::render_calendar_date_rgba(
                                    base_img.rgba(),
                                    day,
                                )
                            } {
                                let icon_img = tauri::image::Image::new_owned(rgba, 256, 256);
                                builder = builder.icon(icon_img)?;
                            }
                        }
                    }
                }

                let window = builder.build()?;

                if let Ok(hwnd_obj) = window.hwnd() {
                    let hwnd = hwnd_obj.0 as isize;
                    unsafe {
                        crate::apply_window_backdrop_win32(hwnd, crate::WindowBackdrop::Mica);
                        crate::icon::windows::set_window_relaunch_properties(
                            hwnd,
                            app_id,
                            &config.title,
                        );
                    }
                }

                // Register global hotkey (Win+Alt+M for Mail, Win+Alt+C for Calendar by default)
                let initial_hotkey = {
                    let state = app.state::<AppAccounts>();
                    let guard = lock_accounts(&state.0);
                    guard.effective_global_hotkey(kind)
                };
                let app_for_hotkey = app.handle().clone();
                let hotkey_mgr = crate::hotkey::GlobalHotkeyManager::start(
                    initial_hotkey,
                    std::sync::Arc::new(move || {
                        let app_inner = app_for_hotkey.clone();
                        let _ = app_for_hotkey.run_on_main_thread(move || match kind {
                            AppKind::Mail => bring_mail_to_foreground_and_compose(&app_inner),
                            AppKind::Calendar => bring_calendar_to_foreground(&app_inner),
                        });
                    }),
                );
                *lock_hotkey(&app.state::<AppHotkey>().0) = Some(hotkey_mgr);

                if kind == AppKind::Calendar {
                    let initial_tasks_hotkey = {
                        let state = app.state::<AppAccounts>();
                        let guard = lock_accounts(&state.0);
                        guard.effective_tasks_hotkey()
                    };
                    let app_for_tasks_hotkey = app.handle().clone();
                    let tasks_hotkey_mgr = crate::hotkey::GlobalHotkeyManager::start(
                        initial_tasks_hotkey,
                        std::sync::Arc::new(move || {
                            let app_inner = app_for_tasks_hotkey.clone();
                            let _ = app_for_tasks_hotkey.run_on_main_thread(move || {
                                bring_calendar_tasks_to_foreground(&app_inner);
                            });
                        }),
                    );
                    *lock_hotkey(&app.state::<AppTasksHotkey>().0) = Some(tasks_hotkey_mgr);
                }

                // Spawn child webviews on a worker thread to avoid WebView2 synchronous deadlock on Windows
                let app_setup = app.handle().clone();
                let win_setup = window.clone();
                let default_url = config.initial_url.clone();
                let cfg_w = config.width as u32;
                let cfg_h = config.height as u32;
                std::thread::spawn(move || {
                    let scale = win_setup.scale_factor().unwrap_or(1.0);
                    let size = win_setup
                        .inner_size()
                        .unwrap_or(PhysicalSize::new(cfg_w, cfg_h));
                    let bar_h = titlebar_physical_height(scale).min(size.height);

                    let shell_builder =
                        WebviewBuilder::new("shell", WebviewUrl::App("shell.html".into()))
                            .transparent(true)
                            .initialization_script(&shell_script);
                    let _ = win_setup.add_child(
                        shell_builder,
                        PhysicalPosition::new(0, 0),
                        PhysicalSize::new(size.width, bar_h),
                    );

                    let snapshot = {
                        let state = app_setup.state::<AppAccounts>();
                        let guard = lock_accounts(&state.0);
                        guard.clone()
                    };

                    // 1. Spawn the active account first so startup is immediate
                    if let Some(active_acc) = snapshot
                        .accounts
                        .iter()
                        .find(|a| a.id == snapshot.active_account_id)
                    {
                        spawn_account_webview(
                            &app_setup,
                            &win_setup,
                            active_acc,
                            &start_url,
                            true,
                            snapshot.notifications_enabled,
                        );
                    }

                    // 2. Spawn all other accounts in the background for unread counts & notifications
                    let bg_accounts: Vec<AccountInfo> = snapshot
                        .accounts
                        .into_iter()
                        .filter(|a| a.id != snapshot.active_account_id)
                        .collect();

                    if !bg_accounts.is_empty() {
                        let app_bg = app_setup.clone();
                        let win_bg = win_setup.clone();
                        let notif_enabled = snapshot.notifications_enabled;
                        std::thread::spawn(move || {
                            for acc in bg_accounts {
                                std::thread::sleep(std::time::Duration::from_millis(350));
                                spawn_account_webview(
                                    &app_bg,
                                    &win_bg,
                                    &acc,
                                    &default_url,
                                    false,
                                    notif_enabled,
                                );
                            }
                        });
                    }

                    if is_first_run {
                        let app_welcome = app_setup.clone();
                        let _ = app_setup.run_on_main_thread(move || {
                            open_dialog_window_impl(&app_welcome, "welcome", true, true);
                        });
                        let app_menu = app_setup.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(800));
                            let _ = ensure_menu_window_impl(&app_menu);
                        });
                    } else {
                        let app_prewarm = app_setup.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(std::time::Duration::from_millis(600));
                            open_dialog_window_impl(&app_prewarm, "settings", false, false);
                            let _ = ensure_menu_window_impl(&app_prewarm);
                        });
                    }

                    let app_updater = app_setup.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_secs(4));
                        loop {
                            let _ = run_background_update_check(app_updater.clone());
                            std::thread::sleep(std::time::Duration::from_secs(4 * 60 * 60));
                        }
                    });
                });

                if kind == AppKind::Calendar {
                    if let Some(blank_bytes) = assets.calendar_blank_256_png {
                        start_calendar_date_icon_loop(window.clone(), blank_bytes);
                    }
                }

                // Keep child webview bounds synchronized on resize/DPI change and exit on close
                let app_handle_for_events = app.handle().clone();
                let win_for_events = window.clone();
                window.on_window_event(move |event| match event {
                    WindowEvent::Resized(new_size) => {
                        let scale = win_for_events.scale_factor().unwrap_or(1.0);
                        sync_child_webview_bounds(
                            &app_handle_for_events,
                            new_size.width,
                            new_size.height,
                            scale,
                        );
                    }
                    WindowEvent::ScaleFactorChanged {
                        scale_factor,
                        new_inner_size,
                        ..
                    } => {
                        sync_child_webview_bounds(
                            &app_handle_for_events,
                            new_inner_size.width,
                            new_inner_size.height,
                            *scale_factor,
                        );
                    }
                    WindowEvent::CloseRequested { .. } => {
                        app_handle_for_events.exit(0);
                    }
                    _ => {}
                });

                Ok(())
            })
            .run(context)
            .unwrap_or_else(|e| panic!("error while running {}: {}", app_title, e));
    }
}

#[cfg(target_os = "windows")]
pub use windows_host::run_desktop_app;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_unread_count_from_title() {
        assert_eq!(
            parse_unread_count_from_title("Inbox (66) - user@example.com"),
            Some(66)
        );
        assert_eq!(parse_unread_count_from_title("(1,234) Inbox"), Some(1234));
        assert_eq!(parse_unread_count_from_title("Inbox (99+)"), Some(99));
        assert_eq!(parse_unread_count_from_title("Inbox (1.5k)"), Some(1500));
        assert_eq!(parse_unread_count_from_title("Inbox"), None);
        assert_eq!(parse_unread_count_from_title("Inbox (abc)"), None);
    }

    #[test]
    fn test_dialog_window_spec() {
        assert_eq!(
            dialog_window_spec(AppKind::Mail, "welcome"),
            (520.0, 560.0, "Welcome to Desktop Mail")
        );
        assert_eq!(
            dialog_window_spec(AppKind::Mail, "about"),
            (740.0, 620.0, "About Desktop Mail")
        );
        assert_eq!(
            dialog_window_spec(AppKind::Calendar, "welcome"),
            (520.0, 560.0, "Welcome to Desktop Calendar")
        );
        assert_eq!(
            dialog_window_spec(AppKind::Calendar, "about"),
            (740.0, 620.0, "About Desktop Calendar")
        );
        assert_eq!(
            dialog_window_spec(AppKind::Mail, "settings"),
            (740.0, 620.0, "Settings")
        );
    }

    #[test]
    fn test_is_valid_css_color() {
        assert!(is_valid_css_color("#f8fafd"));
        assert!(is_valid_css_color("#FFF"));
        assert!(is_valid_css_color("rgb(248, 250, 253)"));
        assert!(is_valid_css_color("rgba(19, 19, 20, 0.95)"));
        assert!(!is_valid_css_color(""));
        assert!(!is_valid_css_color("red; alert(1)"));
        assert!(!is_valid_css_color("url(https://evil.com)"));
        assert!(!is_valid_css_color("#gggggg"));
    }

    #[test]
    fn test_is_allowed_theme_image_url() {
        assert!(is_allowed_theme_image_url(
            "https://ssl.gstatic.com/ui/v1/icons/mail/themes/space/bg.jpg"
        ));
        assert!(is_allowed_theme_image_url(
            "https://lh3.googleusercontent.com/abc123"
        ));
        assert!(is_allowed_theme_image_url(
            "https://mail.google.com/mail/u/0/theme.png"
        ));
        assert!(!is_allowed_theme_image_url("http://ssl.gstatic.com/bg.jpg"));
        assert!(!is_allowed_theme_image_url("https://evil.com/bg.jpg"));
        assert!(!is_allowed_theme_image_url("https://127.0.0.1/bg.jpg"));
        assert!(!is_allowed_theme_image_url(
            "https://user:pass@ssl.gstatic.com/bg.jpg"
        ));
    }

    #[test]
    fn test_lock_accounts_recovers_from_poisoned_mutex() {
        let mutex = std::sync::Arc::new(Mutex::new(AccountsState::default()));
        let m_clone = std::sync::Arc::clone(&mutex);
        let handle = std::thread::spawn(move || {
            let _guard = m_clone.lock().unwrap();
            panic!("simulated panic while holding lock");
        });
        assert!(handle.join().is_err());

        // lock_accounts must recover cleanly without panicking
        let guard = lock_accounts(&mutex);
        assert_eq!(guard.active_account_id, "default");
    }

    #[test]
    fn test_remove_dir_all_with_retry_removes_existing_and_ignores_missing() {
        let tmp = std::env::temp_dir().join(format!(
            "desktop-apps-retry-test-{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        std::fs::create_dir_all(tmp.join("nested")).unwrap();
        std::fs::write(tmp.join("nested").join("file.txt"), b"ok").unwrap();
        remove_dir_all_with_retry(&tmp, 3, Duration::from_millis(10));
        assert!(!tmp.exists());

        // Should be a no-op if already absent
        remove_dir_all_with_retry(&tmp, 2, Duration::from_millis(10));
    }

    #[test]
    fn test_frameless_child_windows_enable_transparency() {
        let src = include_str!("host.rs");
        for label in ["\"dialog\"", "\"menu\""] {
            let marker = format!("WebviewWindowBuilder::new(app, {},", label);
            let start = src
                .find(&marker)
                .unwrap_or_else(|| panic!("Missing builder for {}", label));
            let block = &src[start..start + 500.min(src.len() - start)];
            assert!(
                block.contains(".decorations(false)"),
                "{} builder must disable decorations",
                label
            );
            assert!(
                block.contains(".transparent(true)"),
                "{} builder must enable transparency to suppress DWM 1px top accent line",
                label
            );
        }
    }
}
