pub mod accounts;
pub mod aumid;
pub mod config;
pub mod host;
pub mod hotkey;
pub mod icon;
pub mod jumplist;
pub mod navigation;
pub mod protocol;
pub mod scripts;
pub mod theme;
pub mod toast;
pub mod updater;

pub use aumid::{register_aumid, register_aumid_with_icons};
pub use config::{AppKind, DesktopAppConfig};
pub use jumplist::{
    delete_jump_list, get_calendar_jumplist_tasks, get_mail_jumplist_tasks, register_jump_list,
    JumpListTask,
};
pub use navigation::{
    classify_url, extract_redirect_target, get_external_browser_target, is_google_host,
    is_overlay_subview_url, is_standalone_subview_url, should_open_in_external_browser,
    validate_external_url, UrlCategory,
};
pub use protocol::{
    calendar_import_export_url, parse_ics_content, parse_mailto_url,
    register_calendar_protocol_handlers, register_mail_protocol_handlers,
    resolve_calendar_target_url, resolve_launch_target_from_args, resolve_mail_target_url,
    to_calendar_event_url, to_calendar_subscribe_url, to_gmail_compose_url, to_mail_compose_url,
    IcsEventData, MailtoData,
};
pub use theme::{
    apply_window_backdrop_win32, apply_window_rounded_corners_win32, generate_accent_css,
    get_windows_accent_color, set_window_enabled_win32, AccentColor, WindowBackdrop,
};
