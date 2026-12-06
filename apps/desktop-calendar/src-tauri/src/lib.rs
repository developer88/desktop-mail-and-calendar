use desktop_apps_core::{
    host::{run_desktop_app, AppAssets},
    DesktopAppConfig,
};

pub fn run() {
    let config = DesktopAppConfig::for_calendar();
    let assets = AppAssets {
        icon_512_png: include_bytes!("../icons/512x512.png"),
        icon_ico: include_bytes!("../icons/icon.ico"),
        calendar_blank_256_png: Some(include_bytes!("../icons/blank_256.png")),
        calendar_blank_512_png: Some(include_bytes!("../icons/blank_512.png")),
    };
    run_desktop_app(config, assets, tauri::generate_context!());
}

#[cfg(test)]
mod tests {
    #[test]
    fn test_calendar_blank_image_and_date_render() {
        let base_bytes = include_bytes!("../icons/blank_512.png");
        let base_img = tauri::image::Image::from_bytes(base_bytes);
        assert!(
            base_img.is_ok(),
            "blank_512.png must be decoded by tauri::image::Image"
        );
        let img = base_img.unwrap();
        assert_eq!(img.width(), 512);
        assert_eq!(img.height(), 512);
        #[cfg(target_os = "windows")]
        unsafe {
            let rendered =
                desktop_apps_core::icon::windows::render_calendar_date_rgba(img.rgba(), 15);
            assert!(rendered.is_some());
            let rgba = rendered.unwrap();
            assert_eq!(rgba.len(), 512 * 512 * 4);
            let hicon = desktop_apps_core::icon::windows::create_hicon_from_rgba(&rgba, 512, 512);
            assert_ne!(hicon, 0);
        }
    }
}
