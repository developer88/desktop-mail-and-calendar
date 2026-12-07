use desktop_apps_core::{
    host::{run_desktop_app, AppAssets},
    DesktopAppConfig,
};

pub fn run() {
    let config = DesktopAppConfig::for_mail();
    let assets = AppAssets {
        icon_512_png: include_bytes!("../icons/512x512.png"),
        icon_ico: include_bytes!("../icons/icon.ico"),
        calendar_blank_256_png: None,
        calendar_blank_512_png: None,
    };
    run_desktop_app(config, assets, tauri::generate_context!());
}
