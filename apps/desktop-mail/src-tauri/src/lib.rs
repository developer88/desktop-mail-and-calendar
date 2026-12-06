use desktop_apps_core::{
    accounts::{
        account_id_from_webview_label, avatar_cache_path, download_avatar_to_cache,
        format_toast_attribution, profile_dir, webview_label, AccountInfo, AccountsState,
    },
    scripts::{
        get_content_bundle, get_dialog_bundle, get_menu_bundle, get_shell_bundle, ProfilePayload,
    },
    AppKind, DesktopAppConfig,
};
use std::path::Path;
use std::sync::{
    atomic::{AtomicU64, Ordering},
    Mutex,
};
use tauri::{
    webview::WebviewBuilder, window::WindowBuilder, AppHandle, Manager, PhysicalPosition,
    PhysicalSize, Rect, Runtime, WebviewUrl, WebviewWindowBuilder, WindowEvent,
};

// Standard Microsoft Edge on Windows 11 User-Agent required by Google Services
const USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0";
const TITLEBAR_LOGICAL_HEIGHT: f64 = 32.0;
const APP_ID: &str = "com.andrey.desktop-mail";

struct AppAccounts(Mutex<AccountsState>);
struct AppHotkey(Mutex<Option<desktop_apps_core::hotkey::GlobalHotkeyManager>>);

fn bring_mail_to_foreground_and_compose<R: Runtime>(app: &AppHandle<R>) {
    if let Some(w) = app.get_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    if app.get_webview("subview").is_some() {
        close_mail_subview(app);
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
                    && desktop_apps_core::is_standalone_subview_url(cur.as_str(), AppKind::Mail)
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

static CONTENT_ZOOM_BITS: AtomicU64 = AtomicU64::new(0x3ff0_0000_0000_0000); // 1.0f64

fn get_zoom() -> f64 {
    f64::from_bits(CONTENT_ZOOM_BITS.load(Ordering::Relaxed))
}

fn active_webview_label<R: Runtime>(app: &AppHandle<R>) -> String {
    let state = app.state::<AppAccounts>();
    let guard = state.0.lock().unwrap();
    webview_label(&guard.active_account_id)
}

fn set_zoom_level<R: Runtime>(app: &AppHandle<R>, zoom: f64) {
    let clamped = zoom.clamp(0.5, 2.5);
    CONTENT_ZOOM_BITS.store(clamped.to_bits(), Ordering::Relaxed);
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
        let guard = state.0.lock().unwrap();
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
        let guard = state.0.lock().unwrap();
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
    if let Some(visible) = desktop_apps_core::is_standalone_subview_url(url_str, AppKind::Mail) {
        set_shell_back_visible(app, visible);
    }
}

fn close_mail_subview<R: Runtime>(app: &AppHandle<R>) {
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

fn open_mail_subview<R: Runtime>(app: &AppHandle<R>, account_id: &str, url: tauri::Url) {
    if let Some(sv) = app.get_webview("subview") {
        let _ = sv.close();
    }
    let Some(window) = app.get_window("main") else {
        return;
    };

    let account_opt = {
        let state = app.state::<AppAccounts>();
        let guard = state.0.lock().unwrap();
        guard.accounts.iter().find(|a| a.id == account_id).cloned()
    };

    let scale = window.scale_factor().unwrap_or(1.0);
    let size = window.inner_size().unwrap_or(PhysicalSize::new(1280, 800));
    let bar_h = titlebar_physical_height(scale).min(size.height);

    let init_script = "window.addEventListener('keydown', function(e) { if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); document.title = '__desktop_cmd__:subview_back'; } }, true);";

    let app_cmd = app.clone();
    let app_nav = app.clone();
    let app_win = app.clone();

    let mut builder = WebviewBuilder::new("subview", WebviewUrl::External(url))
        .user_agent(USER_AGENT)
        .initialization_script(init_script);

    if let Some(ref acc) = account_opt {
        if let Some(dir) = profile_dir(APP_ID, acc) {
            let _ = std::fs::create_dir_all(&dir);
            builder = builder.data_directory(dir);
        }
    }

    builder = builder
        .on_document_title_changed(move |_wv, title| {
            if title == "__desktop_cmd__:subview_back" {
                close_mail_subview(&app_cmd);
            }
        })
        .on_navigation(move |nav_url| {
            let url_str = nav_url.as_str();
            if desktop_apps_core::should_open_in_external_browser(
                url_str,
                desktop_apps_core::AppKind::Mail,
            ) {
                let target = desktop_apps_core::get_external_browser_target(url_str);
                let _ = shell_open(&app_nav, target);
                false
            } else if desktop_apps_core::is_standalone_subview_url(url_str, AppKind::Mail)
                == Some(false)
            {
                // Returning to main Gmail SPA -> close overlay subview cleanly
                close_mail_subview(&app_nav);
                false
            } else {
                true
            }
        })
        .on_new_window(move |new_url, _features| {
            let url_str = new_url.as_str();
            if desktop_apps_core::should_open_in_external_browser(
                url_str,
                desktop_apps_core::AppKind::Mail,
            ) {
                let target = desktop_apps_core::get_external_browser_target(url_str);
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
        let _ = sv.set_zoom(get_zoom());
        let _ = sv.set_focus();
        set_shell_back_visible(app, true);
    }
}

fn broadcast_notifications_enabled<R: Runtime>(app: &AppHandle<R>, enabled: bool) {
    let labels: Vec<String> = {
        let state = app.state::<AppAccounts>();
        let guard = state.0.lock().unwrap();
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
    let (snapshot, labels_to_toggle) = {
        let state = app.state::<AppAccounts>();
        let mut guard = state.0.lock().unwrap();
        if guard.set_active(account_id) {
            let _ = guard.save(APP_ID);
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
                let _ = wv.set_zoom(get_zoom());
                if let Ok(url) = wv.url() {
                    update_shell_back_state(app, url.as_str());
                }
            } else {
                let _ = wv.hide();
            }
        }
    }

    broadcast_accounts_state(app);
    snapshot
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

    let scale = window.scale_factor().unwrap_or(1.0);
    let size = window.inner_size().unwrap_or(PhysicalSize::new(1280, 800));
    let bar_h = titlebar_physical_height(scale).min(size.height);

    let content_script = format!(
        "window.__DESKTOP_NOTIFICATIONS_ENABLED__ = {};\n{}",
        notifications_enabled,
        get_content_bundle(AppKind::Mail)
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

    let mut content_builder = WebviewBuilder::new(&label, WebviewUrl::External(parsed_url))
        .user_agent(USER_AGENT)
        .initialization_script(&content_script);

    if let Some(dir) = profile_dir(APP_ID, account) {
        let _ = std::fs::create_dir_all(&dir);
        content_builder = content_builder.data_directory(dir);
    }

    content_builder = content_builder
        .on_document_title_changed(move |_webview, title| {
            if let Some(cmd) = title.strip_prefix("__desktop_cmd__:") {
                if let Some(hex_data) = cmd.strip_prefix("notify:") {
                    if let Some(json_str) = desktop_apps_core::scripts::from_hex(hex_data) {
                        if let Ok(payload) = serde_json::from_str::<
                            desktop_apps_core::scripts::NotificationPayload,
                        >(&json_str)
                        {
                            let meeting_url =
                                desktop_apps_core::toast::resolve_notification_meeting_url(
                                    &payload,
                                );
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
                    if let Some(json_str) = desktop_apps_core::scripts::from_hex(hex_data) {
                        if let Ok(profile) = serde_json::from_str::<ProfilePayload>(&json_str) {
                            let avatar_url_to_fetch = {
                                let state = app_cmd.state::<AppAccounts>();
                                let mut guard = state.0.lock().unwrap();
                                let (changed, avatar_changed) = guard.update_profile(
                                    &acc_id_title,
                                    profile.email,
                                    profile.name,
                                    profile.avatar_url.clone(),
                                );
                                if changed {
                                    let _ = guard.save(APP_ID);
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
                                        download_avatar_to_cache(APP_ID, &acc_dl, &url)
                                    {
                                        let state = app_dl.state::<AppAccounts>();
                                        let mut guard = state.0.lock().unwrap();
                                        if guard.set_avatar_local_path(&acc_dl, &path) {
                                            let _ = guard.save(APP_ID);
                                        }
                                    }
                                });
                            }
                        }
                    }
                    return;
                }
                if let Some(unread_str) = cmd.strip_prefix("unread:") {
                    if let Ok(count) = unread_str.parse::<u32>() {
                        let (changed, total) = {
                            let state = app_cmd.state::<AppAccounts>();
                            let mut guard = state.0.lock().unwrap();
                            guard.set_unread_count(&acc_id_title, count)
                        };
                        if changed {
                            broadcast_accounts_state(&app_cmd);
                        }
                        let badge_count = {
                            let state = app_cmd.state::<AppAccounts>();
                            let guard = state.0.lock().unwrap();
                            if guard.show_unread_badge {
                                total
                            } else {
                                0
                            }
                        };
                        apply_unread_count(&win_cmd, badge_count, None, None, None, None);
                    }
                }
            } else {
                // Extract unread count from natural Gmail title: e.g. "Inbox (66) - ...", "(66) Inbox", "Posteingang (12)"
                if let Some(start) = title.find('(') {
                    if let Some(end) = title[start..].find(')') {
                        let inner = &title[start + 1..start + end];
                        let raw = inner.replace(',', "");
                        let parsed_count = if raw.ends_with('+') {
                            raw[..raw.len() - 1].parse::<u32>().ok()
                        } else if raw.to_lowercase().ends_with('k') {
                            raw[..raw.len() - 1]
                                .parse::<f32>()
                                .ok()
                                .map(|k| (k * 1000.0) as u32)
                        } else {
                            raw.parse::<u32>().ok()
                        };
                        if let Some(count) = parsed_count {
                            let (changed, total) = {
                                let state = app_cmd.state::<AppAccounts>();
                                let mut guard = state.0.lock().unwrap();
                                guard.set_unread_count(&acc_id_title, count)
                            };
                            if changed {
                                broadcast_accounts_state(&app_cmd);
                            }
                            let badge_count = {
                                let state = app_cmd.state::<AppAccounts>();
                                let guard = state.0.lock().unwrap();
                                if guard.show_unread_badge {
                                    total
                                } else {
                                    0
                                }
                            };
                            apply_unread_count(&win_cmd, badge_count, None, None, None, None);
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
            if let Some(host) = url.host_str() {
                if host == "workspace.google.com" {
                    if let Some(wv) = app_nav.get_webview(&label_nav) {
                        let _ = wv
                            .eval("window.location.replace('https://mail.google.com/mail/u/0/');");
                    }
                    return false;
                }
            }

            if desktop_apps_core::should_open_in_external_browser(
                url_str,
                desktop_apps_core::AppKind::Mail,
            ) {
                let target = desktop_apps_core::get_external_browser_target(url_str);
                let _ = shell_open(&app_nav, target);
                false
            } else if desktop_apps_core::is_overlay_subview_url(url_str, AppKind::Mail) {
                open_mail_subview(&app_nav, &acc_id_nav, url.clone());
                false
            } else {
                update_shell_back_state(&app_nav, url_str);
                true
            }
        })
        .on_new_window(move |url, _features| {
            let url_str = url.as_str();
            if let Some(host) = url.host_str() {
                if host == "workspace.google.com" {
                    if let Some(wv) = app_win.get_webview(&label_win) {
                        let _ = wv
                            .eval("window.location.replace('https://mail.google.com/mail/u/0/');");
                    }
                    return tauri::webview::NewWindowResponse::Deny;
                }
            }

            if desktop_apps_core::should_open_in_external_browser(
                url_str,
                desktop_apps_core::AppKind::Mail,
            ) {
                let target = desktop_apps_core::get_external_browser_target(url_str);
                let _ = shell_open(&app_win, target);
                tauri::webview::NewWindowResponse::Deny
            } else {
                if url.scheme() == "mailto" {
                    if let Some(compose_url) = desktop_apps_core::resolve_mail_target_url(url_str) {
                        if let Ok(parsed) = compose_url.parse() {
                            update_shell_back_state(&app_win, &compose_url);
                            if let Some(wv) = app_win.get_webview(&label_win) {
                                let _ = wv.navigate(parsed);
                            }
                        }
                    }
                } else if url.scheme() != "about" && url.scheme() != "javascript" {
                    if desktop_apps_core::is_overlay_subview_url(url_str, AppKind::Mail) {
                        open_mail_subview(&app_win, &acc_id_win, url);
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
            let _ = wv.set_zoom(get_zoom());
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
    #[cfg(target_os = "windows")]
    if let Some(main_win) = app.get_window("main") {
        if let Ok(hwnd) = main_win.hwnd() {
            unsafe {
                desktop_apps_core::set_window_enabled_win32(hwnd.0 as isize, !locked);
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
    let (w, h, title) = match mode {
        "welcome" => (500.0, 470.0, "Welcome to Desktop Mail"),
        "about" => (740.0, 540.0, "About Desktop Mail"),
        _ => (740.0, 540.0, "Settings"),
    };

    if let Some(existing) = app.get_webview_window("dialog") {
        let _ = existing.set_title(title);
        let _ = existing.set_size(tauri::LogicalSize::new(w, h));
        let js = format!(
            "window.__desktop_open_dialog_mode && window.__desktop_open_dialog_mode('{}');",
            mode
        );
        let _ = existing.eval(&js);
        broadcast_accounts_state(app);
        if show_immediately {
            position_dialog_over_main(app, &existing, w, h);
            set_main_modal_locked(app, true);
            let _ = existing.show();
            let _ = existing.set_focus();
        }
        return;
    }

    let dialog_script = get_dialog_bundle(AppKind::Mail, mode, is_first_run);
    let mut builder =
        WebviewWindowBuilder::new(app, "dialog", WebviewUrl::App("dialog.html".into()))
            .title(title)
            .inner_size(w, h)
            .resizable(false)
            .decorations(false)
            .shadow(true)
            .visible(show_immediately)
            .focused(show_immediately)
            .center()
            .initialization_script(&dialog_script);

    #[cfg(target_os = "windows")]
    if let Some(main_win) = app.get_window("main") {
        if let Ok(hwnd) = main_win.hwnd() {
            builder = builder.owner_raw(hwnd);
        }
    }

    match builder.build() {
        Ok(dlg) => {
            #[cfg(target_os = "windows")]
            if let Ok(hwnd_obj) = dlg.hwnd() {
                unsafe {
                    desktop_apps_core::apply_window_rounded_corners_win32(hwnd_obj.0 as isize);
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

    let menu_script = get_menu_bundle(AppKind::Mail);
    let mut builder = WebviewWindowBuilder::new(app, "menu", WebviewUrl::App("menu.html".into()))
        .title("Menu")
        .inner_size(268.0, 250.0)
        .resizable(false)
        .decorations(false)
        .shadow(true)
        .visible(false)
        .skip_taskbar(true)
        .initialization_script(&menu_script);

    #[cfg(target_os = "windows")]
    if let Some(main_win) = app.get_window("main") {
        if let Ok(hwnd) = main_win.hwnd() {
            builder = builder.owner_raw(hwnd);
        }
    }

    match builder.build() {
        Ok(menu_win) => {
            #[cfg(target_os = "windows")]
            if let Ok(hwnd_obj) = menu_win.hwnd() {
                unsafe {
                    desktop_apps_core::apply_window_rounded_corners_win32(hwnd_obj.0 as isize);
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

mod commands {
    use super::*;

    #[tauri::command]
    pub fn open_external_url<R: Runtime>(app: AppHandle<R>, url: String) -> Result<(), String> {
        let parsed = desktop_apps_core::validate_external_url(&url)?;
        shell_open(&app, parsed.as_str())
    }

    #[tauri::command]
    pub fn get_accounts_state<R: Runtime>(app: AppHandle<R>) -> AccountsState {
        let state = app.state::<AppAccounts>();
        let guard = state.0.lock().unwrap();
        guard.clone()
    }

    #[tauri::command]
    pub fn add_account<R: Runtime>(app: AppHandle<R>) -> Result<AccountsState, String> {
        let (new_acc, snapshot, to_hide, notif_enabled) = {
            let state = app.state::<AppAccounts>();
            let mut guard = state.0.lock().unwrap();
            let prev_labels: Vec<String> = guard
                .accounts
                .iter()
                .map(|a| webview_label(&a.id))
                .collect();
            let new_acc = guard.add_account();
            let _ = guard.save(APP_ID);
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
            let cfg = DesktopAppConfig::for_mail();
            std::thread::spawn(move || {
                spawn_account_webview(
                    &app_spawn,
                    &win_spawn,
                    &new_acc,
                    &cfg.initial_url,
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
        let removal = {
            let state = app.state::<AppAccounts>();
            let mut guard = state.0.lock().unwrap();
            let res = guard.remove_account(&account_id);
            if res.is_some() {
                let _ = guard.save(APP_ID);
            }
            (res, guard.total_unread(), guard.clone())
        };

        let (Some((removed, next_active)), total_unread, snapshot) = removal else {
            return Ok(removal.2);
        };

        let removed_label = webview_label(&removed.id);
        if let Some(wv) = app.get_webview(&removed_label) {
            let _ = wv.close();
        }

        if let Some(window) = app.get_window("main") {
            let show_badge = {
                let state = app.state::<AppAccounts>();
                let guard = state.0.lock().unwrap();
                guard.show_unread_badge
            };
            apply_unread_count(
                &window,
                if show_badge { total_unread } else { 0 },
                None,
                None,
                None,
                None,
            );
        }

        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(500));
            if let Some(dir) = profile_dir(APP_ID, &removed) {
                let _ = std::fs::remove_dir_all(dir);
            }
            let avatar_path = avatar_cache_path(APP_ID, &removed.id);
            let _ = std::fs::remove_file(avatar_path);
        });

        let final_snapshot = switch_to_account(&app, &next_active);
        let _ = snapshot;
        Ok(final_snapshot)
    }

    #[tauri::command]
    pub fn set_notifications_enabled<R: Runtime>(
        app: AppHandle<R>,
        enabled: bool,
    ) -> Result<(), String> {
        {
            let state = app.state::<AppAccounts>();
            let mut guard = state.0.lock().unwrap();
            guard.notifications_enabled = enabled;
            let _ = guard.save(APP_ID);
        }
        broadcast_notifications_enabled(&app, enabled);
        Ok(())
    }

    #[tauri::command]
    pub fn set_unread_badge_enabled<R: Runtime>(
        app: AppHandle<R>,
        enabled: bool,
    ) -> Result<(), String> {
        let total = {
            let state = app.state::<AppAccounts>();
            let mut guard = state.0.lock().unwrap();
            guard.show_unread_badge = enabled;
            let _ = guard.save(APP_ID);
            guard.total_unread()
        };
        broadcast_accounts_state(&app);
        if let Some(window) = app.get_window("main") {
            apply_unread_count(
                &window,
                if enabled { total } else { 0 },
                None,
                None,
                None,
                None,
            );
        }
        Ok(())
    }

    #[tauri::command]
    pub fn update_unread_badge<R: Runtime>(
        app: AppHandle<R>,
        webview: tauri::Webview<R>,
        count: u32,
        icon_rgba: Option<Vec<u8>>,
        overlay_rgba: Option<Vec<u8>>,
        width: Option<u32>,
        height: Option<u32>,
    ) -> Result<(), String> {
        let acc_id = account_id_from_webview_label(webview.label())
            .unwrap_or("default")
            .to_string();

        let (changed, total, show_badge) = {
            let state = app.state::<AppAccounts>();
            let mut guard = state.0.lock().unwrap();
            let (changed, total) = guard.set_unread_count(&acc_id, count);
            (changed, total, guard.show_unread_badge)
        };
        if changed {
            broadcast_accounts_state(&app);
        }

        if let Some(window) = app.get_window("main") {
            if !show_badge {
                apply_unread_count(&window, 0, None, None, None, None);
            } else if total == count {
                apply_unread_count(&window, total, icon_rgba, overlay_rgba, width, height);
            } else {
                apply_unread_count(&window, total, None, None, None, None);
            }
        }
        Ok(())
    }

    #[tauri::command]
    pub fn handle_mailto<R: Runtime>(app: AppHandle<R>, mailto: String) -> Result<(), String> {
        if let Some(target_url) = desktop_apps_core::resolve_mail_target_url(&mailto) {
            if let Some(window) = app.get_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            let label = active_webview_label(&app);
            if let Some(wv) = app.get_webview(&label) {
                if let Ok(parsed) = target_url.parse() {
                    let _ = wv.navigate(parsed);
                }
            }
        }
        Ok(())
    }

    #[tauri::command]
    pub fn handle_mail_url<R: Runtime>(
        app: AppHandle<R>,
        url_or_path: String,
    ) -> Result<(), String> {
        if let Some(target_url) = desktop_apps_core::resolve_mail_target_url(&url_or_path) {
            if let Some(window) = app.get_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            let label = active_webview_label(&app);
            if let Some(wv) = app.get_webview(&label) {
                if let Ok(parsed) = target_url.parse() {
                    let _ = wv.navigate(parsed);
                }
            }
        }
        Ok(())
    }

    #[tauri::command]
    pub fn register_mail_jumplist() -> Result<(), String> {
        desktop_apps_core::register_jump_list(APP_ID, &desktop_apps_core::get_mail_jumplist_tasks())
    }

    #[tauri::command]
    pub fn navigate_back<R: Runtime>(app: AppHandle<R>) {
        if app.get_webview("subview").is_some() {
            close_mail_subview(&app);
            return;
        }
        let label = active_webview_label(&app);
        let fallback = DesktopAppConfig::for_mail().initial_url;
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
    pub fn register_mail_protocols() -> Result<(), String> {
        desktop_apps_core::register_mail_protocol_handlers(None)
    }

    #[tauri::command]
    pub fn get_windows_accent_color() -> desktop_apps_core::AccentColor {
        desktop_apps_core::get_windows_accent_color()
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
        if let Some(d) = app.get_webview_window("dialog") {
            let (w, h, title) = match mode.as_str() {
                "welcome" => (500.0, 470.0, "Welcome to Desktop Mail"),
                "about" => (740.0, 540.0, "About Desktop Mail"),
                _ => (740.0, 540.0, "Settings"),
            };
            let _ = d.set_title(title);
            let _ = d.set_size(tauri::LogicalSize::new(w, h));
            position_dialog_over_main(&app, &d, w, h);
        }
    }

    #[tauri::command]
    pub fn mark_first_run_completed() {
        desktop_apps_core::config::mark_first_run_completed(APP_ID);
    }

    #[tauri::command]
    pub fn open_default_apps<R: Runtime>(app: AppHandle<R>) {
        let _ = shell_open(&app, "ms-settings:defaultapps");
    }

    #[tauri::command]
    pub fn register_app_protocols() -> Result<(), String> {
        desktop_apps_core::register_mail_protocol_handlers(None)
    }

    #[tauri::command]
    pub fn set_autostart_on() {
        set_windows_autostart(true);
    }

    #[tauri::command]
    pub fn set_autostart_off() {
        set_windows_autostart(false);
    }

    #[tauri::command]
    pub fn get_global_hotkey_status<R: Runtime>(
        app: AppHandle<R>,
    ) -> desktop_apps_core::hotkey::HotkeyStatus {
        let hk_state = app.state::<AppHotkey>();
        let guard = hk_state.0.lock().unwrap();
        if let Some(ref mgr) = *guard {
            return mgr.status();
        }
        let acc_state = app.state::<AppAccounts>();
        let acc_guard = acc_state.0.lock().unwrap();
        let cfg = acc_guard.effective_global_hotkey(AppKind::Mail);
        desktop_apps_core::hotkey::HotkeyStatus {
            enabled: cfg.enabled,
            shortcut: cfg.shortcut,
            registered: false,
            error: None,
        }
    }

    #[tauri::command]
    pub fn set_global_hotkey<R: Runtime>(
        app: AppHandle<R>,
        enabled: bool,
        shortcut: String,
    ) -> Result<desktop_apps_core::hotkey::HotkeyStatus, String> {
        let canonical_shortcut = if shortcut.trim().is_empty() {
            desktop_apps_core::hotkey::default_shortcut_for_app(AppKind::Mail).to_string()
        } else if enabled {
            desktop_apps_core::hotkey::parse_hotkey(&shortcut)?.canonical
        } else {
            desktop_apps_core::hotkey::normalize_hotkey(&shortcut)
                .unwrap_or_else(|_| shortcut.trim().to_string())
        };

        {
            let acc_state = app.state::<AppAccounts>();
            let mut acc_guard = acc_state.0.lock().unwrap();
            acc_guard.global_hotkey_enabled = enabled;
            acc_guard.global_hotkey_shortcut = Some(canonical_shortcut.clone());
            let _ = acc_guard.save(APP_ID);
        }

        let cfg = desktop_apps_core::hotkey::HotkeyConfig {
            enabled,
            shortcut: canonical_shortcut.clone(),
        };
        let status = {
            let hk_state = app.state::<AppHotkey>();
            let guard = hk_state.0.lock().unwrap();
            if let Some(ref mgr) = *guard {
                mgr.update_config(cfg)
            } else {
                desktop_apps_core::hotkey::HotkeyStatus {
                    enabled,
                    shortcut: canonical_shortcut,
                    registered: false,
                    error: None,
                }
            }
        };

        broadcast_accounts_state(&app);
        Ok(status)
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

        let zoom_pct = (get_zoom() * 100.0).round() as u32;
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
        set_zoom_level(&app, get_zoom() + delta);
        (get_zoom() * 100.0).round() as u32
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

static APP_ICON_PATH: std::sync::OnceLock<std::path::PathBuf> = std::sync::OnceLock::new();

fn show_native_toast<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    body: &str,
    tag: Option<&str>,
    silent: bool,
    meeting_url: Option<&str>,
    account_id: Option<&str>,
) {
    #[cfg(target_os = "windows")]
    {
        let (attribution_str, avatar_path_opt, multi_account) = {
            let state = app.state::<AppAccounts>();
            let guard = state.0.lock().unwrap();
            let total = guard.accounts.len();
            let acc = account_id.and_then(|id| guard.get_account(id));
            let attr = format_toast_attribution("Inbox", acc, total);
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
            .or_else(|| APP_ICON_PATH.get().map(|p| p.as_path()));

        let app_click = app.clone();
        let opts = desktop_apps_core::toast::ToastOptions {
            aumid: APP_ID,
            app_name: "Desktop Mail",
            title,
            body,
            icon_path: effective_icon,
            icon_crop_circle,
            attribution: if multi_account {
                Some(attribution_str.as_str())
            } else {
                None
            },
            open_label: "Open Mail",
            tag,
            silent,
            meeting_url,
            account_id,
        };
        let action_app = app_click.clone();
        if let Err(e) =
            desktop_apps_core::toast::show_windows_toast(&opts, move |action| match action {
                desktop_apps_core::toast::ToastAction::JoinMeeting(url) => {
                    if let Ok(parsed) = desktop_apps_core::validate_external_url(&url) {
                        let _ = shell_open(&action_app, parsed.as_str());
                    }
                }
                desktop_apps_core::toast::ToastAction::OpenApp(target_acc) => {
                    if let Some(w) = action_app.get_window("main") {
                        let _ = w.show();
                        let _ = w.unminimize();
                        let _ = w.set_focus();
                    }
                    if let Some(acc_id) = target_acc {
                        switch_to_account(&action_app, &acc_id);
                    }
                }
            })
        {
            eprintln!(
                "[Notification] WinRT ToastGeneric failed: {}, falling back",
                e
            );
            use tauri_plugin_notification::NotificationExt;
            let _ = app.notification().builder().title(title).body(body).show();
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (tag, silent, meeting_url, account_id);
        use tauri_plugin_notification::NotificationExt;
        let _ = app.notification().builder().title(title).body(body).show();
    }
}

fn apply_unread_count<R: Runtime>(
    window: &tauri::Window<R>,
    count: u32,
    icon_rgba: Option<Vec<u8>>,
    overlay_rgba: Option<Vec<u8>>,
    width: Option<u32>,
    height: Option<u32>,
) {
    let title = if count > 0 {
        format!("Desktop Mail ({})", count)
    } else {
        "Desktop Mail".to_string()
    };
    let _ = window.set_title(&title);

    #[cfg(target_os = "windows")]
    if let Ok(hwnd_obj) = window.hwnd() {
        let hwnd = hwnd_obj.0 as isize;
        unsafe {
            if count > 0 {
                if let (Some(rgba), Some(w), Some(h)) = (icon_rgba, width, height) {
                    let hicon =
                        desktop_apps_core::icon::windows::create_hicon_from_rgba(&rgba, w, h);
                    if hicon != 0 {
                        desktop_apps_core::icon::windows::set_window_hicon(hwnd, hicon);
                    }
                } else if let Ok(img) =
                    tauri::image::Image::from_bytes(include_bytes!("../icons/512x512.png"))
                {
                    let hicon = desktop_apps_core::icon::windows::render_mail_badged_hicon(
                        img.rgba(),
                        count,
                    );
                    if hicon != 0 {
                        desktop_apps_core::icon::windows::set_window_hicon(hwnd, hicon);
                    }
                }

                if let Some(ol_rgba) = overlay_rgba {
                    let ol_size = if ol_rgba.len() == (64 * 64 * 4) {
                        64
                    } else {
                        32
                    };
                    let ol_hicon = desktop_apps_core::icon::windows::create_hicon_from_rgba(
                        &ol_rgba, ol_size, ol_size,
                    );
                    if ol_hicon != 0 {
                        let desc = format!("{} unread", count);
                        desktop_apps_core::icon::windows::set_taskbar_overlay_icon(
                            hwnd, ol_hicon, &desc,
                        );
                    }
                } else {
                    let ol_hicon = desktop_apps_core::icon::windows::render_overlay_hicon(count);
                    if ol_hicon != 0 {
                        let desc = format!("{} unread", count);
                        desktop_apps_core::icon::windows::set_taskbar_overlay_icon(
                            hwnd, ol_hicon, &desc,
                        );
                    }
                }
            } else {
                desktop_apps_core::icon::windows::set_taskbar_overlay_icon(hwnd, 0, "");
                if let Ok(img) =
                    tauri::image::Image::from_bytes(include_bytes!("../icons/512x512.png"))
                {
                    let hicon = desktop_apps_core::icon::windows::create_hicon_from_rgba(
                        img.rgba(),
                        img.width(),
                        img.height(),
                    );
                    if hicon != 0 {
                        desktop_apps_core::icon::windows::set_window_hicon(hwnd, hicon);
                    }
                }
            }
        }
    }
}

pub fn run() {
    let config = DesktopAppConfig::for_mail();

    let mut initial_accounts = AccountsState::load(APP_ID);
    for acc in &mut initial_accounts.accounts {
        acc.unread_count = 0;
    }

    let start_url =
        desktop_apps_core::resolve_launch_target_from_args(std::env::args(), AppKind::Mail)
            .unwrap_or_else(|| config.initial_url.clone());

    tauri::Builder::<tauri::Wry>::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(target_url) =
                desktop_apps_core::resolve_launch_target_from_args(&args, AppKind::Mail)
            {
                if let Ok(parsed) = target_url.parse::<tauri::Url>() {
                    let label = active_webview_label(app);
                    if let Some(wv) = app.get_webview(&label) {
                        let on_main_mail_spa = wv
                            .url()
                            .ok()
                            .map(|cur| {
                                cur.host_str()
                                    .map(|h| h == "mail.google.com" || h.starts_with("mail.google."))
                                    .unwrap_or(false)
                                    && desktop_apps_core::is_standalone_subview_url(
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
            }
        }))
        .manage(AppAccounts(Mutex::new(initial_accounts)))
        .manage(AppHotkey(Mutex::new(None)))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_notification::init())
        .invoke_handler(tauri::generate_handler![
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
            commands::get_global_hotkey_status,
            commands::set_global_hotkey
        ])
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
                "view_zoom_in" => set_zoom_level(app, get_zoom() + 0.1),
                "view_zoom_out" => set_zoom_level(app, get_zoom() - 0.1),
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
            let _ = desktop_apps_core::register_mail_protocol_handlers(None);
            let icon_path = desktop_apps_core::register_aumid_with_icons(
                APP_ID,
                "Desktop Mail",
                Some(include_bytes!("../icons/512x512.png")),
                Some(include_bytes!("../icons/icon.ico")),
            );
            if let Some(p) = icon_path {
                let _ = APP_ICON_PATH.set(p);
            }
            let _ = desktop_apps_core::register_jump_list(
                APP_ID,
                &desktop_apps_core::get_mail_jumplist_tasks(),
            );
            use tauri_plugin_notification::NotificationExt;
            let app_click = app.handle().clone();
            let _ = app.notification().on_action(move |_action| {
                if let Some(w) = app_click.get_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            });

            let is_first_run = desktop_apps_core::config::is_first_run(APP_ID);
            let shell_script = get_shell_bundle(config.kind);

            let window = WindowBuilder::new(app, "main")
                .title(&config.title)
                .inner_size(config.width, config.height)
                .min_inner_size(config.min_width, config.min_height)
                .center()
                .resizable(true)
                .decorations(false)
                .transparent(true)
                .shadow(true)
                .build()?;

            #[cfg(target_os = "windows")]
            if let Ok(hwnd_obj) = window.hwnd() {
                let hwnd = hwnd_obj.0 as isize;
                unsafe {
                    desktop_apps_core::apply_window_backdrop_win32(
                        hwnd,
                        desktop_apps_core::WindowBackdrop::Mica,
                    );
                    desktop_apps_core::icon::windows::set_window_relaunch_properties(
                        hwnd,
                        APP_ID,
                        "Desktop Mail",
                    );
                }
            }

            // Register global hotkey (Win+Alt+M by default)
            let initial_hotkey = {
                let state = app.state::<AppAccounts>();
                let guard = state.0.lock().unwrap();
                guard.effective_global_hotkey(AppKind::Mail)
            };
            let app_for_hotkey = app.handle().clone();
            let hotkey_mgr = desktop_apps_core::hotkey::GlobalHotkeyManager::start(
                initial_hotkey,
                std::sync::Arc::new(move || {
                    let app_inner = app_for_hotkey.clone();
                    let _ = app_for_hotkey.run_on_main_thread(move || {
                        bring_mail_to_foreground_and_compose(&app_inner);
                    });
                }),
            );
            *app.state::<AppHotkey>().0.lock().unwrap() = Some(hotkey_mgr);

            // Spawn child webviews on a worker thread to avoid WebView2 synchronous deadlock on Windows
            let app_setup = app.handle().clone();
            let win_setup = window.clone();
            let default_url = config.initial_url.clone();
            std::thread::spawn(move || {
                let scale = win_setup.scale_factor().unwrap_or(1.0);
                let size = win_setup
                    .inner_size()
                    .unwrap_or(PhysicalSize::new(config.width as u32, config.height as u32));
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
                    let guard = state.0.lock().unwrap();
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
            });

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
        .run(tauri::generate_context!())
        .expect("error while running Desktop Mail");
}

#[cfg(target_os = "windows")]
fn set_windows_autostart(enable: bool) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    if let Ok(exe_path) = std::env::current_exe() {
        let exe_str = exe_path.to_string_lossy();
        if enable {
            let _ = std::process::Command::new("reg")
                .args([
                    "add",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "DesktopMail",
                    "/t",
                    "REG_SZ",
                    "/d",
                    &format!("\"{}\"", exe_str),
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        } else {
            let _ = std::process::Command::new("reg")
                .args([
                    "delete",
                    "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
                    "/v",
                    "DesktopMail",
                    "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .output();
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn set_windows_autostart(_enable: bool) {}
