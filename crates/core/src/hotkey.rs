use crate::AppKind;
use serde::{Deserialize, Serialize};
use std::sync::{Arc, Condvar, Mutex};

pub const MOD_ALT: u32 = 0x0001;
pub const MOD_CONTROL: u32 = 0x0002;
pub const MOD_SHIFT: u32 = 0x0004;
pub const MOD_WIN: u32 = 0x0008;
pub const MOD_NOREPEAT: u32 = 0x4000;

pub const DEFAULT_MAIL_HOTKEY: &str = "Win+Alt+M";
pub const DEFAULT_CALENDAR_HOTKEY: &str = "Win+Alt+C";
pub const DEFAULT_CALENDAR_TASKS_HOTKEY: &str = "Win+Alt+T";

/// Determines whether pressing a Calendar global hotkey should navigate the active webview
/// to switch between the Calendar view (`/r`) and the Tasks view (`/r/tasks`), preserving
/// the `/calendar/u/<idx>` account prefix when present. Returns `None` if the webview is
/// already showing the requested view or is currently in an authentication flow.
pub fn calendar_view_target_url(current_url: Option<&str>, tasks_view: bool) -> Option<String> {
    let mut account_prefix = "u/0".to_string();
    let mut on_calendar_host = false;
    let mut on_tasks_path = false;

    if let Some(raw) = current_url {
        if let Ok(parsed) = url::Url::parse(raw) {
            if let Some(host) = parsed.host_str().map(|h| h.to_ascii_lowercase()) {
                if crate::navigation::is_auth_host_or_path(&host, parsed.path()) {
                    return None;
                }
                if host == "calendar.google.com" || host.starts_with("calendar.google.") {
                    on_calendar_host = true;
                    let path_lower = parsed.path().to_ascii_lowercase();
                    on_tasks_path = path_lower.contains("/r/tasks");
                    let mut segs = parsed.path().split('/').filter(|s| !s.is_empty());
                    if segs.next() == Some("calendar") && segs.next() == Some("u") {
                        if let Some(idx) = segs.next() {
                            if !idx.is_empty() && idx.bytes().all(|b| b.is_ascii_digit()) {
                                account_prefix = format!("u/{}", idx);
                            }
                        }
                    }
                }
            }
        }
    }

    if on_calendar_host && on_tasks_path == tasks_view {
        return None;
    }

    let suffix = if tasks_view { "r/tasks" } else { "r" };
    Some(format!(
        "https://calendar.google.com/calendar/{}/{}",
        account_prefix, suffix
    ))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HotkeyConfig {
    pub enabled: bool,
    pub shortcut: String,
}

impl HotkeyConfig {
    pub fn default_for_app(kind: AppKind) -> Self {
        Self {
            enabled: true,
            shortcut: default_shortcut_for_app(kind).to_string(),
        }
    }
}

pub fn default_shortcut_for_app(kind: AppKind) -> &'static str {
    match kind {
        AppKind::Mail => DEFAULT_MAIL_HOTKEY,
        AppKind::Calendar => DEFAULT_CALENDAR_HOTKEY,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct HotkeyStatus {
    pub enabled: bool,
    pub shortcut: String,
    pub registered: bool,
    pub error: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedHotkey {
    pub modifiers: u32,
    pub vk: u32,
    pub canonical: String,
}

fn parse_named_key(token_lower: &str) -> Option<(u32, String)> {
    if token_lower.len() == 1 {
        let ch = token_lower.chars().next()?;
        if ch.is_ascii_alphabetic() {
            let upper = ch.to_ascii_uppercase();
            return Some((upper as u32, upper.to_string()));
        }
        if ch.is_ascii_digit() {
            return Some((ch as u32, ch.to_string()));
        }
    }

    if let Some(rest) = token_lower.strip_prefix('f') {
        if let Ok(num) = rest.parse::<u32>() {
            if (1..=24).contains(&num) {
                return Some((0x70 + (num - 1), format!("F{}", num)));
            }
        }
    }

    match token_lower {
        "space" => Some((0x20, "Space".to_string())),
        "enter" | "return" => Some((0x0D, "Enter".to_string())),
        "tab" => Some((0x09, "Tab".to_string())),
        "esc" | "escape" => Some((0x1B, "Escape".to_string())),
        "backspace" => Some((0x08, "Backspace".to_string())),
        "delete" | "del" => Some((0x2E, "Delete".to_string())),
        "insert" | "ins" => Some((0x2D, "Insert".to_string())),
        "home" => Some((0x24, "Home".to_string())),
        "end" => Some((0x23, "End".to_string())),
        "pageup" | "pgup" => Some((0x21, "PageUp".to_string())),
        "pagedown" | "pgdn" => Some((0x22, "PageDown".to_string())),
        "up" | "arrowup" => Some((0x26, "Up".to_string())),
        "down" | "arrowdown" => Some((0x28, "Down".to_string())),
        "left" | "arrowleft" => Some((0x25, "Left".to_string())),
        "right" | "arrowright" => Some((0x27, "Right".to_string())),
        _ => None,
    }
}

/// Parses a human-readable shortcut string (e.g. `"Win+Alt+M"`, `"Ctrl+Shift+C"`)
/// into Win32 `RegisterHotKey` modifier flags, virtual-key code, and canonical string.
pub fn parse_hotkey(input: &str) -> Result<ParsedHotkey, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Shortcut cannot be empty.".to_string());
    }

    let mut modifiers: u32 = 0;
    let mut key: Option<(u32, String)> = None;

    for raw_part in trimmed.split('+') {
        let part = raw_part.trim();
        if part.is_empty() {
            return Err(format!("Invalid shortcut syntax: '{}'.", trimmed));
        }
        let lower = part.to_ascii_lowercase();
        match lower.as_str() {
            "win" | "windows" | "meta" | "super" | "cmd" => {
                modifiers |= MOD_WIN;
            }
            "ctrl" | "control" => {
                modifiers |= MOD_CONTROL;
            }
            "alt" | "option" => {
                modifiers |= MOD_ALT;
            }
            "shift" => {
                modifiers |= MOD_SHIFT;
            }
            _ => {
                if key.is_some() {
                    return Err("Shortcut can only contain one primary key.".to_string());
                }
                let parsed = parse_named_key(&lower)
                    .ok_or_else(|| format!("Unsupported key '{}' in shortcut.", part))?;
                key = Some(parsed);
            }
        }
    }

    if modifiers == 0 {
        return Err(
            "Shortcut must include at least one modifier key (Win, Ctrl, Alt, or Shift)."
                .to_string(),
        );
    }

    let (vk, key_label) =
        key.ok_or_else(|| "Shortcut must include a primary key (e.g. M, C, F1).".to_string())?;

    let mut parts = Vec::with_capacity(5);
    if (modifiers & MOD_WIN) != 0 {
        parts.push("Win".to_string());
    }
    if (modifiers & MOD_CONTROL) != 0 {
        parts.push("Ctrl".to_string());
    }
    if (modifiers & MOD_ALT) != 0 {
        parts.push("Alt".to_string());
    }
    if (modifiers & MOD_SHIFT) != 0 {
        parts.push("Shift".to_string());
    }
    parts.push(key_label);

    Ok(ParsedHotkey {
        modifiers,
        vk,
        canonical: parts.join("+"),
    })
}

pub fn normalize_hotkey(input: &str) -> Result<String, String> {
    parse_hotkey(input).map(|p| p.canonical)
}

struct SharedState {
    config: HotkeyConfig,
    status: HotkeyStatus,
    generation: u64,
    applied_generation: u64,
}

pub struct GlobalHotkeyManager {
    shared: Arc<(Mutex<SharedState>, Condvar)>,
    #[cfg(windows)]
    thread_id: u32,
    #[cfg(windows)]
    join_handle: Option<std::thread::JoinHandle<()>>,
}

impl GlobalHotkeyManager {
    pub fn start(initial_config: HotkeyConfig, on_trigger: Arc<dyn Fn() + Send + Sync>) -> Self {
        let initial_status = HotkeyStatus {
            enabled: initial_config.enabled,
            shortcut: initial_config.shortcut.clone(),
            registered: false,
            error: None,
        };
        let shared = Arc::new((
            Mutex::new(SharedState {
                config: initial_config,
                status: initial_status,
                generation: 1,
                applied_generation: 0,
            }),
            Condvar::new(),
        ));

        #[cfg(windows)]
        {
            Self::start_windows(shared, on_trigger)
        }

        #[cfg(not(windows))]
        {
            let _ = on_trigger;
            {
                let (lock, cvar) = &*shared;
                let mut guard = lock.lock().unwrap();
                guard.status.registered = false;
                guard.applied_generation = guard.generation;
                cvar.notify_all();
            }
            Self { shared }
        }
    }

    pub fn status(&self) -> HotkeyStatus {
        let (lock, _) = &*self.shared;
        lock.lock().unwrap().status.clone()
    }

    pub fn update_config(&self, config: HotkeyConfig) -> HotkeyStatus {
        let target_gen = {
            let (lock, _) = &*self.shared;
            let mut guard = lock.lock().unwrap();
            guard.config = config;
            guard.generation += 1;
            guard.generation
        };

        #[cfg(windows)]
        {
            const WM_APP_RECONFIGURE: u32 = windows_sys::Win32::UI::WindowsAndMessaging::WM_APP + 1;
            if self.thread_id != 0 {
                unsafe {
                    windows_sys::Win32::UI::WindowsAndMessaging::PostThreadMessageW(
                        self.thread_id,
                        WM_APP_RECONFIGURE,
                        0,
                        0,
                    );
                }
            }

            let (lock, cvar) = &*self.shared;
            let mut guard = lock.lock().unwrap();
            let timeout = std::time::Duration::from_millis(500);
            while guard.applied_generation < target_gen {
                let (next_guard, res) = cvar.wait_timeout(guard, timeout).unwrap();
                guard = next_guard;
                if res.timed_out() {
                    break;
                }
            }
            guard.status.clone()
        }

        #[cfg(not(windows))]
        {
            let (lock, _) = &*self.shared;
            let mut guard = lock.lock().unwrap();
            let enabled = guard.config.enabled;
            let shortcut = guard.config.shortcut.clone();
            let err = if enabled {
                parse_hotkey(&shortcut).err()
            } else {
                None
            };
            guard.status = HotkeyStatus {
                enabled,
                shortcut,
                registered: false,
                error: err,
            };
            guard.applied_generation = target_gen;
            guard.status.clone()
        }
    }

    #[cfg(windows)]
    fn start_windows(
        shared: Arc<(Mutex<SharedState>, Condvar)>,
        on_trigger: Arc<dyn Fn() + Send + Sync>,
    ) -> Self {
        use std::sync::mpsc;
        use windows_sys::Win32::Foundation::GetLastError;
        use windows_sys::Win32::System::Threading::GetCurrentThreadId;
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::{RegisterHotKey, UnregisterHotKey};
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetMessageW, PeekMessageW, MSG, PM_NOREMOVE, WM_APP, WM_HOTKEY, WM_QUIT,
        };

        const HOTKEY_ID: i32 = 1;
        const WM_APP_RECONFIGURE: u32 = WM_APP + 1;

        let (tid_tx, tid_rx) = mpsc::sync_channel::<u32>(1);
        let shared_thread = Arc::clone(&shared);

        let apply_hotkey = |shared_ref: &Arc<(Mutex<SharedState>, Condvar)>| {
            let (lock, cvar) = &**shared_ref;
            let (cfg, gen_num) = {
                let guard = lock.lock().unwrap();
                (guard.config.clone(), guard.generation)
            };

            unsafe {
                let _ = UnregisterHotKey(std::ptr::null_mut(), HOTKEY_ID);
            }

            let status = if !cfg.enabled {
                HotkeyStatus {
                    enabled: false,
                    shortcut: cfg.shortcut,
                    registered: false,
                    error: None,
                }
            } else {
                match parse_hotkey(&cfg.shortcut) {
                    Ok(parsed) => {
                        let ok = unsafe {
                            RegisterHotKey(
                                std::ptr::null_mut(),
                                HOTKEY_ID,
                                parsed.modifiers | MOD_NOREPEAT,
                                parsed.vk,
                            ) != 0
                        };
                        if ok {
                            HotkeyStatus {
                                enabled: true,
                                shortcut: parsed.canonical,
                                registered: true,
                                error: None,
                            }
                        } else {
                            let err_code = unsafe { GetLastError() };
                            let msg = if err_code == 1409 {
                                "Shortcut is already in use by another application.".to_string()
                            } else {
                                format!(
                                    "Failed to register global shortcut (Win32 error {}).",
                                    err_code
                                )
                            };
                            HotkeyStatus {
                                enabled: true,
                                shortcut: parsed.canonical,
                                registered: false,
                                error: Some(msg),
                            }
                        }
                    }
                    Err(e) => HotkeyStatus {
                        enabled: true,
                        shortcut: cfg.shortcut,
                        registered: false,
                        error: Some(e),
                    },
                }
            };

            let mut guard = lock.lock().unwrap();
            guard.status = status;
            guard.applied_generation = gen_num;
            cvar.notify_all();
        };

        let join_handle = std::thread::Builder::new()
            .name("global-hotkey-listener".to_string())
            .spawn(move || unsafe {
                let mut msg: MSG = std::mem::zeroed();
                // Ensure the thread message queue exists before sending thread_id
                let _ = PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_NOREMOVE);
                let tid = GetCurrentThreadId();
                let _ = tid_tx.send(tid);

                apply_hotkey(&shared_thread);

                while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {
                    match msg.message {
                        WM_HOTKEY => {
                            if msg.wParam as i32 == HOTKEY_ID {
                                (on_trigger)();
                            }
                        }
                        WM_APP_RECONFIGURE => {
                            apply_hotkey(&shared_thread);
                        }
                        WM_QUIT => {
                            break;
                        }
                        _ => {}
                    }
                }

                let _ = UnregisterHotKey(std::ptr::null_mut(), HOTKEY_ID);
            })
            .ok();

        let thread_id = tid_rx
            .recv_timeout(std::time::Duration::from_secs(2))
            .unwrap_or(0);

        Self {
            shared,
            thread_id,
            join_handle,
        }
    }
}

#[cfg(windows)]
impl Drop for GlobalHotkeyManager {
    fn drop(&mut self) {
        if self.thread_id != 0 {
            unsafe {
                windows_sys::Win32::UI::WindowsAndMessaging::PostThreadMessageW(
                    self.thread_id,
                    windows_sys::Win32::UI::WindowsAndMessaging::WM_QUIT,
                    0,
                    0,
                );
            }
        }
        if let Some(handle) = self.join_handle.take() {
            let _ = handle.join();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_default_hotkeys_for_apps() {
        let mail = HotkeyConfig::default_for_app(AppKind::Mail);
        assert!(mail.enabled);
        assert_eq!(mail.shortcut, "Win+Alt+M");

        let cal = HotkeyConfig::default_for_app(AppKind::Calendar);
        assert!(cal.enabled);
        assert_eq!(cal.shortcut, "Win+Alt+C");
    }

    #[test]
    fn test_parse_hotkey_defaults_and_normalization() {
        let mail = parse_hotkey("Win+Alt+M").unwrap();
        assert_eq!(mail.modifiers, MOD_WIN | MOD_ALT);
        assert_eq!(mail.vk, b'M' as u32);
        assert_eq!(mail.canonical, "Win+Alt+M");

        let cal = parse_hotkey("  alt + windows + c ").unwrap();
        assert_eq!(cal.modifiers, MOD_WIN | MOD_ALT);
        assert_eq!(cal.vk, b'C' as u32);
        assert_eq!(cal.canonical, "Win+Alt+C");

        let custom = parse_hotkey("control+shift+f5").unwrap();
        assert_eq!(custom.modifiers, MOD_CONTROL | MOD_SHIFT);
        assert_eq!(custom.vk, 0x74);
        assert_eq!(custom.canonical, "Ctrl+Shift+F5");

        let space = parse_hotkey("Ctrl+Alt+Space").unwrap();
        assert_eq!(space.modifiers, MOD_CONTROL | MOD_ALT);
        assert_eq!(space.vk, 0x20);
        assert_eq!(space.canonical, "Ctrl+Alt+Space");
    }

    #[test]
    fn test_parse_hotkey_rejects_invalid_inputs() {
        assert!(parse_hotkey("").is_err());
        assert!(parse_hotkey("M").is_err()); // missing modifier
        assert!(parse_hotkey("Win+Alt").is_err()); // missing primary key
        assert!(parse_hotkey("Win+Alt+M+C").is_err()); // multiple primary keys
        assert!(parse_hotkey("Win++M").is_err()); // empty segment
        assert!(parse_hotkey("Win+UnknownKey").is_err()); // unsupported key
    }

    #[test]
    fn test_global_hotkey_manager_lifecycle() {
        let mgr = GlobalHotkeyManager::start(
            HotkeyConfig {
                enabled: false,
                shortcut: "Win+Alt+M".to_string(),
            },
            Arc::new(|| {}),
        );
        let initial = mgr.status();
        assert!(!initial.enabled);
        assert_eq!(initial.shortcut, "Win+Alt+M");

        let updated = mgr.update_config(HotkeyConfig {
            enabled: true,
            shortcut: "Ctrl+Shift+F9".to_string(),
        });
        assert!(updated.enabled);
        assert_eq!(updated.shortcut, "Ctrl+Shift+F9");
    }

    #[test]
    fn test_calendar_view_target_url() {
        assert_eq!(DEFAULT_CALENDAR_TASKS_HOTKEY, "Win+Alt+T");

        // Switching from Tasks -> Calendar view preserves account index
        assert_eq!(
            calendar_view_target_url(
                Some("https://calendar.google.com/calendar/u/0/r/tasks"),
                false
            )
            .as_deref(),
            Some("https://calendar.google.com/calendar/u/0/r")
        );
        assert_eq!(
            calendar_view_target_url(
                Some("https://calendar.google.com/calendar/u/2/r/tasks"),
                false
            )
            .as_deref(),
            Some("https://calendar.google.com/calendar/u/2/r")
        );

        // Already on Calendar view -> no navigation needed
        assert_eq!(
            calendar_view_target_url(
                Some("https://calendar.google.com/calendar/u/0/r/week"),
                false
            ),
            None
        );

        // Switching from Calendar -> Tasks view preserves account index
        assert_eq!(
            calendar_view_target_url(
                Some("https://calendar.google.com/calendar/u/1/r/week"),
                true
            )
            .as_deref(),
            Some("https://calendar.google.com/calendar/u/1/r/tasks")
        );

        // Already on Tasks view -> no navigation needed
        assert_eq!(
            calendar_view_target_url(
                Some("https://calendar.google.com/calendar/u/0/r/tasks"),
                true
            ),
            None
        );

        // Auth flow must never be interrupted
        assert_eq!(
            calendar_view_target_url(Some("https://accounts.google.com/v3/signin"), true),
            None
        );

        // Unknown / empty URL falls back to u/0 target
        assert_eq!(
            calendar_view_target_url(None, false).as_deref(),
            Some("https://calendar.google.com/calendar/u/0/r")
        );
        assert_eq!(
            calendar_view_target_url(None, true).as_deref(),
            Some("https://calendar.google.com/calendar/u/0/r/tasks")
        );
    }
}
