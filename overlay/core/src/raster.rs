use crate::avatar::RgbaImage;
use crate::layout::{Rect, Shape};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Rgb(pub u8, pub u8, pub u8);

impl Rgb {
    pub const fn hex(value: u32) -> Self {
        Self((value >> 16) as u8, (value >> 8) as u8, value as u8)
    }

    fn pack(self) -> u32 {
        (self.0 as u32) << 16 | (self.1 as u32) << 8 | self.2 as u32
    }

    fn unpack(pixel: u32) -> Self {
        Self((pixel >> 16) as u8, (pixel >> 8) as u8, pixel as u8)
    }

    fn mix(self, over: Rgb, amount: f32) -> Rgb {
        let lerp = |a: u8, b: u8| (a as f32 + (b as f32 - a as f32) * amount).round() as u8;
        Rgb(lerp(self.0, over.0), lerp(self.1, over.1), lerp(self.2, over.2))
    }
}

fn coverage_from_distance(signed_distance: f32) -> f32 {
    (0.5 - signed_distance).clamp(0.0, 1.0)
}

fn circle_distance(x: f32, y: f32, cx: f32, cy: f32, r: f32) -> f32 {
    ((x - cx).powi(2) + (y - cy).powi(2)).sqrt() - r
}

fn round_rect_distance(x: f32, y: f32, rect: Rect, radius: f32) -> f32 {
    let half_w = rect.w as f32 / 2.0;
    let half_h = rect.h as f32 / 2.0;
    let radius = radius.min(half_w).min(half_h).max(0.0);
    let qx = (x - (rect.x as f32 + half_w)).abs() - (half_w - radius);
    let qy = (y - (rect.y as f32 + half_h)).abs() - (half_h - radius);
    (qx.max(0.0).powi(2) + qy.max(0.0).powi(2)).sqrt() + qx.max(qy).min(0.0) - radius
}

pub fn shape_coverage(shape: Shape, width: i32, height: i32, x: i32, y: i32) -> f32 {
    let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
    match shape {
        Shape::HalfDisc { diameter } => {
            let r = diameter as f32 / 2.0;
            coverage_from_distance(circle_distance(px, py, width as f32, height as f32 / 2.0, r))
        }
        Shape::RoundedRect { radius } => {
            coverage_from_distance(round_rect_distance(px, py, Rect { x: 0, y: 0, w: width, h: height }, radius as f32))
        }
    }
}

/// Pixels are 0xAARRGGBB, the layout of a 32-bit top-down DIB. GDI text drawn into the same
/// buffer leaves alpha undefined, so alpha is only set by `apply_shape`, after all drawing.
pub struct Canvas<'a> {
    width: i32,
    height: i32,
    pixels: &'a mut [u32],
}

impl<'a> Canvas<'a> {
    pub fn new(width: i32, height: i32, pixels: &'a mut [u32]) -> Self {
        assert_eq!(pixels.len(), (width.max(0) * height.max(0)) as usize);
        Self { width, height, pixels }
    }

    pub fn clear(&mut self, color: Rgb) {
        self.pixels.fill(color.pack());
    }

    fn clip(&self, rect: Rect) -> (i32, i32, i32, i32) {
        (rect.x.max(0), rect.y.max(0), rect.right().min(self.width), rect.bottom().min(self.height))
    }

    fn blend(&mut self, x: i32, y: i32, color: Rgb, amount: f32) {
        if amount <= 0.0 {
            return;
        }
        let index = (y * self.width + x) as usize;
        let mixed = if amount >= 1.0 { color } else { Rgb::unpack(self.pixels[index]).mix(color, amount) };
        self.pixels[index] = mixed.pack();
    }

    pub fn fill_round_rect(&mut self, rect: Rect, radius: f32, color: Rgb) {
        let (x0, y0, x1, y1) = self.clip(rect);
        for y in y0..y1 {
            for x in x0..x1 {
                let coverage = if radius <= 0.0 {
                    1.0
                } else {
                    coverage_from_distance(round_rect_distance(x as f32 + 0.5, y as f32 + 0.5, rect, radius))
                };
                self.blend(x, y, color, coverage);
            }
        }
    }

    pub fn fill_circle(&mut self, cx: f32, cy: f32, r: f32, color: Rgb) {
        let bounds = Rect {
            x: (cx - r - 1.0).floor() as i32,
            y: (cy - r - 1.0).floor() as i32,
            w: (2.0 * r + 3.0).ceil() as i32,
            h: (2.0 * r + 3.0).ceil() as i32,
        };
        let (x0, y0, x1, y1) = self.clip(bounds);
        for y in y0..y1 {
            for x in x0..x1 {
                let coverage = coverage_from_distance(circle_distance(x as f32 + 0.5, y as f32 + 0.5, cx, cy, r));
                self.blend(x, y, color, coverage);
            }
        }
    }

    pub fn draw_round_image(&mut self, dst: Rect, image: &RgbaImage) {
        if image.width == 0 || image.height == 0 || dst.w <= 0 || dst.h <= 0 {
            return;
        }
        let (cx, cy) = (dst.x as f32 + dst.w as f32 / 2.0, dst.y as f32 + dst.h as f32 / 2.0);
        let r = dst.w.min(dst.h) as f32 / 2.0;
        let (x0, y0, x1, y1) = self.clip(dst);
        for y in y0..y1 {
            for x in x0..x1 {
                let mask = coverage_from_distance(circle_distance(x as f32 + 0.5, y as f32 + 0.5, cx, cy, r));
                if mask <= 0.0 {
                    continue;
                }
                let sx = (((x - dst.x) as f32 + 0.5) * image.width as f32 / dst.w as f32) as u32;
                let sy = (((y - dst.y) as f32 + 0.5) * image.height as f32 / dst.h as f32) as u32;
                let i = ((sy.min(image.height - 1) * image.width + sx.min(image.width - 1)) * 4) as usize;
                let [r, g, b, a] = [image.pixels[i], image.pixels[i + 1], image.pixels[i + 2], image.pixels[i + 3]];
                self.blend(x, y, Rgb(r, g, b), mask * a as f32 / 255.0);
            }
        }
    }
}

pub fn apply_shape(pixels: &mut [u32], width: i32, height: i32, shape: Shape) {
    for y in 0..height {
        for x in 0..width {
            let index = (y * width + x) as usize;
            let alpha = (shape_coverage(shape, width, height, x, y) * 255.0).round() as u32;
            let Rgb(r, g, b) = Rgb::unpack(pixels[index]);
            let premultiply = |c: u8| (c as u32 * alpha + 127) / 255;
            pixels[index] = alpha << 24 | premultiply(r) << 16 | premultiply(g) << 8 | premultiply(b);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const RED: Rgb = Rgb(255, 0, 0);
    const BLACK: Rgb = Rgb(0, 0, 0);

    fn canvas_pixels(w: i32, h: i32) -> Vec<u32> {
        vec![0; (w * h) as usize]
    }

    fn at(pixels: &[u32], w: i32, x: i32, y: i32) -> u32 {
        pixels[(y * w + x) as usize]
    }

    #[test]
    fn hex_colors_pack_like_a_dib() {
        assert_eq!(Rgb::hex(0x4cc2ff), Rgb(0x4c, 0xc2, 0xff));
        assert_eq!(Rgb::hex(0x4cc2ff).pack(), 0x4cc2ff);
    }

    #[test]
    fn fills_are_clipped_to_the_canvas() {
        let mut pixels = canvas_pixels(4, 4);
        let mut canvas = Canvas::new(4, 4, &mut pixels);
        canvas.fill_round_rect(Rect { x: -10, y: 2, w: 100, h: 100 }, 0.0, RED);
        assert_eq!(at(&pixels, 4, 0, 1), 0);
        assert_eq!(at(&pixels, 4, 3, 3), 0xff0000);
    }

    #[test]
    fn circles_are_antialiased() {
        let mut pixels = canvas_pixels(20, 20);
        let mut canvas = Canvas::new(20, 20, &mut pixels);
        canvas.clear(BLACK);
        canvas.fill_circle(10.0, 10.0, 6.0, RED);
        assert_eq!(at(&pixels, 20, 10, 10), 0xff0000);
        assert_eq!(at(&pixels, 20, 0, 0), 0);
        let edge = Rgb::unpack(at(&pixels, 20, 14, 14)).0;
        assert!(edge > 0 && edge < 255, "bord {edge}");
    }

    #[test]
    fn half_disc_shape_is_opaque_inside_and_transparent_outside() {
        let (w, h) = (28, 56);
        let mut pixels = vec![0x00ffffff; (w * h) as usize];
        apply_shape(&mut pixels, w, h, Shape::HalfDisc { diameter: 56 });
        assert_eq!(at(&pixels, w, w - 1, h / 2), 0xffffffff);
        assert_eq!(at(&pixels, w, 0, 0) >> 24, 0);
        assert_eq!(at(&pixels, w, 0, h - 1) >> 24, 0);
        let rim = at(&pixels, w, 0, h / 2) >> 24;
        assert!(rim > 0, "le bord gauche du disque touche la fenêtre");
    }

    #[test]
    fn rounded_rect_shape_premultiplies_the_corners() {
        let (w, h) = (40, 30);
        let mut pixels = vec![0x00ff8040; (w * h) as usize];
        apply_shape(&mut pixels, w, h, Shape::RoundedRect { radius: 10 });
        assert_eq!(at(&pixels, w, 20, 15), 0xffff8040);
        assert_eq!(at(&pixels, w, 0, 0), 0);
        for pixel in &pixels {
            let a = pixel >> 24;
            assert!((pixel >> 16 & 0xff) <= a && (pixel >> 8 & 0xff) <= a && (pixel & 0xff) <= a);
        }
    }

    #[test]
    fn round_images_are_scaled_and_masked() {
        let image = RgbaImage { width: 2, height: 2, pixels: [0, 255, 0, 255].repeat(4) };
        let mut pixels = canvas_pixels(16, 16);
        let mut canvas = Canvas::new(16, 16, &mut pixels);
        canvas.draw_round_image(Rect { x: 0, y: 0, w: 16, h: 16 }, &image);
        assert_eq!(at(&pixels, 16, 8, 8), 0x00ff00);
        assert_eq!(at(&pixels, 16, 0, 0), 0);
    }

    #[test]
    fn transparent_image_pixels_keep_the_background() {
        let image = RgbaImage { width: 1, height: 1, pixels: vec![255, 255, 255, 0] };
        let mut pixels = canvas_pixels(8, 8);
        let mut canvas = Canvas::new(8, 8, &mut pixels);
        canvas.clear(RED);
        canvas.draw_round_image(Rect { x: 0, y: 0, w: 8, h: 8 }, &image);
        assert_eq!(at(&pixels, 8, 4, 4), 0xff0000);
    }
}
