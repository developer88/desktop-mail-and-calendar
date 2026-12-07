fn main() {
    println!("cargo:rerun-if-changed=../../shared/scripts/cmd-bus.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/svg-icons.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/update-checker.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/settings-dialog.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/welcome-splash.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/shell-titlebar.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/unread-observer.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/calendar-date-observer.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/navigation-interceptor.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/notification-bridge.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/account-observer.js");
    println!("cargo:rerun-if-changed=../../shared/scripts/menu.js");
    println!("cargo:rerun-if-changed=../../shared/styles/shell.css");
    println!("cargo:rerun-if-changed=../../shared/styles/win11-theme.css");
}
