#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl Rect {
    pub fn right(&self) -> i32 {
        self.x + self.w
    }

    pub fn bottom(&self) -> i32 {
        self.y + self.h
    }

    pub fn center_y(&self) -> i32 {
        self.y + self.h / 2
    }

    pub fn contains(&self, other: &Rect) -> bool {
        other.x >= self.x && other.y >= self.y && other.right() <= self.right() && other.bottom() <= self.bottom()
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Monitor {
    pub work_area: Rect,
    pub scale: f32,
    pub primary: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct LayoutSpec {
    pub bubble_diameter: f32,
    pub panel_width: f32,
    pub panel_max_height: f32,
    pub margin: f32,
    pub bubble_y: f32,
}

impl Default for LayoutSpec {
    fn default() -> Self {
        Self { bubble_diameter: 56.0, panel_width: 380.0, panel_max_height: 900.0, margin: 12.0, bubble_y: 0.4 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Shape {
    HalfDisc { diameter: i32 },
    RoundedRect { radius: i32 },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Placement {
    pub rect: Rect,
    pub shape: Shape,
}

pub fn pick_monitor(monitors: &[Monitor], index: usize) -> Option<Monitor> {
    let mut ordered: Vec<Monitor> = monitors.to_vec();
    ordered.sort_by_key(|m| !m.primary);
    ordered.get(index).or_else(|| ordered.first()).copied()
}

fn px(logical: f32, scale: f32) -> i32 {
    (logical * scale.max(0.5)).round() as i32
}

pub fn bubble(monitor: &Monitor, spec: &LayoutSpec) -> Placement {
    let work = monitor.work_area;
    let diameter = px(spec.bubble_diameter, monitor.scale).min(work.h).max(2);
    let visible = diameter / 2;
    let free = (work.h - diameter).max(0);
    let y = work.y + (free as f32 * spec.bubble_y.clamp(0.0, 1.0)).round() as i32;
    Placement {
        rect: Rect { x: work.right() - visible, y, w: visible, h: diameter },
        shape: Shape::HalfDisc { diameter },
    }
}

pub fn panel(monitor: &Monitor, spec: &LayoutSpec) -> Placement {
    let work = monitor.work_area;
    let margin = px(spec.margin, monitor.scale).min(work.w / 8).min(work.h / 8);
    let w = px(spec.panel_width, monitor.scale).min(work.w - 2 * margin);
    let h = px(spec.panel_max_height, monitor.scale).min(work.h - 2 * margin);
    let anchor = bubble(monitor, spec).rect.center_y();
    let y = (anchor - h / 2).clamp(work.y + margin, work.bottom() - margin - h);
    Placement {
        rect: Rect { x: work.right() - margin - w, y, w, h },
        shape: Shape::RoundedRect { radius: px(14.0, monitor.scale) },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor(x: i32, y: i32, w: i32, h: i32, scale: f32) -> Monitor {
        Monitor { work_area: Rect { x, y, w, h }, scale, primary: false }
    }

    #[test]
    fn bubble_is_half_visible_against_the_right_edge() {
        let m = monitor(0, 0, 1920, 1040, 1.0);
        let placed = bubble(&m, &LayoutSpec::default());
        assert_eq!(placed.rect.right(), 1920);
        assert_eq!(placed.rect.w, 28);
        assert_eq!(placed.rect.h, 56);
        assert_eq!(placed.shape, Shape::HalfDisc { diameter: 56 });
        assert_eq!(placed.rect.y, ((1040 - 56) as f32 * 0.4).round() as i32);
    }

    #[test]
    fn sizes_follow_the_dpi_scale() {
        for (scale, diameter, panel_w) in [(1.0, 56, 380), (1.25, 70, 475), (1.5, 84, 570), (2.0, 112, 760)] {
            let m = monitor(0, 0, 3840, 2100, scale);
            assert_eq!(bubble(&m, &LayoutSpec::default()).shape, Shape::HalfDisc { diameter });
            assert_eq!(panel(&m, &LayoutSpec::default()).rect.w, panel_w);
        }
    }

    #[test]
    fn panel_stays_inside_the_work_area_whatever_the_screen() {
        let spec = LayoutSpec::default();
        for m in [
            monitor(0, 0, 1920, 1040, 1.0),
            monitor(0, 0, 1280, 680, 1.5),
            monitor(-1920, 200, 1920, 1080, 1.0),
            monitor(2560, -300, 1440, 2520, 2.0),
            monitor(0, 0, 800, 560, 2.0),
        ] {
            for bubble_y in [0.0, 0.4, 1.0] {
                let spec = LayoutSpec { bubble_y, ..spec };
                let p = panel(&m, &spec).rect;
                let b = bubble(&m, &spec).rect;
                assert!(m.work_area.contains(&p), "{p:?} hors de {m:?}");
                assert!(m.work_area.contains(&b), "{b:?} hors de {m:?}");
                assert!(p.w > 0 && p.h > 0);
            }
        }
    }

    #[test]
    fn panel_hugs_the_right_edge_and_centers_on_the_bubble() {
        let m = monitor(1920, 0, 2560, 1400, 1.0);
        let spec = LayoutSpec { panel_max_height: 400.0, ..LayoutSpec::default() };
        let p = panel(&m, &spec).rect;
        assert_eq!(p.right(), m.work_area.right() - 12);
        assert!((p.center_y() - bubble(&m, &spec).rect.center_y()).abs() <= 1);
    }

    #[test]
    fn picks_primary_first_then_falls_back() {
        let a = monitor(-1920, 0, 1920, 1080, 1.0);
        let b = Monitor { primary: true, ..monitor(0, 0, 2560, 1440, 1.5) };
        let c = monitor(2560, 0, 1920, 1080, 1.0);
        let all = [a, b, c];
        assert_eq!(pick_monitor(&all, 0), Some(b));
        assert_eq!(pick_monitor(&all, 1), Some(a));
        assert_eq!(pick_monitor(&all, 2), Some(c));
        assert_eq!(pick_monitor(&all, 9), Some(b));
        assert_eq!(pick_monitor(&[], 0), None);
    }
}
