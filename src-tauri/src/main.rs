#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod config;
mod media;
#[cfg(windows)]
mod overlay_window;
mod screen_capture;
mod screen_circle;
mod screen_density;
mod typing;

use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicBool, AtomicUsize, Ordering},
};
use std::time::{Duration, Instant};
use tauri::{
    Emitter, Manager, PhysicalPosition, PhysicalSize, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder,
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
};

#[derive(Default)]
struct DesktopState {
    ready: AtomicBool,
    paused: AtomicBool,
    mouse_windows: Mutex<BTreeMap<String, bool>>,
    yarn_input: Mutex<YarnInput>,
    yarn_motion: Mutex<Option<YarnFrame>>,
    peers: Mutex<BTreeMap<String, PetPoint>>,
    pet_order: Mutex<Vec<String>>,
    screen_prop_owner: Mutex<Option<ScreenPropPlacement>>,
    screen_scan_busy: AtomicBool,
    settings_open: Mutex<()>,
    selected_slot: AtomicUsize,
    single_webview: bool,
    overlay_layout: Mutex<Option<OverlayLayout>>,
}

#[derive(Clone, Deserialize, Serialize)]
struct EventRole {
    pet_id: String,
    species: String,
    x: f64,
    y: f64,
    yaw: f64,
    scale: f64,
}

#[derive(Clone, Deserialize, Serialize)]
struct EventBall {
    id: String,
    x: f64,
    y: f64,
}

#[derive(Clone, Deserialize, Serialize)]
struct RoutePoint {
    x: f64,
    y: f64,
}

#[derive(Clone, Deserialize, Serialize)]
struct Ride {
    kind: String,
    path: Vec<RoutePoint>,
    laps: u32,
    seconds: f64,
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct VisitStation {
    id: String,
    x: f64,
    y: f64,
    scale: f64,
    arrive: f64,
    side: f64,
    target_x: f64,
    target_y: f64,
    approach: Option<Vec<RoutePoint>>,
    exit: Option<RoutePoint>,
    ride: Option<Ride>,
}

#[derive(Clone, Deserialize, Serialize)]
struct PetEvent {
    station: Option<VisitStation>,
    spit_at: Option<f64>,
    escape_scale: Option<f64>,
    id: String,
    t: f64,
    cast: Vec<EventRole>,
    ball: Option<EventBall>,
}

#[derive(Clone, Deserialize, Serialize)]
struct PawContact {
    serial: u32,
    yaw: f64,
    turns: u8,
}

#[derive(Clone, Deserialize, Serialize)]
struct GreetingFire {
    contact: Option<serde_json::Value>,
    burst: f64,
    x: f64,
    y: f64,
    yaw: f64,
    reach: f64,
    width: f64,
}

#[derive(Clone, Deserialize, Serialize)]
struct PetPoint {
    request_spit: Option<bool>,
    hidden: Option<bool>,
    rolling: Option<bool>,
    fleeing_from: Option<String>,
    swat: Option<PawContact>,
    group_event: Option<PetEvent>,
    performing: Option<String>,
    windup: Option<String>,
    goal_ball: Option<String>,
    pet_id: Option<String>,
    species: Option<String>,
    speed: Option<f64>,
    clip: Option<String>,
    tip_x: Option<f64>,
    tip_y: Option<f64>,
    antic_target: Option<String>,
    antic_time: Option<f64>,
    antics_blocked: Option<bool>,
    pursuing: Option<String>,
    following: Option<String>,
    protected: Option<bool>,
    vocal: Option<bool>,
    x: f64,
    y: f64,
    scale: f64,
    moving: bool,
    #[serde(default)]
    running: bool,
    aerial_clear: Option<bool>,
    intercept: Option<bool>,
    airborne: bool,
    available: bool,
    greeting_to: Option<usize>,
    greeting_fire: Option<GreetingFire>,
    #[serde(default)]
    interactions: Vec<serde_json::Value>,
    approaching: Option<usize>,
    curiosity: Option<f64>,
    #[serde(default)]
    play_available: bool,
    #[serde(default)]
    yaw: f64,
    #[serde(default)]
    is_duck: bool,
    ball_reach: Option<f64>,
    #[serde(default)]
    ball_drive: f64,
    agility: Option<f64>,
    #[serde(default)]
    ball_interest: f64,
    #[serde(default)]
    want_yarn: bool,
    #[serde(default)]
    keeps_yarn: bool,
}

#[derive(Serialize)]
struct Peer {
    slot: usize,
    #[serde(flatten)]
    pet: PetPoint,
}

#[derive(Deserialize)]
struct WindowPoint {
    x: i32,
    y: i32,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
struct YarnFrame {
    x: i32,
    y: i32,
    spin: f64,
    vx: f64,
    vy: f64,
    held: bool,
    #[serde(default)]
    hidden: bool,
    play: Option<YarnPlay>,
    cue: Option<YarnCue>,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
enum BallAntic {
    CatBalance,
    DuckBalance,
    HamsterWheel,
    StickyBall,
    Skid,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
struct YarnCue {
    id: u32,
    speed: f64,
    striker: Option<usize>,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
struct YarnPlay {
    slot: usize,
    phase: YarnPhaseOfPlay,
    antic_id: Option<BallAntic>,
    start_x: Option<f64>,
    start_y: Option<f64>,
    antic_angle: Option<f64>,
    elapsed: f64,
    struck: Option<usize>,
    #[serde(default)]
    strike_elapsed: f64,
    #[serde(default)]
    free_play: bool,
    seed_interest: Option<usize>,
    #[serde(default)]
    has_struck: bool,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum YarnPhaseOfPlay {
    Stunt,
    Seek,
    Lift,
    Carry,
    Drop,
    Offer,
    Swat,
    Pounce,
    Recover,
    Receive,
    Align,
}

#[derive(Serialize, Clone)]
struct YarnVisual {
    spin: f64,
    hidden: bool,
}
#[derive(Default)]
struct YarnInput {
    accepts_mouse: bool,
    dragging: bool,
    events: Vec<YarnEvent>,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
enum YarnPhase {
    Start,
    Release,
    Cancel,
}

#[derive(Serialize)]
struct YarnEvent {
    phase: YarnPhase,
    x: f64,
    y: f64,
}

#[derive(Deserialize)]
struct GrabArea {
    x: f64,
    y: f64,
    rx: f64,
    ry: f64,
}

impl GrabArea {
    fn contains(&self, point: PhysicalPosition<f64>) -> bool {
        ((point.x - self.x) / self.rx).powi(2) + ((point.y - self.y) / self.ry).powi(2) <= 1.0
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct Display {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
    work_left: i32,
    work_top: i32,
    work_right: i32,
    work_bottom: i32,
    scale: f64,
}

#[derive(Serialize)]
struct DesktopFrame {
    ready: bool,
    cursor_x: f64,
    cursor_y: f64,
    displays: Vec<Display>,
    paused: bool,
    visible: bool,
    grabbable: bool,
    configurable: bool,
    dismiss_menu: bool,
    yarn_events: Vec<YarnEvent>,
    peers: Vec<Peer>,
    typing_rate: f32,
    typing_active: bool,
    mouse_click: Option<typing::MouseClick>,
    yarn_motion: Option<YarnFrame>,
    foreground_bounds: Option<WindowBounds>,
    text_input: Option<typing::TextInput>,
    music_playing: bool,
}

#[derive(Clone, Copy, Deserialize, Serialize)]
struct WindowBounds {
    left: i32,
    top: i32,
    right: i32,
    bottom: i32,
}

#[derive(Clone, Copy, Serialize)]
struct ScreenPoint {
    x: i32,
    y: i32,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CircleRequest {
    x: f64,
    y: f64,
    scale: f64,
    max_radius: f64,
    preferred: bool,
    ignored: Option<(f64, f64, f64)>,
}

#[tauri::command]
async fn desktop_density(
    window: WebviewWindow,
    chameleons: Option<Vec<[f64; 3]>>,
) -> Result<Vec<screen_density::Density>, String> {
    let state = window.state::<DesktopState>();
    if !state.single_webview
        || window.label() != "pet"
        || state.paused.load(Ordering::Relaxed)
        || !window.is_visible().unwrap_or(false)
        || window
            .app_handle()
            .get_webview_window("settings")
            .is_some_and(|w| w.is_visible().unwrap_or(false))
    {
        return Ok(Vec::new());
    }
    let displays = desktop_displays(&window)?;
    tauri::async_runtime::spawn_blocking(move || {
        displays
            .into_iter()
            .filter_map(|display| {
                screen_density::scan(display, chameleons.as_deref().unwrap_or_default())
            })
            .collect()
    })
    .await
    .map_err(|err| err.to_string())
}

#[tauri::command]
async fn find_screen_circle(
    window: WebviewWindow,
    request: CircleRequest,
) -> Result<Option<screen_circle::ScreenCircle>, String> {
    let app = window.app_handle();
    let state = app.state::<DesktopState>();
    if !(window.label() == "pet" || window.label().starts_with("pet-slot-"))
        || state.paused.load(Ordering::Relaxed)
        || !window.is_visible().unwrap_or(false)
        || app
            .get_webview_window("settings")
            .is_some_and(|view| view.is_visible().unwrap_or(false))
    {
        return Ok(None);
    }
    if state
        .screen_prop_owner
        .lock()
        .map_err(|err| err.to_string())?
        .is_some()
    {
        return Ok(None);
    }
    let origin = PhysicalPosition::new(request.x, request.y);
    let Some(monitor) = window
        .monitor_from_point(origin.x, origin.y)
        .map_err(|err| err.to_string())?
    else {
        return Ok(None);
    };
    let area = monitor.work_area();
    let scale = request.scale.clamp(0.4, 6.);
    let max_radius = request.max_radius.clamp(9. * scale, 24. * scale);
    let size = ((if request.preferred { 540. } else { 410. }) * scale).round() as i32;
    let size = size
        .min(area.size.width as i32)
        .min(area.size.height as i32);
    let mut excluded = state
        .peers
        .lock()
        .map_err(|err| err.to_string())?
        .values()
        .map(|pet| (pet.x, pet.y - 20. * pet.scale, 48. * pet.scale))
        .collect::<Vec<_>>();
    if let Some(yarn) = *state.yarn_motion.lock().map_err(|err| err.to_string())? {
        if !yarn.hidden {
            excluded.push((
                f64::from(yarn.x),
                f64::from(yarn.y),
                21. * monitor.scale_factor(),
            ));
        }
    }
    excluded.extend(request.ignored);
    let scan = screen_circle::Scan {
        left: (origin.x.round() as i32 - size / 2).clamp(
            area.position.x,
            area.position.x + area.size.width as i32 - size,
        ),
        top: (origin.y.round() as i32 - size / 2).clamp(
            area.position.y,
            area.position.y + area.size.height as i32 - size,
        ),
        size,
        min_radius: 9. * scale,
        max_radius,
        excluded,
    };
    if state.screen_scan_busy.swap(true, Ordering::AcqRel) {
        return Ok(None);
    }
    let app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let result = screen_circle::scan_region(scan);
        app.state::<DesktopState>()
            .screen_scan_busy
            .store(false, Ordering::Release);
        result
    })
    .await
    .map_err(|err| err.to_string())
}

#[derive(Clone, Deserialize, Serialize)]
struct ScreenPropVisual {
    x: f64,
    y: f64,
    radius: f64,
    angle: f64,
    lift: f64,
    opacity: f64,
    health: u8,
    max_health: u8,
    break_progress: Option<f64>,
    texture: Option<String>,
    texture_size: Option<usize>,
}

struct ScreenPropPlacement {
    label: String,
    origin: [i32; 2],
}

#[derive(Clone, Serialize)]
struct ScreenPropEvent {
    #[serde(flatten)]
    visual: ScreenPropVisual,
    origin: [i32; 2],
}

#[tauri::command]
fn paint_screen_prop(
    window: WebviewWindow,
    visual: Option<ScreenPropVisual>,
) -> Result<bool, String> {
    let app = window.app_handle();
    let state = app.state::<DesktopState>();
    let view = app
        .get_webview_window("screen-prop")
        .ok_or_else(|| "No screen prop window".to_string())?;
    let mut owner = state
        .screen_prop_owner
        .lock()
        .map_err(|err| err.to_string())?;
    if owner
        .as_ref()
        .is_some_and(|placement| placement.label != window.label())
    {
        return Ok(false);
    }
    let Some(visual) = visual else {
        if owner.is_some() {
            *owner = None;
            view.hide().map_err(|err| err.to_string())?;
        }
        return Ok(true);
    };
    if owner.is_none() {
        let valid = visual.texture_size.is_some_and(|side| {
            (16..=screen_circle::MAX_TEXTURE_SIZE).contains(&side)
                && visual
                    .texture
                    .as_ref()
                    .is_some_and(|pixels| pixels.len() == side * side * 4)
        });
        if !valid {
            return Ok(false);
        }
    }
    if !window.is_visible().unwrap_or(false) || state.paused.load(Ordering::Relaxed) {
        return Ok(false);
    }
    let pet = app
        .get_webview_window("pet")
        .ok_or_else(|| "No primary pet window".to_string())?;
    let opening = owner.is_none();
    if opening {
        let Some(monitor) = window
            .monitor_from_point(visual.x, visual.y)
            .map_err(|err| err.to_string())?
        else {
            return Ok(false);
        };
        // Keep the translucent window still for the lifetime of the toy. Moving it separately
        // from the WebView frame can present the previous drawing at the new screen position.
        let position = *monitor.position();
        let size = monitor.size();
        view.set_position(position)
            .and_then(|_| view.set_size(PhysicalSize::new(size.width, overlay_height(size.height))))
            .map_err(|err| err.to_string())?;
        *owner = Some(ScreenPropPlacement {
            label: window.label().to_owned(),
            origin: [position.x, position.y],
        });
    }
    let origin = owner.as_ref().unwrap().origin;
    app.emit_to(
        "screen-prop",
        "desk-screen-prop",
        ScreenPropEvent { visual, origin },
    )
    .and_then(|_| {
        if opening {
            view.show().and_then(|_| place_yarn(&pet, &view, None))
        } else {
            Ok(())
        }
    })
    .map_err(|err| err.to_string())?;
    Ok(true)
}

#[cfg(windows)]
fn typing_caret() -> Option<ScreenPoint> {
    use windows::Win32::{
        Foundation::POINT,
        Graphics::Gdi::ClientToScreen,
        UI::WindowsAndMessaging::{GUITHREADINFO, GetGUIThreadInfo},
    };
    let mut info = GUITHREADINFO {
        cbSize: std::mem::size_of::<GUITHREADINFO>() as u32,
        ..Default::default()
    };
    unsafe {
        GetGUIThreadInfo(0, &mut info).ok()?;
        if info.hwndCaret.is_invalid() {
            return None;
        }
        let mut point = POINT {
            x: info.rcCaret.left,
            y: (info.rcCaret.top + info.rcCaret.bottom) / 2,
        };
        ClientToScreen(info.hwndCaret, &mut point)
            .as_bool()
            .then_some(ScreenPoint {
                x: point.x,
                y: point.y,
            })
    }
}

#[cfg(not(windows))]
fn typing_caret() -> Option<ScreenPoint> {
    None
}

#[cfg(windows)]
fn foreground_bounds() -> Option<WindowBounds> {
    use windows::Win32::{
        Foundation::RECT,
        UI::WindowsAndMessaging::{
            GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic,
        },
    };

    unsafe {
        let handle = GetForegroundWindow();
        if handle.is_invalid() || IsIconic(handle).as_bool() {
            return None;
        }
        let mut pid = 0;
        if GetWindowThreadProcessId(handle, Some(&mut pid)) == 0 || pid == std::process::id() {
            return None;
        }
        let mut rect = RECT::default();
        GetWindowRect(handle, &mut rect).ok()?;
        (rect.right > rect.left && rect.bottom > rect.top).then_some(WindowBounds {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
        })
    }
}

#[cfg(not(windows))]
fn foreground_bounds() -> Option<WindowBounds> {
    None
}

#[cfg(windows)]
fn dismiss_menu(over_menu: bool) -> bool {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_ESCAPE, VK_LBUTTON, VK_RBUTTON,
    };

    unsafe {
        GetAsyncKeyState(i32::from(VK_ESCAPE.0)) < 0
            || (!over_menu
                && (GetAsyncKeyState(i32::from(VK_LBUTTON.0)) < 0
                    || GetAsyncKeyState(i32::from(VK_RBUTTON.0)) < 0))
    }
}

#[cfg(not(windows))]
fn dismiss_menu(_: bool) -> bool {
    false
}

fn desktop_displays(window: &WebviewWindow) -> Result<Vec<Display>, String> {
    let displays = window
        .available_monitors()
        .map_err(|err| err.to_string())?
        .into_iter()
        .map(|monitor| {
            let origin = monitor.position();
            let size = monitor.size();
            let work = monitor.work_area();
            Display {
                left: origin.x,
                top: origin.y,
                right: origin.x + size.width as i32,
                bottom: origin.y + size.height as i32,
                work_left: work.position.x,
                work_top: work.position.y,
                work_right: work.position.x + work.size.width as i32,
                work_bottom: work.position.y + work.size.height as i32,
                scale: monitor.scale_factor(),
            }
        })
        .collect();
    Ok(displays)
}

#[tauri::command]
fn desktop_frame(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    position: Option<WindowPoint>,
    grab_area: Option<GrabArea>,
    context_area: Option<GrabArea>,
    menu_bounds: Option<WindowBounds>,
    dragging: Option<bool>,
    yarn: Option<YarnFrame>,
    yarn_area: Option<GrabArea>,
    pet_point: Option<PetPoint>,
    sample_foreground: Option<bool>,
) -> Result<DesktopFrame, String> {
    let primary = window.label() == "pet";
    if let Some(point) = position {
        window
            .set_position(PhysicalPosition::new(point.x, point.y))
            .map_err(|err| err.to_string())?;
    }
    if let Some(yarn) = yarn {
        let app = window.app_handle();
        let previous = *state.yarn_motion.lock().map_err(|err| err.to_string())?;
        let yarn_window = app
            .get_webview_window("yarn")
            .ok_or_else(|| tauri::Error::WebviewNotFound.to_string())?;
        if !yarn.hidden {
            let size = yarn_window.inner_size().map_err(|err| err.to_string())?;
            place_yarn(
                &window,
                &yarn_window,
                Some(PhysicalPosition::new(
                    yarn.x - size.width as i32 / 2,
                    yarn.y - size.height as i32 / 2,
                )),
            )
            .map_err(|err| err.to_string())?;
        }
        if previous.is_none_or(|old| old.hidden != yarn.hidden || old.spin != yarn.spin) {
            app.emit_to(
                "yarn",
                "desk-yarn-visual",
                YarnVisual {
                    spin: yarn.spin,
                    hidden: yarn.hidden,
                },
            )
            .map_err(|err| err.to_string())?;
        }
        if primary {
            *state.yarn_motion.lock().map_err(|err| err.to_string())? = Some(yarn);
        }
    }
    let cursor = window.cursor_position().map_err(|err| err.to_string())?;
    let paused = state.paused.load(Ordering::Relaxed);
    let visible = window.is_visible().map_err(|err| err.to_string())?;
    let over_yarn = visible && !paused && yarn_area.is_some_and(|area| area.contains(cursor));
    let grabbable = visible && !paused && grab_area.is_some_and(|area| area.contains(cursor));
    let configurable = visible && context_area.is_some_and(|area| area.contains(cursor));
    let over_menu = visible
        && menu_bounds.as_ref().is_some_and(|bounds| {
            cursor.x >= bounds.left as f64
                && cursor.x < bounds.right as f64
                && cursor.y >= bounds.top as f64
                && cursor.y < bounds.bottom as f64
        });
    let accepts_mouse =
        configurable || grabbable || over_menu || (visible && !paused && dragging.unwrap_or(false));
    let mut mouse = state.mouse_windows.lock().map_err(|err| err.to_string())?;
    let previous = mouse.entry(window.label().to_owned()).or_default();
    if accepts_mouse != *previous {
        window
            .set_ignore_cursor_events(!accepts_mouse)
            .map_err(|err| err.to_string())?;
        *previous = accepts_mouse;
    }
    drop(mouse);
    let yarn_events = if primary {
        let mut input = state.yarn_input.lock().map_err(|err| err.to_string())?;
        if (!visible || paused) && input.dragging {
            input.dragging = false;
            input.events.push(YarnEvent {
                phase: YarnPhase::Cancel,
                x: cursor.x,
                y: cursor.y,
            });
        }
        let accept_yarn = visible && !paused && (input.dragging || (over_yarn && !accepts_mouse));
        if accept_yarn != input.accepts_mouse {
            let yarn_window = window
                .app_handle()
                .get_webview_window("yarn")
                .ok_or_else(|| tauri::Error::WebviewNotFound.to_string())?;
            yarn_window
                .set_ignore_cursor_events(!accept_yarn)
                .map_err(|err| err.to_string())?;
            input.accepts_mouse = accept_yarn;
        }
        std::mem::take(&mut input.events)
    } else {
        Vec::new()
    };
    let mut known = state.peers.lock().map_err(|err| err.to_string())?;
    if let Some(point) = pet_point {
        known.insert(window.label().to_owned(), point);
    }
    let peers = known
        .iter()
        .filter(|(label, _)| label.as_str() != window.label())
        .map(|(label, point)| Peer {
            slot: slot(label),
            pet: point.clone(),
        })
        .collect();
    if primary && visible {
        let mut order = known.iter().collect::<Vec<_>>();
        order.sort_by(|(label_a, a), (label_b, b)| {
            (b.y.round() as i32)
                .cmp(&(a.y.round() as i32))
                .then_with(|| label_a.cmp(label_b))
        });
        let order = order
            .into_iter()
            .map(|(label, _)| label.clone())
            .collect::<Vec<_>>();
        drop(known);
        let mut previous = state.pet_order.lock().map_err(|err| err.to_string())?;
        if order != *previous {
            order_pet_windows(&window, &order).map_err(|err| err.to_string())?;
            *previous = order;
        }
    }

    let displays = desktop_displays(&window)?;
    let typing_active = typing::active();
    Ok(DesktopFrame {
        ready: state.ready.load(Ordering::Relaxed),
        cursor_x: cursor.x,
        cursor_y: cursor.y,
        displays,
        paused,
        visible,
        grabbable,
        configurable,
        dismiss_menu: menu_bounds.is_some() && dismiss_menu(over_menu),
        yarn_events,
        peers,
        typing_rate: typing::rate(),
        typing_active,
        mouse_click: typing::mouse_click(),
        music_playing: media::playing(),
        yarn_motion: *state.yarn_motion.lock().map_err(|err| err.to_string())?,
        foreground_bounds: if sample_foreground.unwrap_or(false) {
            foreground_bounds()
        } else {
            None
        },
        text_input: if sample_foreground.unwrap_or(false) && typing_active {
            let focus = typing::text_input();
            let caret = focus.and_then(|field| field.caret).or_else(|| {
                let caret = typing_caret()?;
                let region = focus
                    .and_then(|field| field.bounds)
                    .or_else(foreground_bounds)?;
                (caret.x >= region.left
                    && caret.x < region.right
                    && caret.y >= region.top
                    && caret.y < region.bottom)
                    .then_some(caret)
            });
            let bounds = focus.and_then(|field| field.bounds);
            (bounds.is_some() || caret.is_some()).then_some(typing::TextInput { bounds, caret })
        } else {
            None
        },
    })
}

#[derive(Deserialize)]
struct OverlayPet {
    slot: usize,
    grab: Option<GrabArea>,
    context: Option<GrabArea>,
    point: Option<PetPoint>,
}

#[derive(Serialize)]
struct OverlayFrame {
    #[serde(flatten)]
    frame: DesktopFrame,
    overlay: WindowBounds,
    over_yarn: bool,
}

#[tauri::command]
fn render_mode(state: State<'_, DesktopState>) -> &'static str {
    if state.single_webview {
        "single"
    } else {
        "legacy"
    }
}

// Keep the native window short of fullscreen without shifting any screen coordinates.
fn overlay_height(height: u32) -> u32 {
    height.saturating_sub(1).max(1)
}

struct OverlayLayout {
    client: WindowBounds,
    displays: Vec<Display>,
    sampled_at: Instant,
}

fn overlay_layout(
    window: &WebviewWindow,
    state: &DesktopState,
) -> Result<(WindowBounds, Vec<Display>), String> {
    let mut cached = state.overlay_layout.lock().map_err(|err| err.to_string())?;
    if let Some(layout) = cached.as_ref() {
        if layout.sampled_at.elapsed() < Duration::from_secs(1) {
            return Ok((layout.client, layout.displays.clone()));
        }
    }
    let displays = desktop_displays(window)?;
    let Some(first) = displays.first() else {
        return cached
            .as_ref()
            .map(|layout| (layout.client, layout.displays.clone()))
            .ok_or_else(|| "No displays available".to_string());
    };
    let mut overlay = displays.iter().skip(1).fold(
        WindowBounds {
            left: first.left,
            top: first.top,
            right: first.right,
            bottom: first.bottom,
        },
        |bounds, d| WindowBounds {
            left: bounds.left.min(d.left),
            top: bounds.top.min(d.top),
            right: bounds.right.max(d.right),
            bottom: bounds.bottom.max(d.bottom),
        },
    );
    overlay.bottom = overlay.top + overlay_height((overlay.bottom - overlay.top) as u32) as i32;
    let outer = window.outer_position().map_err(|err| err.to_string())?;
    let size = window.outer_size().map_err(|err| err.to_string())?;
    if outer.x != overlay.left
        || outer.y != overlay.top
        || size.width as i32 != overlay.right - overlay.left
        || size.height as i32 != overlay.bottom - overlay.top
    {
        window
            .set_position(PhysicalPosition::new(overlay.left, overlay.top))
            .and_then(|_| {
                window.set_size(PhysicalSize::new(
                    (overlay.right - overlay.left) as u32,
                    (overlay.bottom - overlay.top) as u32,
                ))
            })
            .map_err(|err| err.to_string())?;
    }
    // Read the actual client origin in case Windows adjusts the window during a DPI change.
    let position = window.inner_position().map_err(|err| err.to_string())?;
    let size = window.inner_size().map_err(|err| err.to_string())?;
    let bounds = WindowBounds {
        left: position.x,
        top: position.y,
        right: position.x + size.width as i32,
        bottom: position.y + size.height as i32,
    };
    *cached = Some(OverlayLayout {
        client: bounds,
        displays: displays.clone(),
        sampled_at: Instant::now(),
    });
    Ok((bounds, displays))
}

/// One call per animation frame for the single-webview overlay: keeps the overlay aligned with the
/// whole virtual desktop, toggles click-through from every hit area and returns the shared input.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn overlay_frame(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    pets: Vec<OverlayPet>,
    yarn: Option<YarnFrame>,
    yarn_area: Option<GrabArea>,
    menu_bounds: Option<WindowBounds>,
    dragging: Option<bool>,
    sample_foreground: Option<bool>,
) -> Result<OverlayFrame, String> {
    if !state.single_webview || window.label() != "pet" {
        return Err("Invalid overlay window".into());
    }
    let (overlay, displays) = overlay_layout(&window, &state)?;
    let cursor = window.cursor_position().map_err(|err| err.to_string())?;
    let paused = state.paused.load(Ordering::Relaxed);
    let visible = window.is_visible().map_err(|err| err.to_string())?;
    let live = visible && !paused;
    let grabbable = live
        && pets
            .iter()
            .any(|pet| pet.grab.as_ref().is_some_and(|area| area.contains(cursor)));
    let configurable = visible
        && pets.iter().any(|pet| {
            pet.context
                .as_ref()
                .is_some_and(|area| area.contains(cursor))
        });
    let over_yarn = live && yarn_area.is_some_and(|area| area.contains(cursor));
    let over_menu = visible
        && menu_bounds.as_ref().is_some_and(|bounds| {
            cursor.x >= bounds.left as f64
                && cursor.x < bounds.right as f64
                && cursor.y >= bounds.top as f64
                && cursor.y < bounds.bottom as f64
        });
    let accepts_mouse =
        grabbable || configurable || over_yarn || over_menu || (live && dragging.unwrap_or(false));
    {
        let mut mouse = state.mouse_windows.lock().map_err(|err| err.to_string())?;
        let previous = mouse.entry(window.label().to_owned()).or_default();
        if accepts_mouse != *previous {
            window
                .set_ignore_cursor_events(!accepts_mouse)
                .map_err(|err| err.to_string())?;
            *previous = accepts_mouse;
        }
    }
    {
        let mut known = state.peers.lock().map_err(|err| err.to_string())?;
        known.clear();
        known.extend(pets.iter().filter_map(|pet| {
            pet.point
                .clone()
                .map(|point| (format!("slot-{}", pet.slot), point))
        }));
    }
    if let Some(yarn) = yarn {
        *state.yarn_motion.lock().map_err(|err| err.to_string())? = Some(yarn);
    }
    let typing_active = typing::active();
    let sample = sample_foreground.unwrap_or(false);
    Ok(OverlayFrame {
        frame: DesktopFrame {
            ready: state.ready.load(Ordering::Relaxed),
            cursor_x: cursor.x,
            cursor_y: cursor.y,
            displays,
            paused,
            visible,
            grabbable,
            configurable,
            dismiss_menu: menu_bounds.is_some() && dismiss_menu(over_menu),
            yarn_events: Vec::new(),
            peers: Vec::new(),
            typing_rate: typing::rate(),
            typing_active,
            mouse_click: typing::mouse_click(),
            yarn_motion: None,
            foreground_bounds: if sample { foreground_bounds() } else { None },
            text_input: if sample && typing_active {
                let focus = typing::text_input();
                let caret = focus.and_then(|field| field.caret).or_else(|| {
                    let caret = typing_caret()?;
                    let region = focus
                        .and_then(|field| field.bounds)
                        .or_else(foreground_bounds)?;
                    (caret.x >= region.left
                        && caret.x < region.right
                        && caret.y >= region.top
                        && caret.y < region.bottom)
                        .then_some(caret)
                });
                let bounds = focus.and_then(|field| field.bounds);
                (bounds.is_some() || caret.is_some()).then_some(typing::TextInput { bounds, caret })
            } else {
                None
            },
            music_playing: media::playing(),
        },
        overlay,
        over_yarn,
    })
}
#[tauri::command]
fn yarn_pointer(
    window: WebviewWindow,
    state: State<'_, DesktopState>,
    phase: YarnPhase,
) -> Result<bool, String> {
    if window.label() != "yarn" {
        return Ok(false);
    }
    let pos = window.cursor_position().map_err(|err| err.to_string())?;
    let mut input = state.yarn_input.lock().map_err(|err| err.to_string())?;
    match phase {
        YarnPhase::Start if input.accepts_mouse && !input.dragging => input.dragging = true,
        YarnPhase::Release | YarnPhase::Cancel if input.dragging => input.dragging = false,
        _ => return Ok(false),
    }
    input.events.push(YarnEvent {
        phase,
        x: pos.x,
        y: pos.y,
    });
    Ok(true)
}

#[tauri::command]
fn quit_desktop(window: WebviewWindow) -> Result<(), String> {
    let label = window.label();
    if label != "pet" && !label.starts_with("pet-slot-") {
        return Err("Invalid pet window".into());
    }
    window.app_handle().exit(0);
    Ok(())
}

#[tauri::command]
fn show_pet(window: WebviewWindow) -> Result<(), String> {
    if window.label() == "pet" {
        set_desktop_visible(&window, true)
    } else if window
        .app_handle()
        .get_webview_window("pet")
        .is_some_and(|pet| pet.is_visible().unwrap_or(false))
    {
        window.show()
    } else {
        Ok(())
    }
    .map_err(|err| err.to_string())
}

#[tauri::command]
async fn open_settings(window: WebviewWindow, slot: Option<usize>) -> Result<(), String> {
    show_settings(
        window.app_handle(),
        slot.unwrap_or_else(|| self::slot(window.label())),
    )
    .map_err(|err| err.to_string())
}

fn slot(label: &str) -> usize {
    label
        .strip_prefix("pet-slot-")
        .and_then(|value| value.parse().ok())
        .unwrap_or(0)
}

fn show_settings(app: &tauri::AppHandle, slot: usize) -> tauri::Result<()> {
    let state = app.state::<DesktopState>();
    let _open = state
        .settings_open
        .lock()
        .unwrap_or_else(|err| err.into_inner());
    state.selected_slot.store(slot, Ordering::Relaxed);
    let settings = if let Some(view) = app.get_webview_window("settings") {
        view
    } else {
        let config = app
            .config()
            .app
            .windows
            .iter()
            .find(|window| window.label == "settings")
            .ok_or(tauri::Error::WebviewNotFound)?;
        WebviewWindowBuilder::from_config(app, config)?.build()?
    };
    settings
        .show()
        .and_then(|_| settings.set_focus())
        .and_then(|_| app.emit_to("settings", "desk-settings-open", ()))
}

#[tauri::command]
fn settings_target(state: State<'_, DesktopState>) -> usize {
    state.selected_slot.load(Ordering::Relaxed)
}

#[tauri::command]
async fn sync_pets(window: WebviewWindow, count: usize) -> Result<(), String> {
    if window.app_handle().state::<DesktopState>().single_webview {
        return Ok(());
    }
    let app = window.app_handle();
    let sync = || -> tauri::Result<()> {
        let windows = app.webview_windows();
        for i in 1..count {
            let label = format!("pet-slot-{i}");
            if !windows.contains_key(&label) {
                WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
                    .title("TerryPet 桌面伙伴")
                    .inner_size(360.0, 300.0)
                    .visible(false)
                    .focused(false)
                    .focusable(false)
                    .transparent(true)
                    .always_on_top(true)
                    .decorations(false)
                    .skip_taskbar(true)
                    .resizable(false)
                    .shadow(false)
                    .build()?
                    .set_ignore_cursor_events(true)?;
            }
        }
        for (label, current) in windows {
            if !label.starts_with("pet-slot-") || slot(&label) < count {
                continue;
            }
            let _ = paint_screen_prop(current.clone(), None);
            current.destroy()?;
            let state = app.state::<DesktopState>();
            if let Ok(mut peers) = state.peers.lock() {
                peers.remove(&label);
            }
            if let Ok(mut mouse) = state.mouse_windows.lock() {
                mouse.remove(&label);
            }
        }
        Ok(())
    };
    sync().map_err(|err| err.to_string())
}

#[tauri::command]
fn settings_visible(window: WebviewWindow) -> Result<bool, String> {
    window.is_visible().map_err(|err| err.to_string())
}

#[tauri::command]
fn close_settings(window: WebviewWindow) -> Result<(), String> {
    window.destroy().map_err(|err| err.to_string())
}

fn order_pet_windows(pet: &WebviewWindow, order: &[String]) -> tauri::Result<()> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            GW_HWNDPREV, GetWindow, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
            SetWindowPos,
        };
        let app = pet.app_handle();
        let handles = order
            .iter()
            .filter_map(|label| {
                let window = app.get_webview_window(label)?;
                window
                    .is_visible()
                    .ok()?
                    .then(|| window.hwnd().ok())
                    .flatten()
            })
            .collect::<Vec<_>>();
        if let Some(&first) = handles.first() {
            let mut current = first;
            let mut top = first;
            while let Ok(previous) = unsafe { GetWindow(current, GW_HWNDPREV) } {
                if handles.contains(&previous) {
                    top = previous;
                }
                current = previous;
            }
            let mut after = unsafe { GetWindow(top, GW_HWNDPREV) }.unwrap_or(HWND_TOPMOST);
            for handle in handles {
                if unsafe { GetWindow(handle, GW_HWNDPREV) }.ok() != Some(after) {
                    unsafe {
                        SetWindowPos(
                            handle,
                            Some(after),
                            0,
                            0,
                            0,
                            0,
                            SWP_NOACTIVATE | SWP_NOMOVE | SWP_NOSIZE,
                        )
                    }
                    .map_err(std::io::Error::other)?;
                }
                after = handle;
            }
            if let Some(yarn) = app.get_webview_window("yarn") {
                place_yarn(pet, &yarn, None)?;
            }
            if let Some(prop) = app
                .get_webview_window("screen-prop")
                .filter(|view| view.is_visible().unwrap_or(false))
            {
                place_yarn(pet, &prop, None)?;
            }
        }
    }
    #[cfg(not(windows))]
    let _ = (pet, order);
    Ok(())
}

fn place_yarn(
    pet: &WebviewWindow,
    yarn: &WebviewWindow,
    position: Option<PhysicalPosition<i32>>,
) -> tauri::Result<()> {
    #[cfg(windows)]
    {
        use windows::Win32::UI::WindowsAndMessaging::{
            GW_HWNDNEXT, GetWindow, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SetWindowPos,
        };
        let (point, flags) = match position {
            Some(point) => (point, SWP_NOACTIVATE | SWP_NOSIZE),
            None => (
                PhysicalPosition::new(0, 0),
                SWP_NOACTIVATE | SWP_NOSIZE | SWP_NOMOVE,
            ),
        };
        let companions = pet
            .app_handle()
            .webview_windows()
            .into_iter()
            .filter(|(name, _)| name.starts_with("pet-slot-"))
            .filter_map(|(_, window)| window.hwnd().ok())
            .collect::<Vec<_>>();
        let mut bottom_pet = pet.hwnd()?;
        if !companions.is_empty() {
            let mut current = bottom_pet;
            while let Ok(next) = unsafe { GetWindow(current, GW_HWNDNEXT) } {
                if companions.contains(&next) {
                    bottom_pet = next;
                }
                current = next;
            }
        }
        // All pet overlays precede the yarn in the topmost band.
        unsafe {
            SetWindowPos(
                yarn.hwnd()?,
                Some(bottom_pet),
                point.x,
                point.y,
                0,
                0,
                flags,
            )
        }
        .map_err(std::io::Error::other)?;
    }
    #[cfg(not(windows))]
    if let Some(point) = position {
        yarn.set_position(point)?;
    }
    Ok(())
}

fn set_desktop_visible(pet: &WebviewWindow, visible: bool) -> tauri::Result<()> {
    let app = pet.app_handle();
    if app.state::<DesktopState>().single_webview {
        return if visible { pet.show() } else { pet.hide() };
    }
    let yarn = app
        .get_webview_window("yarn")
        .ok_or(tauri::Error::WebviewNotFound)?;
    if visible {
        yarn.show()?;
        pet.show()?;
    } else {
        if let Some(view) = pet.app_handle().get_webview_window("screen-prop") {
            view.hide()?;
        }
        if let Ok(mut owner) = pet
            .app_handle()
            .state::<DesktopState>()
            .screen_prop_owner
            .lock()
        {
            *owner = None;
        }
        pet.hide()?;
        yarn.hide()?;
    }
    for (label, companion) in pet.app_handle().webview_windows() {
        if label.starts_with("pet-slot-") {
            if visible {
                companion.show()?;
            } else {
                companion.hide()?;
            }
        }
    }
    if visible {
        if let Ok(mut order) = pet.app_handle().state::<DesktopState>().pet_order.lock() {
            order.clear();
        }
        place_yarn(pet, &yarn, None)?;
    }
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .manage(DesktopState {
            single_webview: std::env::var_os("TERRYPET_SINGLE_WEBVIEW")
                .is_none_or(|value| value != "0"),
            ..DesktopState::default()
        })
        .invoke_handler(tauri::generate_handler![
            config::open_desktop_config,
            config::write_desktop_config,
            desktop_frame,
            overlay_frame,
            render_mode,
            desktop_density,
            find_screen_circle,
            paint_screen_prop,
            yarn_pointer,
            show_pet,
            quit_desktop,
            open_settings,
            settings_visible,
            close_settings,
            settings_target,
            sync_pets
        ])
        .setup(|app| {
            app.manage(Arc::new(config::DesktopConfig::new(
                app.path().app_config_dir()?,
            )));
            let window = app.get_webview_window("pet").expect("pet window");
            window.set_ignore_cursor_events(true)?;
            #[cfg(windows)]
            if app.state::<DesktopState>().single_webview {
                overlay_window::install(window.hwnd()?)?;
            }
            typing::install(&window)?;
            if !app.state::<DesktopState>().single_webview {
                for label in ["yarn", "screen-prop"] {
                    let config = app
                        .config()
                        .app
                        .windows
                        .iter()
                        .find(|config| config.label == label)
                        .expect("legacy desktop window config");
                    let view = WebviewWindowBuilder::from_config(app, config)?.build()?;
                    view.set_ignore_cursor_events(true)?;
                    #[cfg(windows)]
                    if label == "screen-prop" {
                        overlay_window::install(view.hwnd()?)?;
                    }
                }
            }

            let pause = MenuItem::with_id(app, "pause", "暂停宠物", true, None::<&str>)?;
            let visibility = MenuItem::with_id(app, "visibility", "隐藏宠物", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "退出 TerryPet", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&pause, &visibility, &quit])?;
            let icon = app.default_window_icon().expect("TerryPet icon").clone();
            TrayIconBuilder::new()
                .icon(icon)
                .tooltip("TerryPet 桌面宠物")
                .menu(&menu)
                .show_menu_on_left_click(true)
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "pause" => {
                        let state = app.state::<DesktopState>();
                        let was_paused = state.paused.fetch_xor(true, Ordering::Relaxed);
                        let _ = pause.set_text(if was_paused {
                            "暂停宠物"
                        } else {
                            "继续活动"
                        });
                    }
                    "visibility" => {
                        if let Some(window) = app.get_webview_window("pet") {
                            let result = match window.is_visible() {
                                Ok(true) => set_desktop_visible(&window, false).map(|_| "显示宠物"),
                                Ok(false) => set_desktop_visible(&window, true).map(|_| "隐藏宠物"),
                                Err(err) => Err(err),
                            };
                            if let Ok(label) = result {
                                let _ = visibility.set_text(label);
                            }
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .build(app)?;
            app.state::<DesktopState>()
                .ready
                .store(true, Ordering::Relaxed);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not start TerryPet desktop");
}
