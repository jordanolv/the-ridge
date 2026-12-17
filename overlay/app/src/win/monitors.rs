use ridge_overlay_core::layout::{Monitor, Rect};
use std::mem::{size_of, zeroed};
use std::ptr::null;
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::{LPARAM, RECT, TRUE};
use windows_sys::Win32::Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFO};
use windows_sys::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows_sys::Win32::UI::WindowsAndMessaging::{MONITORINFOF_PRIMARY, USER_DEFAULT_SCREEN_DPI};

unsafe extern "system" fn collect(monitor: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> BOOL {
    let monitors = &mut *(data as *mut Vec<Monitor>);
    let mut info: MONITORINFO = zeroed();
    info.cbSize = size_of::<MONITORINFO>() as u32;
    if GetMonitorInfoW(monitor, &mut info) == 0 {
        return TRUE;
    }
    let (mut dpi_x, mut dpi_y) = (USER_DEFAULT_SCREEN_DPI, USER_DEFAULT_SCREEN_DPI);
    if GetDpiForMonitor(monitor, MDT_EFFECTIVE_DPI, &mut dpi_x, &mut dpi_y) != 0 {
        dpi_x = USER_DEFAULT_SCREEN_DPI;
    }
    let work = info.rcWork;
    monitors.push(Monitor {
        work_area: Rect { x: work.left, y: work.top, w: work.right - work.left, h: work.bottom - work.top },
        scale: dpi_x as f32 / USER_DEFAULT_SCREEN_DPI as f32,
        primary: info.dwFlags & MONITORINFOF_PRIMARY != 0,
    });
    TRUE
}

pub fn all() -> Vec<Monitor> {
    let mut monitors: Vec<Monitor> = Vec::new();
    unsafe {
        EnumDisplayMonitors(std::ptr::null_mut(), null(), Some(collect), &mut monitors as *mut Vec<Monitor> as LPARAM);
    }
    monitors
}
