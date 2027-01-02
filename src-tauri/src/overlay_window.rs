use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, SetWindowSubclass},
        WindowsAndMessaging::{
            GWL_EXSTYLE, GetWindowLongW, STYLESTRUCT, SetWindowLongW, WM_STYLECHANGING,
            WS_EX_APPWINDOW, WS_EX_TOOLWINDOW,
        },
    },
};

// Chromium excludes tool windows from native occlusion tracking even when they
// accept clicks. Tao rewrites the entire extended style when hit testing changes.
fn tool_style(style: u32) -> u32 {
    (style | WS_EX_TOOLWINDOW.0) & !WS_EX_APPWINDOW.0
}

unsafe extern "system" fn preserve_style(
    hwnd: HWND,
    msg: u32,
    w: WPARAM,
    l: LPARAM,
    _: usize,
    _: usize,
) -> LRESULT {
    if msg == WM_STYLECHANGING && w.0 as i32 == GWL_EXSTYLE.0 && l.0 != 0 {
        // WM_STYLECHANGING supplies a writable STYLESTRUCT for this message.
        let style = unsafe { &mut *(l.0 as *mut STYLESTRUCT) };
        style.styleNew = tool_style(style.styleNew);
    }
    unsafe { DefSubclassProc(hwnd, msg, w, l) }
}

pub fn install(hwnd: HWND) -> std::io::Result<()> {
    unsafe {
        SetWindowSubclass(hwnd, Some(preserve_style), 2, 0)
            .ok()
            .map_err(std::io::Error::other)?;
        let style = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
        SetWindowLongW(hwnd, GWL_EXSTYLE, tool_style(style) as i32);
        if GetWindowLongW(hwnd, GWL_EXSTYLE) as u32 & WS_EX_TOOLWINDOW.0 == 0 {
            return Err(std::io::Error::other(
                "Cannot set overlay tool window style",
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use windows::{
        Win32::UI::WindowsAndMessaging::{
            CreateWindowExW, DestroyWindow, WS_EX_LAYERED, WS_EX_TRANSPARENT, WS_POPUP,
        },
        core::w,
    };

    #[test]
    fn overlay_stays_a_tool_window_when_click_through_changes() {
        unsafe {
            let hwnd = CreateWindowExW(
                WS_EX_APPWINDOW,
                w!("STATIC"),
                None,
                WS_POPUP,
                0,
                0,
                1,
                1,
                None,
                None,
                None,
                None,
            )
            .unwrap();
            install(hwnd).unwrap();
            let pass = WS_EX_TRANSPARENT | WS_EX_LAYERED;
            for flags in [pass, WS_EX_APPWINDOW, pass] {
                SetWindowLongW(hwnd, GWL_EXSTYLE, flags.0 as i32);
                let current = GetWindowLongW(hwnd, GWL_EXSTYLE) as u32;
                assert_ne!(current & WS_EX_TOOLWINDOW.0, 0);
                assert_eq!(current & WS_EX_APPWINDOW.0, 0);
                assert_eq!(current & pass.0, flags.0 & pass.0);
            }
            DestroyWindow(hwnd).unwrap();
        }
    }
}
