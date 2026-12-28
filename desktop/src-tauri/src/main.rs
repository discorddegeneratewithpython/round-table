#![windows_subsystem = "windows"]

use std::time::Duration;
use tauri::{webview::NewWindowResponse, webview::PageLoadEvent, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_window_state::StateFlags;

const HOME: &str = "https://roundtabledebate.com/app";

fn ours(url: &tauri::Url) -> bool {
    !matches!(url.scheme(), "http" | "https" | "mailto")
        || matches!(url.host_str(), Some("roundtabledebate.com") | Some("tauri.localhost"))
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::all() & !StateFlags::VISIBLE)
                .build(),
        )
        .setup(|app| {
            let builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(HOME.parse()?))
                .title("Round Table")
                .inner_size(1200.0, 800.0)
                .min_inner_size(420.0, 520.0)
                .center()
                // Stay hidden until the page is drawn, so there is no white flash.
                .visible(false)
                // The drive drags flows into folders; Tauri's file drop handler would swallow that.
                .disable_drag_drop_handler()
                .initialization_script(include_str!("native.js"))
                .on_navigation(|url| {
                    if ours(url) {
                        return true;
                    }
                    let _ = open::that_detached(url.as_str());
                    false
                })
                .on_new_window(|url, _| {
                    if ours(&url) {
                        return NewWindowResponse::Allow;
                    }
                    let _ = open::that_detached(url.as_str());
                    NewWindowResponse::Deny
                })
                .on_page_load(|window, payload| {
                    if payload.event() == PageLoadEvent::Finished {
                        let _ = window.show();
                    }
                })
                // The Mac webview only saves files when something accepts the download.
                .on_download(|_, _| true);
            // Only the automated test build sets this, so the released app never opens a debug port.
            #[cfg(windows)]
            let builder = match option_env!("ROUND_TABLE_TEST_PORT") {
                Some(port) => builder.additional_browser_args(&format!(
                    "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --remote-debugging-port={port}"
                )),
                None => builder,
            };
            let window = builder.build()?;
            // If the page never finishes loading, show the window anyway.
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_secs(5));
                let _ = window.show();
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Round Table could not start");
}
