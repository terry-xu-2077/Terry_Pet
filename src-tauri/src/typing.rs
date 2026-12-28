use crate::{ScreenPoint, WindowBounds};
use serde::Serialize;
use std::{
    collections::VecDeque,
    sync::Mutex,
    time::{Duration, Instant},
};

const TYPING_GAP: Duration = Duration::from_millis(950);

// Keep an established session through a short thinking pause, without inventing keystrokes.
const RESUME_GAP: Duration = Duration::from_secs(4);
const WARMUP: Duration = Duration::from_millis(500);

#[derive(Default)]
struct Cadence {
    started: Option<Instant>,
    recent: VecDeque<Instant>,
    confirmed: bool,
}

impl Cadence {
    fn tap(&mut self, time: Instant) {
        let gap = if self.confirmed { RESUME_GAP } else { WARMUP };
        if self.recent.back().is_none_or(|last| time.duration_since(*last) > gap) {
            self.started = Some(time);
            self.recent.clear();
            self.confirmed = false;
        }
        self.recent.push_back(time);
        while self
            .recent
            .front()
            .is_some_and(|first| time.duration_since(*first) > Duration::from_secs(2))
        {
            self.recent.pop_front();
        }
    }

    fn rate(&mut self, now: Instant) -> f32 {
        let Some(last) = self.recent.back() else {
            return 0.0;
        };
        let silence = now.duration_since(*last);
        if !self.confirmed {
            self.confirmed = self.recent.len() >= 2
                && silence < WARMUP
                && self.started.is_some_and(|start| now.duration_since(start) >= WARMUP);
        }
        if !self.confirmed || silence > TYPING_GAP {
            return 0.0;
        }
        self.recent
            .iter()
            .filter(|time| now.duration_since(**time) <= Duration::from_secs(1))
            .count() as f32
    }
}

static CADENCE: Mutex<Cadence> = Mutex::new(Cadence {
    started: None,
    recent: VecDeque::new(),
    confirmed: false,
});

pub fn rate() -> f32 {
    CADENCE.lock().map_or(0.0, |mut data| data.rate(Instant::now()))
}

pub fn active() -> bool {
    CADENCE.lock().is_ok_and(|data| {
        data.recent
            .back()
            .is_some_and(|last| last.elapsed() <= TYPING_GAP)
    })
}

#[derive(Clone, Copy, Serialize)]
pub struct MouseClick {
    pub serial: u32,
    pub x: i32,
    pub y: i32,
}

#[derive(Clone, Copy, Serialize)]
pub struct TextInput {
    pub bounds: Option<WindowBounds>,
    pub caret: Option<ScreenPoint>,
}

static CLICK: Mutex<Option<MouseClick>> = Mutex::new(None);

pub fn mouse_click() -> Option<MouseClick> {
    *CLICK.lock().ok()?
}

#[cfg(windows)]
static TEXT_INPUT: Mutex<Option<(isize, Instant, TextInput)>> = Mutex::new(None);

#[cfg(windows)]
pub fn text_input() -> Option<TextInput> {
    use windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow;
    let foreground = unsafe { GetForegroundWindow() }.0 as isize;
    TEXT_INPUT.lock().ok()?.and_then(|(window, when, field)| {
        (window == foreground && when.elapsed() < Duration::from_millis(600)).then_some(field)
    })
}

#[cfg(not(windows))]
pub fn text_input() -> Option<TextInput> {
    None
}

#[cfg(windows)]
fn focused_text(
    automation: &windows::Win32::UI::Accessibility::IUIAutomation,
) -> Option<TextInput> {
    use windows::{
        Win32::{
            System::Ole::{
                SafeArrayDestroy, SafeArrayGetElement, SafeArrayGetLBound, SafeArrayGetUBound,
            },
            UI::Accessibility::{
                IUIAutomationTextPattern2, TextUnit_Character, UIA_EditControlTypeId,
                UIA_TextPattern2Id,
            },
        },
        core::BOOL,
    };
    unsafe {
        let element = automation.GetFocusedElement().ok()?;
        if element.CurrentProcessId().ok()? as u32 == std::process::id() {
            return None;
        }
        let bounds = if element.CurrentControlType().ok()? == UIA_EditControlTypeId {
            let rect = element.CurrentBoundingRectangle().ok()?;
            (rect.right > rect.left && rect.bottom > rect.top).then_some(WindowBounds {
                left: rect.left,
                top: rect.top,
                right: rect.right,
                bottom: rect.bottom,
            })
        } else {
            None
        };
        let caret = (|| {
            let pattern = element
                .GetCurrentPatternAs::<IUIAutomationTextPattern2>(UIA_TextPattern2Id)
                .ok()?;
            let mut active = BOOL::default();
            let range = pattern.GetCaretRange(&mut active).ok()?;
            if !active.as_bool() {
                return None;
            }
            range.ExpandToEnclosingUnit(TextUnit_Character).ok()?;
            let array = range.GetBoundingRectangles().ok()?;
            if array.is_null() {
                return None;
            }
            let coords = (|| {
                let first = SafeArrayGetLBound(array, 1).ok()?;
                let last = SafeArrayGetUBound(array, 1).ok()?;
                if last - first < 3 {
                    return None;
                }
                let mut values = [0.0_f64; 4];
                for (i, value) in values.iter_mut().enumerate() {
                    SafeArrayGetElement(array, &(first + i as i32), (value as *mut f64).cast())
                        .ok()?;
                }
                values.iter().all(|v| v.is_finite()).then_some(values)
            })();
            let _ = SafeArrayDestroy(array);
            let [x, y, _, height] = coords?;
            Some(ScreenPoint {
                x: x.round() as i32,
                y: (y + height / 2.).round() as i32,
            })
        })();
        (bounds.is_some() || caret.is_some()).then_some(TextInput { bounds, caret })
    }
}

#[cfg(windows)]
fn cache_focused_text() {
    use windows::Win32::{
        System::Com::{
            CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx,
            CoUninitialize,
        },
        UI::{
            Accessibility::{CUIAutomation, IUIAutomation},
            WindowsAndMessaging::GetForegroundWindow,
        },
    };
    // Accessibility providers run in other processes and may block. Keep them off the render and input threads.
    unsafe {
        if CoInitializeEx(None, COINIT_MULTITHREADED).is_err() {
            return;
        }
        let Ok(automation) =
            CoCreateInstance::<_, IUIAutomation>(&CUIAutomation, None, CLSCTX_INPROC_SERVER)
        else {
            CoUninitialize();
            return;
        };
        loop {
            if active() {
                let window = GetForegroundWindow();
                let input = focused_text(&automation);
                if let Ok(mut stored) = TEXT_INPUT.lock() {
                    *stored = input
                        .filter(|_| window == GetForegroundWindow())
                        .map(|field| (window.0 as isize, Instant::now(), field));
                }
            }
            std::thread::sleep(Duration::from_millis(140));
        }
    }
}

#[cfg(windows)]
pub fn install(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    use windows::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
        UI::{
            Input::{
                GetRawInputData, HRAWINPUT, RAWINPUT, RAWINPUTDEVICE, RAWINPUTHEADER, RID_INPUT,
                RIDEV_INPUTSINK, RIM_TYPEKEYBOARD, RIM_TYPEMOUSE, RegisterRawInputDevices,
            },
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{
                GetCursorPos, RI_KEY_BREAK, RI_MOUSE_LEFT_BUTTON_DOWN, WM_INPUT,
            },
        },
    };

    unsafe extern "system" fn on_input(
        hwnd: HWND,
        msg: u32,
        w: WPARAM,
        l: LPARAM,
        _: usize,
        _: usize,
    ) -> LRESULT {
        if msg == WM_INPUT {
            let mut raw = RAWINPUT::default();
            let mut size = size_of::<RAWINPUT>() as u32;
            let read = unsafe {
                GetRawInputData(
                    HRAWINPUT(l.0 as _),
                    RID_INPUT,
                    Some((&mut raw as *mut RAWINPUT).cast()),
                    &mut size,
                    size_of::<RAWINPUTHEADER>() as u32,
                )
            };
            if read != u32::MAX {
                // Read only timing and transition flags. Never retain key codes or input text.
                if raw.header.dwType == RIM_TYPEKEYBOARD.0
                    && u32::from(unsafe { raw.data.keyboard.Flags }) & RI_KEY_BREAK != 0
                {
                    if let Ok(mut data) = CADENCE.lock() {
                        data.tap(Instant::now());
                    }
                } else if raw.header.dwType == RIM_TYPEMOUSE.0
                    && u32::from(unsafe { raw.data.mouse.Anonymous.Anonymous.usButtonFlags })
                        & RI_MOUSE_LEFT_BUTTON_DOWN
                        != 0
                {
                    let mut position = POINT::default();
                    if unsafe { GetCursorPos(&mut position) }.is_ok() {
                        if let Ok(mut click) = CLICK.lock() {
                            let serial = click.map_or(1, |last| last.serial.wrapping_add(1));
                            *click = Some(MouseClick {
                                serial,
                                x: position.x,
                                y: position.y,
                            });
                        }
                    }
                }
            }
        }
        unsafe { DefSubclassProc(hwnd, msg, w, l) }
    }

    let hwnd = window.hwnd()?;
    unsafe { SetWindowSubclass(hwnd, Some(on_input), 1, 0) }
        .ok()
        .map_err(std::io::Error::other)?;
    let keyboard = RAWINPUTDEVICE {
        usUsagePage: 1,
        usUsage: 6,
        dwFlags: RIDEV_INPUTSINK,
        hwndTarget: hwnd,
    };
    let mouse = RAWINPUTDEVICE {
        usUsage: 2,
        ..keyboard
    };
    unsafe { RegisterRawInputDevices(&[keyboard, mouse], size_of::<RAWINPUTDEVICE>() as u32) }
        .map_err(std::io::Error::other)?;
    std::thread::spawn(cache_focused_text);
    Ok(())
}

#[cfg(not(windows))]
pub fn install(_: &tauri::WebviewWindow) -> tauri::Result<()> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn typing_triggers_at_half_a_second_of_continuous_input() {
        let mut data = Cadence::default();
        let start = Instant::now();
        let at = |ms| start + Duration::from_millis(ms);
        data.tap(at(0));
        assert_eq!(data.rate(at(500)), 0.0);
        for ms in [600, 750, 900, 1050] {
            data.tap(at(ms));
        }
        assert_eq!(data.rate(at(1099)), 0.0);
        assert_eq!(data.rate(at(1100)), 4.0);
        assert_eq!(data.rate(at(2001)), 0.0);
        data.tap(at(4000));
        assert_eq!(data.rate(at(4100)), 1.0);
        data.tap(at(8001));
        assert_eq!(data.rate(at(8501)), 0.0);
    }
}
