mod monitors;
mod surface;

use crate::avatars::AvatarLoader;
use crate::config_file::LoadedConfig;
use crate::member::MemberSync;
use crate::sync::VoiceSync;
use crate::system::wide;
use ridge_overlay_core::layout::{self, LayoutSpec, Placement};
use ridge_overlay_core::view::{self, Action, PanelInput, PanelState, Scene};
use std::cell::RefCell;
use std::mem::{size_of, zeroed};
use std::ptr::{null, null_mut};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use surface::Surface;
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Controls::WM_MOUSELEAVE;
use windows_sys::Win32::UI::HiDpi::{SetProcessDpiAwarenessContext, DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{TrackMouseEvent, TME_LEAVE, TRACKMOUSEEVENT};
use windows_sys::Win32::UI::WindowsAndMessaging::*;

const WM_APP_REFRESH: u32 = WM_APP + 1;
const SCROLL_STEP: f32 = 48.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    Bubble,
    Panel,
}

struct WindowHandle(usize);

impl WindowHandle {
    fn post_refresh(&self, pending: &AtomicBool) {
        if !pending.swap(true, Ordering::SeqCst) {
            unsafe { PostMessageW(self.0 as HWND, WM_APP_REFRESH, 0, 0) };
        }
    }
}

struct App {
    hwnd: HWND,
    sync: VoiceSync,
    member: MemberSync,
    avatars: AvatarLoader,
    had_access: bool,
    refresh_pending: Arc<AtomicBool>,
    server: String,
    config_location: String,
    spec: LayoutSpec,
    screen: usize,
    mode: Mode,
    panel: PanelState,
    bubble_hovered: bool,
    tracking_mouse: bool,
    scene: Scene,
    surface: Surface,
}

thread_local! {
    static APP: RefCell<Option<App>> = const { RefCell::new(None) };
}

fn with_app<R>(hwnd: HWND, work: impl FnOnce(&mut App) -> R) -> Option<R> {
    let result = APP.with(|cell| match cell.try_borrow_mut() {
        Ok(mut app) => app.as_mut().map(work),
        Err(_) => None,
    });
    if result.is_none() {
        unsafe { PostMessageW(hwnd, WM_APP_REFRESH, 0, 0) };
    }
    result
}

fn point(lparam: LPARAM) -> (i32, i32) {
    ((lparam & 0xffff) as u16 as i16 as i32, ((lparam >> 16) & 0xffff) as u16 as i16 as i32)
}

impl App {
    fn new(hwnd: HWND, loaded: LoadedConfig) -> Self {
        let refresh_pending = Arc::new(AtomicBool::new(false));
        let handle = Arc::new(WindowHandle(hwnd as usize));
        let notify = {
            let (handle, pending) = (handle.clone(), refresh_pending.clone());
            Arc::new(move || handle.post_refresh(&pending))
        };
        let (server, screen, bubble_y) = match &loaded.config {
            Ok(config) => (config.host().to_string(), config.screen, config.bubble_y),
            Err(_) => ("non configuré".to_string(), 0, LayoutSpec::default().bubble_y),
        };
        let member = MemberSync::start(loaded.config.as_ref().ok().cloned(), notify.clone());
        let access = member.access();
        Self {
            hwnd,
            avatars: AvatarLoader::start(loaded.config.as_ref().ok().cloned(), access.clone(), notify.clone()),
            had_access: access.available(),
            sync: VoiceSync::start(loaded.config, access, notify),
            member,
            refresh_pending,
            server,
            config_location: loaded.location,
            spec: LayoutSpec { bubble_y, ..LayoutSpec::default() },
            screen,
            mode: Mode::Bubble,
            panel: PanelState::default(),
            bubble_hovered: false,
            tracking_mouse: false,
            scene: Scene::default(),
            surface: Surface::default(),
        }
    }

    fn placement(&self) -> Option<(Placement, f32)> {
        let monitor = layout::pick_monitor(&monitors::all(), self.screen)?;
        let placement = match self.mode {
            Mode::Bubble => layout::bubble(&monitor, &self.spec),
            Mode::Panel => layout::panel(&monitor, &self.spec),
        };
        Some((placement, monitor.scale))
    }

    fn build_scene(&self, placement: Placement, scale: f32) -> Scene {
        let snapshot = self.sync.snapshot();
        let member = self.member.snapshot();
        let (w, h) = (placement.rect.w, placement.rect.h);
        match self.mode {
            Mode::Bubble => view::bubble_scene(w, h, scale, &snapshot, self.bubble_hovered),
            Mode::Panel => {
                let input = PanelInput {
                    snapshot: &snapshot,
                    member: &member,
                    server: &self.server,
                    config_location: &self.config_location,
                };
                view::panel_scene(w, h, scale, &self.panel, &input)
            }
        }
    }

    fn follow_access(&mut self) {
        let has_access = self.member.access().available();
        if has_access && !self.had_access && self.mode == Mode::Panel {
            self.sync.show_details();
        }
        self.had_access = has_access;
    }

    fn render(&mut self) {
        self.refresh_pending.store(false, Ordering::SeqCst);
        self.follow_access();
        self.avatars.collect();
        let Some((placement, scale)) = self.placement() else { return };
        let mut scene = self.build_scene(placement, scale);
        let clamped = self.panel.scroll.clamp(0, scene.max_scroll());
        if self.mode == Mode::Panel && clamped != self.panel.scroll {
            self.panel.scroll = clamped;
            scene = self.build_scene(placement, scale);
        }
        if self.surface.present(self.hwnd, placement, scale, &scene, &mut self.avatars) {
            unsafe {
                SetWindowPos(
                    self.hwnd,
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER,
                );
            }
        }
        self.scene = scene;
    }

    fn hovered(&self, x: i32, y: i32) -> Option<Action> {
        self.scene.hit(x, y)
    }

    fn mouse_moved(&mut self, x: i32, y: i32) {
        if !self.tracking_mouse {
            let mut track = TRACKMOUSEEVENT {
                cbSize: size_of::<TRACKMOUSEEVENT>() as u32,
                dwFlags: TME_LEAVE,
                hwndTrack: self.hwnd,
                dwHoverTime: 0,
            };
            self.tracking_mouse = unsafe { TrackMouseEvent(&mut track) } != 0;
        }
        self.set_hover(self.hovered(x, y));
    }

    fn set_hover(&mut self, action: Option<Action>) {
        let changed = match self.mode {
            Mode::Bubble => std::mem::replace(&mut self.bubble_hovered, action.is_some()) != action.is_some(),
            Mode::Panel => std::mem::replace(&mut self.panel.hovered, action) != action,
        };
        if changed {
            self.render();
        }
    }

    fn scroll(&mut self, notches: i32) {
        if self.mode != Mode::Panel {
            return;
        }
        let scale = self.placement().map_or(1.0, |(_, scale)| scale);
        let next =
            (self.panel.scroll - (notches as f32 * SCROLL_STEP * scale) as i32).clamp(0, self.scene.max_scroll());
        if next != self.panel.scroll {
            self.panel.scroll = next;
            self.render();
        }
    }

    fn click(&mut self, x: i32, y: i32) {
        let Some(action) = self.hovered(x, y) else { return };
        match action {
            Action::Expand => {
                self.mode = Mode::Panel;
                self.bubble_hovered = false;
                self.sync.show_details();
                self.member.panel_opened();
            }
            Action::Collapse => {
                self.mode = Mode::Bubble;
                self.panel.hovered = None;
                self.panel.scroll = 0;
                self.sync.hide_details();
                self.member.panel_closed();
                self.avatars.panel_closed();
            }
            Action::SelectTab(tab) => {
                self.panel.tab = tab;
                self.panel.scroll = 0;
            }
            Action::ToggleCard(card) => self.panel.toggle(card),
            Action::Reconnect => self.sync.reconnect_now(),
            Action::SignIn => self.member.sign_in(),
            Action::CancelSignIn => self.member.cancel_sign_in(),
            Action::SignOut => self.member.sign_out(),
            Action::Quit => {
                unsafe { DestroyWindow(self.hwnd) };
                return;
            }
        }
        self.render();
    }
}

unsafe extern "system" fn window_proc(hwnd: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match message {
        WM_APP_REFRESH | WM_DISPLAYCHANGE | WM_SETTINGCHANGE | WM_DPICHANGED => {
            with_app(hwnd, App::render);
            0
        }
        WM_MOUSEMOVE => {
            let (x, y) = point(lparam);
            with_app(hwnd, |app| app.mouse_moved(x, y));
            0
        }
        WM_MOUSELEAVE => {
            with_app(hwnd, |app| {
                app.tracking_mouse = false;
                app.set_hover(None);
            });
            0
        }
        WM_LBUTTONUP => {
            let (x, y) = point(lparam);
            with_app(hwnd, |app| app.click(x, y));
            0
        }
        WM_MOUSEWHEEL => {
            let notches = ((wparam >> 16) & 0xffff) as u16 as i16 as i32 / WHEEL_DELTA as i32;
            with_app(hwnd, |app| app.scroll(notches));
            0
        }
        WM_SETCURSOR => {
            let clickable = APP.with(|cell| {
                cell.try_borrow()
                    .ok()
                    .and_then(|app| app.as_ref().map(|a| a.bubble_hovered || a.panel.hovered.is_some()))
            });
            let cursor = if clickable == Some(true) { IDC_HAND } else { IDC_ARROW };
            SetCursor(LoadCursorW(null_mut(), cursor));
            1
        }
        WM_MOUSEACTIVATE => MA_NOACTIVATE as LRESULT,
        WM_DESTROY => {
            PostQuitMessage(0);
            0
        }
        _ => DefWindowProcW(hwnd, message, wparam, lparam),
    }
}

pub fn run(loaded: LoadedConfig) -> i32 {
    unsafe {
        SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        let instance = GetModuleHandleW(null());
        let class_name = wide("TheRidgeOverlay");
        let title = wide("The Ridge Overlay");
        let class = WNDCLASSW {
            lpfnWndProc: Some(window_proc),
            hInstance: instance,
            lpszClassName: class_name.as_ptr(),
            hCursor: LoadCursorW(null_mut(), IDC_ARROW),
            ..zeroed()
        };
        if RegisterClassW(&class) == 0 {
            return 1;
        }
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE,
            class_name.as_ptr(),
            title.as_ptr(),
            WS_POPUP,
            0,
            0,
            1,
            1,
            null_mut(),
            null_mut(),
            instance,
            null(),
        );
        if hwnd.is_null() {
            return 1;
        }

        APP.with(|cell| *cell.borrow_mut() = Some(App::new(hwnd, loaded)));
        with_app(hwnd, App::render);
        ShowWindow(hwnd, SW_SHOWNOACTIVATE);

        let mut message: MSG = zeroed();
        while GetMessageW(&mut message, null_mut(), 0, 0) > 0 {
            TranslateMessage(&message);
            DispatchMessageW(&message);
        }
        APP.with(|cell| cell.borrow_mut().take());
    }
    0
}
