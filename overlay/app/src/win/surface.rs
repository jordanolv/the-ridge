use crate::avatars::AvatarLoader;
use crate::system::wide;
use ridge_overlay_core::layout::{Placement, Rect};
use ridge_overlay_core::raster::{apply_shape, Canvas, Rgb};
use ridge_overlay_core::view::{palette, Align, Font, Op, Scene};
use std::mem::{size_of, zeroed};
use std::ptr::null_mut;
use windows_sys::Win32::Foundation::{HWND, POINT, RECT, SIZE};
use windows_sys::Win32::Graphics::Gdi::*;
use windows_sys::Win32::UI::WindowsAndMessaging::{UpdateLayeredWindow, ULW_ALPHA};

const FONTS: [Font; 7] =
    [Font::Title, Font::Heading, Font::Body, Font::Caption, Font::Icon, Font::SmallIcon, Font::Count];

fn font_spec(font: Font) -> (f32, u32, &'static str) {
    match font {
        Font::Title => (15.0, FW_SEMIBOLD, "Segoe UI"),
        Font::Heading => (16.0, FW_SEMIBOLD, "Segoe UI"),
        Font::Body => (14.0, FW_NORMAL, "Segoe UI"),
        Font::Caption => (12.5, FW_NORMAL, "Segoe UI"),
        Font::Icon => (18.0, FW_NORMAL, "Segoe MDL2 Assets"),
        Font::SmallIcon => (14.0, FW_NORMAL, "Segoe MDL2 Assets"),
        Font::Count => (17.0, FW_BOLD, "Segoe UI"),
    }
}

struct Fonts {
    scale: f32,
    handles: Vec<(Font, HFONT)>,
}

impl Fonts {
    fn new(scale: f32) -> Self {
        let handles = FONTS
            .iter()
            .map(|&font| {
                let (size, weight, face) = font_spec(font);
                let face = wide(face);
                let handle = unsafe {
                    CreateFontW(
                        -((size * scale).round() as i32),
                        0,
                        0,
                        0,
                        weight as i32,
                        0,
                        0,
                        0,
                        DEFAULT_CHARSET as u32,
                        OUT_DEFAULT_PRECIS as u32,
                        CLIP_DEFAULT_PRECIS as u32,
                        CLEARTYPE_QUALITY as u32,
                        (DEFAULT_PITCH | FF_DONTCARE) as u32,
                        face.as_ptr(),
                    )
                };
                (font, handle)
            })
            .collect();
        Self { scale, handles }
    }

    fn get(&self, font: Font) -> HFONT {
        self.handles.iter().find(|(f, _)| *f == font).map_or(null_mut(), |(_, h)| *h)
    }
}

impl Drop for Fonts {
    fn drop(&mut self) {
        for (_, handle) in &self.handles {
            if !handle.is_null() {
                unsafe { DeleteObject(*handle) };
            }
        }
    }
}

struct Dib {
    dc: HDC,
    bitmap: HBITMAP,
    previous: HGDIOBJ,
    bits: *mut u32,
    width: i32,
    height: i32,
}

impl Dib {
    fn new(width: i32, height: i32) -> Option<Self> {
        unsafe {
            let dc = CreateCompatibleDC(null_mut());
            if dc.is_null() {
                return None;
            }
            let mut info: BITMAPINFO = zeroed();
            info.bmiHeader.biSize = size_of::<BITMAPINFOHEADER>() as u32;
            info.bmiHeader.biWidth = width;
            info.bmiHeader.biHeight = -height;
            info.bmiHeader.biPlanes = 1;
            info.bmiHeader.biBitCount = 32;
            info.bmiHeader.biCompression = BI_RGB;
            let mut bits = null_mut();
            let bitmap = CreateDIBSection(dc, &info, DIB_RGB_COLORS, &mut bits, null_mut(), 0);
            if bitmap.is_null() || bits.is_null() {
                DeleteDC(dc);
                return None;
            }
            let previous = SelectObject(dc, bitmap);
            Some(Self { dc, bitmap, previous, bits: bits.cast(), width, height })
        }
    }

    fn pixels(&mut self) -> &mut [u32] {
        unsafe { std::slice::from_raw_parts_mut(self.bits, (self.width * self.height) as usize) }
    }
}

impl Drop for Dib {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.dc, self.previous);
            DeleteObject(self.bitmap);
            DeleteDC(self.dc);
        }
    }
}

#[derive(Default)]
pub struct Surface {
    dib: Option<Dib>,
    fonts: Option<Fonts>,
}

fn colorref(Rgb(r, g, b): Rgb) -> u32 {
    r as u32 | (g as u32) << 8 | (b as u32) << 16
}

fn draw_texts<'a>(dc: HDC, fonts: &Fonts, ops: impl Iterator<Item = &'a Op>) {
    unsafe {
        SetBkMode(dc, TRANSPARENT as i32);
        for op in ops {
            let Op::Text { rect, text, font, color, align, wrap } = op else { continue };
            // DrawTextW lit le tampon même pour une longueur nulle, et celui d'un Vec vide est un pointeur factice.
            if text.is_empty() {
                continue;
            }
            let mut area = RECT { left: rect.x, top: rect.y, right: rect.right(), bottom: rect.bottom() };
            let mut format = DT_NOPREFIX | DT_END_ELLIPSIS;
            format |= if *wrap { DT_WORDBREAK | DT_EDITCONTROL } else { DT_SINGLELINE | DT_VCENTER };
            format |= match align {
                Align::Left => DT_LEFT,
                Align::Center => DT_CENTER,
                Align::Right => DT_RIGHT,
            };
            let text: Vec<u16> = text.encode_utf16().collect();
            SelectObject(dc, fonts.get(*font));
            SetTextColor(dc, colorref(*color));
            DrawTextW(dc, text.as_ptr(), text.len() as i32, &mut area, format);
        }
        GdiFlush();
    }
}

impl Surface {
    pub fn present(
        &mut self,
        hwnd: HWND,
        placement: Placement,
        scale: f32,
        scene: &Scene,
        avatars: &mut AvatarLoader,
    ) -> bool {
        let Rect { x, y, w, h } = placement.rect;
        if w <= 0 || h <= 0 {
            return false;
        }
        if self.dib.as_ref().is_none_or(|d| d.width != w || d.height != h) {
            self.dib = None;
            self.dib = Dib::new(w, h);
        }
        if self.fonts.as_ref().is_none_or(|f| f.scale != scale) {
            self.fonts = Some(Fonts::new(scale));
        }
        let (Some(dib), Some(fonts)) = (self.dib.as_mut(), self.fonts.as_ref()) else { return false };

        let mut initials = Vec::new();
        {
            let mut canvas = Canvas::new(w, h, dib.pixels());
            canvas.clear(palette::PANEL);
            for op in &scene.ops {
                match op {
                    Op::Fill { rect, color, radius } => canvas.fill_round_rect(*rect, *radius, *color),
                    Op::Circle { cx, cy, r, color } => canvas.fill_circle(*cx, *cy, *r, *color),
                    Op::Avatar { rect, key, initial } => match key.as_deref().and_then(|key| avatars.image(key)) {
                        Some(image) => canvas.draw_round_image(*rect, &image),
                        None => {
                            let r = rect.w as f32 / 2.0;
                            canvas.fill_circle(rect.x as f32 + r, rect.y as f32 + r, r, palette::BORDER);
                            initials.push(Op::Text {
                                rect: *rect,
                                text: initial.clone(),
                                font: Font::Caption,
                                color: palette::TEXT,
                                align: Align::Center,
                                wrap: false,
                            });
                        }
                    },
                    Op::Text { .. } => {}
                }
            }
        }

        draw_texts(dib.dc, fonts, scene.ops.iter().chain(initials.iter()));

        apply_shape(dib.pixels(), w, h, placement.shape);

        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        let origin = POINT { x: 0, y: 0 };
        let position = POINT { x, y };
        let size = SIZE { cx: w, cy: h };
        unsafe { UpdateLayeredWindow(hwnd, null_mut(), &position, &size, dib.dc, &origin, 0, &blend, ULW_ALPHA) != 0 }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(content: &str, align: Align, wrap: bool) -> Op {
        Op::Text {
            rect: Rect { x: 4, y: 4, w: 90, h: 24 },
            text: content.into(),
            font: Font::Caption,
            color: palette::TEXT,
            align,
            wrap,
        }
    }

    #[test]
    fn empty_texts_are_drawn_without_reading_their_buffer() {
        let dib = Dib::new(120, 40).expect("DIB de test");
        let fonts = Fonts::new(1.0);
        let mut ops = Vec::new();
        for align in [Align::Left, Align::Center, Align::Right] {
            for wrap in [false, true] {
                ops.push(text("", align, wrap));
                ops.push(text("En cours", align, wrap));
            }
        }
        draw_texts(dib.dc, &fonts, ops.iter());
    }
}
