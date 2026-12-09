use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{WebviewWindow, window::Color};

pub struct StartupState {
    active: AtomicBool,
}

impl Default for StartupState {
    fn default() -> Self {
        Self {
            active: AtomicBool::new(true),
        }
    }
}

fn shell_color(theme: tauri::Theme) -> Color {
    match theme {
        tauri::Theme::Dark => Color(24, 24, 27, 255),
        _ => Color(244, 244, 245, 255),
    }
}

#[cfg(target_os = "macos")]
fn set_window_buttons_hidden(window: &WebviewWindow, hidden: bool) -> tauri::Result<()> {
    window.with_webview(move |platform| {
        use objc2_app_kit::NSWindowButton;
        // SAFETY: this callback runs on the UI thread with a live native handle.
        let native = unsafe { &*platform.ns_window().cast::<objc2_app_kit::NSWindow>() };
        for kind in [
            NSWindowButton::CloseButton,
            NSWindowButton::MiniaturizeButton,
            NSWindowButton::ZoomButton,
        ] {
            if let Some(button) = native.standardWindowButton(kind) {
                button.setHidden(hidden);
            }
        }
    })
}

fn set_startup_chrome(window: &WebviewWindow, hidden: bool) -> tauri::Result<()> {
    window.set_shadow(!hidden)?;
    #[cfg(target_os = "macos")]
    set_window_buttons_hidden(window, hidden)?;
    #[cfg(not(target_os = "macos"))]
    window.set_decorations(!hidden)?;
    Ok(())
}

#[tauri::command]
pub fn prepare_startup(
    window: WebviewWindow,
    state: tauri::State<'_, StartupState>,
) -> Result<bool, String> {
    let active = state.active.load(Ordering::SeqCst);
    if active {
        window
            .set_background_color(Some(Color(0, 0, 0, 0)))
            .map_err(|error| error.to_string())?;
        set_startup_chrome(&window, true).map_err(|error| error.to_string())?;
    }
    window.show().map_err(|error| error.to_string())?;
    Ok(active)
}

pub fn complete_startup(window: &WebviewWindow, state: &StartupState) -> tauri::Result<()> {
    if !state.active.load(Ordering::SeqCst) {
        return Ok(());
    }
    state.active.store(false, Ordering::SeqCst);
    let result = (|| {
        window.set_background_color(Some(shell_color(
            window.theme().unwrap_or(tauri::Theme::Light),
        )))?;
        set_startup_chrome(window, false)?;
        window.show()
    })();
    if result.is_err() {
        state.active.store(true, Ordering::SeqCst);
    }
    result
}

#[tauri::command]
pub fn finish_startup(
    window: WebviewWindow,
    state: tauri::State<'_, StartupState>,
) -> Result<(), String> {
    complete_startup(&window, &state).map_err(|error| error.to_string())
}

#[cfg(target_os = "macos")]
use objc2_foundation::NSRect;
#[cfg(target_os = "macos")]
use std::sync::{Arc, Mutex};

#[cfg(target_os = "macos")]
pub type ZoomState = Arc<Mutex<Option<NSRect>>>;
#[cfg(not(target_os = "macos"))]
#[derive(Default)]
pub struct ZoomState;

pub fn initialize(window: &WebviewWindow, state: &ZoomState) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    {
        let state = Arc::clone(state);
        window.with_webview(move |platform| {
            // Tauri executes this closure on the UI thread and owns the native window.
            let native = unsafe { &*platform.ns_window().cast::<objc2_app_kit::NSWindow>() };
            *state.lock().unwrap() = Some(native.frame());
        })?;
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (window, state);
    Ok(())
}

#[tauri::command]
pub fn set_window_theme(
    window: WebviewWindow,
    theme: tauri::Theme,
    startup: tauri::State<'_, StartupState>,
) -> Result<(), String> {
    // Match the app shell, including the native surface exposed during a resize.
    let color = if startup.active.load(Ordering::SeqCst) {
        Color(0, 0, 0, 0)
    } else {
        shell_color(theme)
    };
    window
        .set_theme(Some(theme))
        .map_err(|error| error.to_string())?;
    window
        .set_background_color(Some(color))
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub fn toggle_window_zoom(
    window: WebviewWindow,
    state: tauri::State<'_, ZoomState>,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSAnimatablePropertyContainer, NSAnimationContext, NSWindowStyleMask};

        let state = Arc::clone(state.inner());
        window
            .with_webview(move |platform| {
                // SAFETY: the platform handle is valid inside this UI-thread callback.
                let native = unsafe { &*platform.ns_window().cast::<objc2_app_kit::NSWindow>() };
                if native.styleMask().contains(NSWindowStyleMask::FullScreen) {
                    return;
                }
                let Some(screen) = native.screen() else {
                    return;
                };
                let current = native.frame();
                let work_area = screen.visibleFrame();
                let target = {
                    let mut restore = state.lock().unwrap();
                    if fills_work_area(current, work_area) {
                        restore.take().unwrap_or(current)
                    } else {
                        *restore = Some(current);
                        work_area
                    }
                };

                // AppKit's synchronous `zoom` freezes WKWebView's intermediate layout.
                // Match the strategy in https://github.com/tauri-apps/tao/pull/1207.
                // Drop our state lock before AppKit emits resize callbacks.
                NSAnimationContext::beginGrouping();
                let context = NSAnimationContext::currentContext();
                context.setDuration(native.animationResizeTime(target));
                context.setAllowsImplicitAnimation(true);
                native.animator().setFrame_display(target, true);
                NSAnimationContext::endGrouping();
            })
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = state;
        if window.is_maximized().map_err(|error| error.to_string())? {
            window.unmaximize()
        } else {
            window.maximize()
        }
        .map_err(|error| error.to_string())
    }
}

#[tauri::command]
pub fn set_window_controls_hidden(window: WebviewWindow, hidden: bool) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    set_window_buttons_hidden(&window, hidden).map_err(|error| error.to_string())?;
    #[cfg(not(target_os = "macos"))]
    let _ = (window, hidden);
    Ok(())
}

#[cfg(target_os = "macos")]
fn fills_work_area(frame: NSRect, work_area: NSRect) -> bool {
    (frame.origin.x - work_area.origin.x).abs() < 1.0
        && (frame.origin.y - work_area.origin.y).abs() < 1.0
        && (frame.size.width - work_area.size.width).abs() < 1.0
        && (frame.size.height - work_area.size.height).abs() < 1.0
}
