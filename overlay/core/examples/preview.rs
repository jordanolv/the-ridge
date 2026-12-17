use ridge_overlay_core::layout::{self, LayoutSpec, Monitor, Rect, Shape};
use ridge_overlay_core::presence::{VoiceChannel, VoiceMember, VoicePresence};
use ridge_overlay_core::raster::{apply_shape, Canvas, Rgb};
use ridge_overlay_core::status::{Details, Link, Snapshot};
use ridge_overlay_core::view::{self, palette, Op, PanelInput, PanelState, Scene, Tab};

fn sample() -> Snapshot {
    let member = |id: &str, name: &str| VoiceMember { id: id.into(), name: name.into(), avatar_url: String::new() };
    let channels = vec![
        VoiceChannel {
            id: "1".into(),
            name: "Salon Chill".into(),
            members: vec![member("1", "Joon"), member("2", "Nox"), member("3", "Léo")],
        },
        VoiceChannel { id: "2".into(), name: "Salon Duo".into(), members: vec![member("4", "Max")] },
    ];
    Snapshot {
        link: Link::Live,
        total: Some(4),
        details: Details::Ready(VoicePresence { total: 4, channels, updated_at: String::new() }),
    }
}

fn outline(canvas: &mut Canvas, rect: Rect, color: Rgb) {
    for (x, y, w, h) in [
        (rect.x, rect.y, rect.w, 1),
        (rect.x, rect.bottom() - 1, rect.w, 1),
        (rect.x, rect.y, 1, rect.h),
        (rect.right() - 1, rect.y, 1, rect.h),
    ] {
        canvas.fill_round_rect(Rect { x, y, w, h }, 0.0, color);
    }
}

fn paint(scene: &Scene, w: i32, h: i32, shape: Shape) -> Vec<u32> {
    let mut pixels = vec![0; (w * h) as usize];
    let mut canvas = Canvas::new(w, h, &mut pixels);
    canvas.clear(palette::PANEL);
    for op in &scene.ops {
        match op {
            Op::Fill { rect, color, radius } => canvas.fill_round_rect(*rect, *radius, *color),
            Op::Circle { cx, cy, r, color } => canvas.fill_circle(*cx, *cy, *r, *color),
            Op::Avatar { rect, .. } => {
                let r = rect.w as f32 / 2.0;
                canvas.fill_circle(rect.x as f32 + r, rect.y as f32 + r, r, palette::MUTED);
            }
            Op::Text { rect, color, .. } => outline(&mut canvas, *rect, *color),
        }
    }
    apply_shape(&mut pixels, w, h, shape);
    pixels
}

fn write_png(path: &str, w: i32, h: i32, pixels: &[u32]) {
    let rgba: Vec<u8> =
        pixels.iter().flat_map(|p| [(p >> 16) as u8, (p >> 8) as u8, *p as u8, (p >> 24) as u8]).collect();
    let file = std::io::BufWriter::new(std::fs::File::create(path).expect("fichier de sortie"));
    let mut encoder = png::Encoder::new(file, w as u32, h as u32);
    encoder.set_color(png::ColorType::Rgba);
    encoder.set_depth(png::BitDepth::Eight);
    encoder.write_header().and_then(|mut writer| writer.write_image_data(&rgba)).expect("écriture PNG");
}

fn main() {
    let out = std::env::args().nth(1).unwrap_or_else(|| ".".into());
    let scale: f32 = std::env::args().nth(2).and_then(|s| s.parse().ok()).unwrap_or(1.0);
    let monitor = Monitor {
        work_area: Rect { x: 0, y: 0, w: (1920.0 * scale) as i32, h: (1040.0 * scale) as i32 },
        scale,
        primary: true,
    };
    let snapshot = sample();
    let spec = LayoutSpec::default();

    let bubble = layout::bubble(&monitor, &spec);
    let scene = view::bubble_scene(bubble.rect.w, bubble.rect.h, scale, &snapshot, false);
    write_png(
        &format!("{out}/bubble.png"),
        bubble.rect.w,
        bubble.rect.h,
        &paint(&scene, bubble.rect.w, bubble.rect.h, bubble.shape),
    );

    let panel = layout::panel(&monitor, &spec);
    for (name, tab) in [("home", Tab::Home), ("more", Tab::More)] {
        let state = PanelState { tab, ..PanelState::default() };
        let input = PanelInput {
            snapshot: &snapshot,
            server: "theridge.fr",
            config_location: "C:\\TheRidgeOverlay\\overlay.toml",
        };
        let scene = view::panel_scene(panel.rect.w, panel.rect.h, scale, &state, &input);
        write_png(
            &format!("{out}/panel-{name}.png"),
            panel.rect.w,
            panel.rect.h,
            &paint(&scene, panel.rect.w, panel.rect.h, panel.shape),
        );
    }
    println!("bulle {:?} · panneau {:?}", bubble.rect, panel.rect);
}
