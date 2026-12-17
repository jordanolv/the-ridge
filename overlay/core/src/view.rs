use crate::layout::Rect;
use crate::raster::Rgb;
use crate::status::{Details, Link, Snapshot};

pub mod palette {
    use crate::raster::Rgb;

    pub const PANEL: Rgb = Rgb::hex(0x161a22);
    pub const CARD: Rgb = Rgb::hex(0x1e232d);
    pub const BORDER: Rgb = Rgb::hex(0x2c3240);
    pub const HOVER: Rgb = Rgb::hex(0x283040);
    pub const ACCENT_BG: Rgb = Rgb::hex(0x1f3a52);
    pub const ACCENT: Rgb = Rgb::hex(0x4cc2ff);
    pub const TEXT: Rgb = Rgb::hex(0xeef1f6);
    pub const MUTED: Rgb = Rgb::hex(0x8b93a3);
    pub const GREEN: Rgb = Rgb::hex(0x3ba55d);
    pub const AMBER: Rgb = Rgb::hex(0xf0b232);
    pub const DANGER_BG: Rgb = Rgb::hex(0x4a2328);
}

use palette::*;

pub mod icon {
    pub const HOME: &str = "\u{E80F}";
    pub const STAR: &str = "\u{E734}";
    pub const GAME: &str = "\u{E7FC}";
    pub const CALENDAR: &str = "\u{E787}";
    pub const MORE: &str = "\u{E712}";
    pub const MIC: &str = "\u{E720}";
    pub const CHEVRON_DOWN: &str = "\u{E70D}";
    pub const CHEVRON_RIGHT: &str = "\u{E76C}";
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tab {
    Home,
    Rankings,
    RocketLeague,
    Parties,
    More,
}

impl Tab {
    fn label(self) -> &'static str {
        match self {
            Self::Home => "Accueil",
            Self::Rankings => "Classements",
            Self::RocketLeague => "Rocket League",
            Self::Parties => "Soirées",
            Self::More => "Plus",
        }
    }

    fn icon(self) -> &'static str {
        match self {
            Self::Home => icon::HOME,
            Self::Rankings => icon::STAR,
            Self::RocketLeague => icon::GAME,
            Self::Parties => icon::CALENDAR,
            Self::More => icon::MORE,
        }
    }
}

const TAB_ROWS: [&[(Tab, f32)]; 2] = [
    &[(Tab::Home, 100.0), (Tab::Rankings, 118.0), (Tab::RocketLeague, 130.0)],
    &[(Tab::Parties, 100.0), (Tab::More, 80.0)],
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Card {
    Voice,
    Rankings,
    RocketLeague,
    NextParty,
}

impl Card {
    fn title(self) -> &'static str {
        match self {
            Self::Voice => "En vocal",
            Self::Rankings => "Classement The Ridge",
            Self::RocketLeague => "Rocket League",
            Self::NextParty => "Prochaine soirée",
        }
    }

    fn icon(self) -> &'static str {
        match self {
            Self::Voice => icon::MIC,
            Self::Rankings => icon::STAR,
            Self::RocketLeague => icon::GAME,
            Self::NextParty => icon::CALENDAR,
        }
    }

    fn coming_soon(self) -> &'static str {
        match self {
            Self::Voice => "",
            Self::Rankings => "Le classement n'est pas encore exposé à l'overlay par le bot.",
            Self::RocketLeague => "Les ranks Rocket League ne sont pas encore exposés à l'overlay.",
            Self::NextParty => "La prochaine soirée n'est pas encore exposée à l'overlay.",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Expand,
    Collapse,
    SelectTab(Tab),
    ToggleCard(Card),
    Reconnect,
    Quit,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Font {
    Title,
    Heading,
    Body,
    Caption,
    Icon,
    SmallIcon,
    Count,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Op {
    Fill { rect: Rect, color: Rgb, radius: f32 },
    Circle { cx: f32, cy: f32, r: f32, color: Rgb },
    Avatar { rect: Rect, url: String, initial: String },
    Text { rect: Rect, text: String, font: Font, color: Rgb, align: Align, wrap: bool },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Hit {
    pub rect: Rect,
    pub action: Action,
}

#[derive(Debug, Clone, PartialEq, Default)]
pub struct Scene {
    pub ops: Vec<Op>,
    pub hits: Vec<Hit>,
    pub content_height: i32,
    pub viewport_height: i32,
}

impl Scene {
    pub fn hit(&self, x: i32, y: i32) -> Option<Action> {
        self.hits
            .iter()
            .rev()
            .find(|h| x >= h.rect.x && x < h.rect.right() && y >= h.rect.y && y < h.rect.bottom())
            .map(|h| h.action)
    }

    pub fn max_scroll(&self) -> i32 {
        (self.content_height - self.viewport_height).max(0)
    }

    pub fn avatar_urls(&self) -> impl Iterator<Item = &str> {
        self.ops.iter().filter_map(|op| match op {
            Op::Avatar { url, .. } => Some(url.as_str()),
            _ => None,
        })
    }

    pub fn texts(&self) -> Vec<&str> {
        self.ops
            .iter()
            .filter_map(|op| match op {
                Op::Text { text, .. } => Some(text.as_str()),
                _ => None,
            })
            .collect()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PanelState {
    pub tab: Tab,
    pub closed_cards: Vec<Card>,
    pub scroll: i32,
    pub hovered: Option<Action>,
}

impl Default for PanelState {
    fn default() -> Self {
        Self { tab: Tab::Home, closed_cards: Vec::new(), scroll: 0, hovered: None }
    }
}

impl PanelState {
    pub fn toggle(&mut self, card: Card) {
        if let Some(index) = self.closed_cards.iter().position(|c| *c == card) {
            self.closed_cards.remove(index);
        } else {
            self.closed_cards.push(card);
        }
    }

    fn is_open(&self, card: Card) -> bool {
        !self.closed_cards.contains(&card)
    }
}

pub struct PanelInput<'a> {
    pub snapshot: &'a Snapshot,
    pub server: &'a str,
    pub config_location: &'a str,
}

#[derive(Clone, Copy)]
struct Scale(f32);

impl Scale {
    fn px(self, logical: f32) -> i32 {
        (logical * self.0).round() as i32
    }

    fn f(self, logical: f32) -> f32 {
        logical * self.0
    }

    fn rect(self, x: f32, y: f32, w: f32, h: f32) -> Rect {
        let (x0, y0) = (self.px(x), self.px(y));
        Rect { x: x0, y: y0, w: self.px(x + w) - x0, h: self.px(y + h) - y0 }
    }
}

fn text(rect: Rect, text: impl Into<String>, font: Font, color: Rgb) -> Op {
    Op::Text { rect, text: text.into(), font, color, align: Align::Left, wrap: false }
}

fn initial(name: &str) -> String {
    name.chars().find(|c| c.is_alphanumeric()).map(|c| c.to_uppercase().collect()).unwrap_or_else(|| "?".into())
}

pub fn bubble_scene(width: i32, height: i32, scale: f32, snapshot: &Snapshot, hovered: bool) -> Scene {
    let s = Scale(scale);
    let ring = match (&snapshot.link, snapshot.live_total()) {
        (Link::NotConfigured(_), _) | (Link::Offline(_), _) => AMBER,
        (_, Some(_)) => ACCENT,
        _ => MUTED,
    };
    let (cx, cy, r) = (width as f32, height as f32 / 2.0, height as f32 / 2.0);
    let label_left = (width as f32 * 0.12).round() as i32;
    Scene {
        ops: vec![
            Op::Circle { cx, cy, r, color: ring },
            Op::Circle { cx, cy, r: r - s.f(2.5), color: if hovered { HOVER } else { PANEL } },
            Op::Text {
                rect: Rect { x: label_left, y: 0, w: width - label_left, h: height },
                text: snapshot.bubble_label(),
                font: Font::Count,
                color: TEXT,
                align: Align::Center,
                wrap: false,
            },
        ],
        hits: vec![Hit { rect: Rect { x: 0, y: 0, w: width, h: height }, action: Action::Expand }],
        content_height: height,
        viewport_height: height,
    }
}

const PAD: f32 = 16.0;
const HEADER_H: f32 = 56.0;
const TAB_H: f32 = 34.0;
const CONTENT_TOP: f32 = HEADER_H + 2.0 * TAB_H + 16.0;
const FOOTER_H: f32 = 32.0;
const CARD_HEADER_H: f32 = 46.0;
const CARD_GAP: f32 = 12.0;

struct Content {
    s: Scale,
    viewport: Rect,
    offset: i32,
    y: f32,
    ops: Vec<Op>,
    hits: Vec<Hit>,
}

impl Content {
    fn child(&self, y: f32) -> Content {
        Content { s: self.s, viewport: self.viewport, offset: self.offset, y, ops: Vec::new(), hits: Vec::new() }
    }

    fn absorb(&mut self, mut child: Content) {
        self.ops.append(&mut child.ops);
        self.hits.append(&mut child.hits);
    }

    fn place(&self, rect: Rect) -> Rect {
        Rect { y: rect.y - self.offset, ..rect }
    }

    fn fully_visible(&self, rect: Rect) -> bool {
        rect.y >= self.viewport.y && rect.bottom() <= self.viewport.bottom()
    }

    fn fill(&mut self, rect: Rect, color: Rgb, radius: f32) {
        let rect = self.place(rect);
        let top = rect.y.max(self.viewport.y);
        let bottom = rect.bottom().min(self.viewport.bottom());
        if bottom > top {
            let clipped = Rect { y: top, h: bottom - top, ..rect };
            self.ops.push(Op::Fill { rect: clipped, color, radius });
        }
    }

    fn push(&mut self, op: Op) {
        let placed = match op {
            Op::Text { rect, text, font, color, align, wrap } => {
                Op::Text { rect: self.place(rect), text, font, color, align, wrap }
            }
            Op::Avatar { rect, url, initial } => Op::Avatar { rect: self.place(rect), url, initial },
            Op::Circle { cx, cy, r, color } => Op::Circle { cx, cy: cy - self.offset as f32, r, color },
            fill @ Op::Fill { .. } => fill,
        };
        let bounds = match &placed {
            Op::Text { rect, .. } | Op::Avatar { rect, .. } | Op::Fill { rect, .. } => *rect,
            Op::Circle { cy, r, .. } => Rect { x: 0, y: (cy - r).floor() as i32, w: 1, h: (2.0 * r).ceil() as i32 },
        };
        if self.fully_visible(bounds) {
            self.ops.push(placed);
        }
    }

    fn hit(&mut self, rect: Rect, action: Action) {
        let rect = self.place(rect);
        let top = rect.y.max(self.viewport.y);
        let bottom = rect.bottom().min(self.viewport.bottom());
        if bottom > top {
            self.hits.push(Hit { rect: Rect { y: top, h: bottom - top, ..rect }, action });
        }
    }
}

pub fn panel_scene(width: i32, height: i32, scale: f32, state: &PanelState, input: &PanelInput) -> Scene {
    let s = Scale(scale);
    let w = width as f32 / scale;
    let h = height as f32 / scale;
    let mut ops = vec![
        Op::Fill { rect: Rect { x: 0, y: 0, w: width, h: height }, color: BORDER, radius: s.f(14.0) },
        Op::Fill { rect: Rect { x: 1, y: 1, w: width - 2, h: height - 2 }, color: PANEL, radius: s.f(13.0) },
    ];
    let mut hits = Vec::new();
    let hovered = |action: Action| state.hovered == Some(action);

    ops.push(text(s.rect(PAD, 0.0, w - 2.0 * PAD - 40.0, HEADER_H), "THE RIDGE OVERLAY", Font::Title, TEXT));
    let collapse = s.rect(w - PAD - 32.0, 12.0, 32.0, 32.0);
    if hovered(Action::Collapse) {
        ops.push(Op::Fill { rect: collapse, color: HOVER, radius: s.f(6.0) });
    }
    ops.push(Op::Text {
        rect: collapse,
        text: icon::CHEVRON_RIGHT.into(),
        font: Font::SmallIcon,
        color: TEXT,
        align: Align::Center,
        wrap: false,
    });
    hits.push(Hit { rect: collapse, action: Action::Collapse });

    for (row, tabs) in TAB_ROWS.iter().enumerate() {
        let mut x = PAD;
        let y = HEADER_H + row as f32 * TAB_H;
        for &(tab, tab_w) in tabs.iter() {
            let rect = s.rect(x, y + 2.0, tab_w - 4.0, TAB_H - 4.0);
            let active = state.tab == tab;
            if active || hovered(Action::SelectTab(tab)) {
                ops.push(Op::Fill { rect, color: if active { ACCENT_BG } else { HOVER }, radius: s.f(8.0) });
            }
            let color = if active { ACCENT } else { TEXT };
            ops.push(Op::Text {
                rect: s.rect(x + 8.0, y, 22.0, TAB_H),
                text: tab.icon().into(),
                font: Font::SmallIcon,
                color,
                align: Align::Center,
                wrap: false,
            });
            ops.push(text(s.rect(x + 32.0, y, tab_w - 36.0, TAB_H), tab.label(), Font::Body, color));
            hits.push(Hit { rect, action: Action::SelectTab(tab) });
            x += tab_w;
        }
    }
    ops.push(Op::Fill { rect: s.rect(PAD, CONTENT_TOP - 8.0, w - 2.0 * PAD, 1.0), color: BORDER, radius: 0.0 });

    let viewport = Rect { x: 0, y: s.px(CONTENT_TOP), w: width, h: s.px(h - FOOTER_H) - s.px(CONTENT_TOP) };
    let mut content = Content { s, viewport, offset: state.scroll, y: CONTENT_TOP, ops: Vec::new(), hits: Vec::new() };
    match state.tab {
        Tab::Home => {
            for card in [Card::Voice, Card::Rankings, Card::RocketLeague, Card::NextParty] {
                card_block(&mut content, w, card, state, input);
            }
        }
        Tab::Rankings => coming_soon_block(&mut content, w, Card::Rankings),
        Tab::RocketLeague => coming_soon_block(&mut content, w, Card::RocketLeague),
        Tab::Parties => coming_soon_block(&mut content, w, Card::NextParty),
        Tab::More => more_block(&mut content, w, state, input),
    }
    let content_height = s.px(content.y) - s.px(CONTENT_TOP);
    ops.append(&mut content.ops);
    hits.append(&mut content.hits);

    footer(&mut ops, s, w, h, input);

    Scene { ops, hits, content_height, viewport_height: viewport.h }
}

fn footer(ops: &mut Vec<Op>, s: Scale, w: f32, h: f32, input: &PanelInput) {
    let dot = match input.snapshot.link {
        Link::Live => GREEN,
        Link::Connecting => MUTED,
        Link::Offline(_) | Link::NotConfigured(_) => AMBER,
    };
    let y = h - FOOTER_H;
    ops.push(Op::Fill { rect: s.rect(PAD, y, w - 2.0 * PAD, 1.0), color: BORDER, radius: 0.0 });
    ops.push(Op::Circle { cx: s.f(PAD + 5.0), cy: s.f(y + FOOTER_H / 2.0), r: s.f(4.0), color: dot });
    let label = format!("{} · {}", input.snapshot.link_label(), input.server);
    ops.push(text(s.rect(PAD + 16.0, y, w - 2.0 * PAD - 16.0, FOOTER_H), label, Font::Caption, MUTED));
}

fn card_frame(content: &mut Content, w: f32, top: f32) {
    let s = content.s;
    let rect = s.rect(PAD, top, w - 2.0 * PAD, content.y - top);
    content.fill(rect, BORDER, s.f(10.0));
    let inner = Rect { x: rect.x + 1, y: rect.y + 1, w: rect.w - 2, h: rect.h - 2 };
    content.fill(inner, CARD, s.f(9.0));
}

fn card_block(content: &mut Content, w: f32, card: Card, state: &PanelState, input: &PanelInput) {
    let s = content.s;
    let top = content.y;
    let open = state.is_open(card);
    let mut body = content.child(top + CARD_HEADER_H);

    let header = s.rect(PAD, top, w - 2.0 * PAD, CARD_HEADER_H);
    if state.hovered == Some(Action::ToggleCard(card)) {
        body.fill(Rect { x: header.x + 1, y: header.y + 1, w: header.w - 2, h: header.h - 2 }, HOVER, s.f(9.0));
    }
    body.push(Op::Text {
        rect: s.rect(PAD + 12.0, top, 26.0, CARD_HEADER_H),
        text: card.icon().into(),
        font: Font::Icon,
        color: TEXT,
        align: Align::Center,
        wrap: false,
    });
    let title = match card {
        Card::Voice => input.snapshot.voice_title(),
        _ => card.title().into(),
    };
    body.push(text(s.rect(PAD + 46.0, top, w - 2.0 * PAD - 86.0, CARD_HEADER_H), title, Font::Heading, TEXT));
    let chevron = if open { icon::CHEVRON_DOWN } else { icon::CHEVRON_RIGHT };
    body.push(Op::Text {
        rect: s.rect(w - PAD - 36.0, top, 24.0, CARD_HEADER_H),
        text: chevron.into(),
        font: Font::SmallIcon,
        color: MUTED,
        align: Align::Center,
        wrap: false,
    });
    body.hit(header, Action::ToggleCard(card));

    if open {
        body.fill(s.rect(PAD + 14.0, body.y, w - 2.0 * PAD - 28.0, 1.0), BORDER, 0.0);
        body.y += 8.0;
        match card {
            Card::Voice => voice_body(&mut body, w, input),
            _ => coming_soon_lines(&mut body, w, card),
        }
        body.y += 8.0;
    }

    content.y = body.y;
    card_frame(content, w, top);
    content.absorb(body);
    content.y += CARD_GAP;
}

fn note(content: &mut Content, w: f32, message: &str, color: Rgb, lines: f32) {
    let s = content.s;
    let h = 20.0 * lines + 8.0;
    content.push(Op::Text {
        rect: s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, h),
        text: message.into(),
        font: if lines > 1.0 { Font::Caption } else { Font::Body },
        color,
        align: Align::Left,
        wrap: lines > 1.0,
    });
    content.y += h;
}

fn voice_body(content: &mut Content, w: f32, input: &PanelInput) {
    let s = content.s;
    if let Link::NotConfigured(problem) = &input.snapshot.link {
        note(content, w, problem, AMBER, 2.0);
        note(content, w, &format!("Fichier attendu : {}", input.config_location), MUTED, 3.0);
        return;
    }
    let presence = match &input.snapshot.details {
        Details::Idle | Details::Loading => return note(content, w, "Chargement…", MUTED, 1.0),
        Details::Failed(reason) => return note(content, w, reason.message(), AMBER, 2.0),
        Details::Ready(presence) => presence,
    };
    if presence.channels.is_empty() {
        return note(content, w, "Personne en vocal pour l'instant.", MUTED, 1.0);
    }
    for (index, channel) in presence.channels.iter().enumerate() {
        if index > 0 {
            content.fill(s.rect(PAD + 14.0, content.y + 4.0, w - 2.0 * PAD - 28.0, 1.0), BORDER, 0.0);
            content.y += 10.0;
        }
        content.push(text(
            s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, 24.0),
            channel.name.clone(),
            Font::Caption,
            MUTED,
        ));
        content.y += 24.0;
        for member in &channel.members {
            let avatar = s.rect(PAD + 30.0, content.y + 5.0, 24.0, 24.0);
            content.push(Op::Avatar { rect: avatar, url: member.avatar_url.clone(), initial: initial(&member.name) });
            let (dot_x, dot_y) = (s.f(PAD + 50.0), s.f(content.y + 25.0));
            content.push(Op::Circle { cx: dot_x, cy: dot_y, r: s.f(5.5), color: CARD });
            content.push(Op::Circle { cx: dot_x, cy: dot_y, r: s.f(3.8), color: GREEN });
            content.push(text(
                s.rect(PAD + 64.0, content.y, w - 2.0 * PAD - 80.0, 34.0),
                member.name.clone(),
                Font::Body,
                TEXT,
            ));
            content.y += 34.0;
        }
    }
}

fn coming_soon_lines(content: &mut Content, w: f32, card: Card) {
    note(content, w, "Bientôt disponible", MUTED, 1.0);
    note(content, w, card.coming_soon(), MUTED, 2.0);
}

fn coming_soon_block(content: &mut Content, w: f32, card: Card) {
    let s = content.s;
    let top = content.y;
    let mut body = content.child(top + 12.0);
    body.push(Op::Text {
        rect: s.rect(PAD, body.y, w - 2.0 * PAD, 40.0),
        text: card.icon().into(),
        font: Font::Icon,
        color: MUTED,
        align: Align::Center,
        wrap: false,
    });
    body.y += 40.0;
    body.push(Op::Text {
        rect: s.rect(PAD, body.y, w - 2.0 * PAD, 26.0),
        text: card.title().into(),
        font: Font::Heading,
        color: TEXT,
        align: Align::Center,
        wrap: false,
    });
    body.y += 26.0;
    coming_soon_lines(&mut body, w, card);
    body.y += 8.0;
    content.y = body.y;
    card_frame(content, w, top);
    content.absorb(body);
    content.y += CARD_GAP;
}

fn button(content: &mut Content, w: f32, label: &str, action: Action, color: Rgb, state: &PanelState) {
    let s = content.s;
    let rect = s.rect(PAD, content.y, w - 2.0 * PAD, 38.0);
    let fill = if state.hovered == Some(action) { HOVER } else { color };
    content.fill(rect, fill, s.f(8.0));
    content.push(Op::Text {
        rect,
        text: label.into(),
        font: Font::Body,
        color: TEXT,
        align: Align::Center,
        wrap: false,
    });
    content.hit(rect, action);
    content.y += 46.0;
}

fn more_block(content: &mut Content, w: f32, state: &PanelState, input: &PanelInput) {
    let s = content.s;
    let rows = [
        ("Connexion", input.snapshot.link_label().to_string()),
        ("Serveur", input.server.to_string()),
        ("Version", env!("CARGO_PKG_VERSION").to_string()),
    ];
    for (label, value) in rows {
        content.push(text(s.rect(PAD, content.y, 100.0, 28.0), label, Font::Body, MUTED));
        content.push(text(s.rect(PAD + 100.0, content.y, w - 2.0 * PAD - 100.0, 28.0), value, Font::Body, TEXT));
        content.y += 28.0;
    }
    content.y += 4.0;
    note(content, w, &format!("Configuration : {}", input.config_location), MUTED, 3.0);
    content.y += 8.0;
    if matches!(input.snapshot.link, Link::Offline(_)) {
        button(content, w, "Reconnecter maintenant", Action::Reconnect, CARD, state);
    }
    button(content, w, "Quitter l'overlay", Action::Quit, DANGER_BG, state);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::presence::{VoiceChannel, VoiceMember, VoicePresence};
    use crate::status::Offline;

    fn member(id: &str, name: &str) -> VoiceMember {
        VoiceMember {
            id: id.into(),
            name: name.into(),
            avatar_url: format!("https://cdn.discordapp.com/avatars/{id}.png"),
        }
    }

    fn live(channels: Vec<VoiceChannel>) -> Snapshot {
        let total = channels.iter().map(|c| c.members.len() as u32).sum();
        Snapshot {
            link: Link::Live,
            total: Some(total),
            details: Details::Ready(VoicePresence { total, channels, updated_at: String::new() }),
        }
    }

    fn mockup() -> Snapshot {
        live(vec![
            VoiceChannel {
                id: "1".into(),
                name: "Salon Chill".into(),
                members: vec![member("1", "Joon"), member("2", "Nox"), member("3", "Léo")],
            },
            VoiceChannel { id: "2".into(), name: "Salon Duo".into(), members: vec![member("4", "Max")] },
        ])
    }

    fn scene(snapshot: &Snapshot, state: &PanelState, scale: f32) -> Scene {
        let input = PanelInput { snapshot, server: "theridge.fr", config_location: "C:\\overlay.toml" };
        panel_scene((380.0 * scale) as i32, (900.0 * scale) as i32, scale, state, &input)
    }

    fn center(scene: &Scene, action: Action) -> (i32, i32) {
        let hit = scene.hits.iter().find(|h| h.action == action).expect("zone cliquable absente");
        (hit.rect.x + hit.rect.w / 2, hit.rect.y + hit.rect.h / 2)
    }

    #[test]
    fn home_lists_voice_members_by_channel_like_the_mockup() {
        let scene = scene(&mockup(), &PanelState::default(), 1.0);
        let texts = scene.texts();
        for expected in ["THE RIDGE OVERLAY", "En vocal · 4", "Salon Chill", "Joon", "Nox", "Léo", "Salon Duo", "Max"]
        {
            assert!(texts.contains(&expected), "{expected} absent de {texts:?}");
        }
        assert_eq!(scene.avatar_urls().count(), 4);
    }

    #[test]
    fn cards_without_an_endpoint_show_no_invented_values() {
        let scene = scene(&mockup(), &PanelState::default(), 1.0);
        let texts = scene.texts();
        for title in ["Classement The Ridge", "Rocket League", "Prochaine soirée"] {
            assert!(texts.contains(&title));
        }
        assert_eq!(texts.iter().filter(|t| **t == "Bientôt disponible").count(), 3);
        for invented in ["2 840", "Diamant", "Champion", "Arcade Night", "places restantes"] {
            assert!(texts.iter().all(|t| !t.contains(invented)), "{invented}");
        }
    }

    #[test]
    fn every_tab_and_the_collapse_button_are_clickable() {
        let scene = scene(&mockup(), &PanelState::default(), 1.25);
        for tab in [Tab::Home, Tab::Rankings, Tab::RocketLeague, Tab::Parties, Tab::More] {
            let (x, y) = center(&scene, Action::SelectTab(tab));
            assert_eq!(scene.hit(x, y), Some(Action::SelectTab(tab)));
        }
        let (x, y) = center(&scene, Action::Collapse);
        assert_eq!(scene.hit(x, y), Some(Action::Collapse));
    }

    #[test]
    fn closing_a_card_hides_its_body_and_flips_its_chevron() {
        let mut state = PanelState::default();
        state.toggle(Card::Voice);
        let scene = scene(&mockup(), &state, 1.0);
        assert!(!scene.texts().contains(&"Joon"));
        assert_eq!(scene.avatar_urls().count(), 0);
        state.toggle(Card::Voice);
        assert!(state.closed_cards.is_empty());
    }

    #[test]
    fn offline_and_missing_config_are_explained_not_hidden() {
        let offline = Snapshot {
            link: Link::Offline(Offline::Rejected),
            total: None,
            details: Details::Failed(Offline::Rejected),
        };
        assert!(scene(&offline, &PanelState::default(), 1.0).texts().iter().any(|t| t.contains("Jeton refusé")));

        let missing = Snapshot { link: Link::NotConfigured("token manquant".into()), ..Snapshot::default() };
        let texts = scene(&missing, &PanelState::default(), 1.0).texts().join("\n");
        assert!(texts.contains("token manquant") && texts.contains("C:\\overlay.toml"));
    }

    #[test]
    fn long_lists_scroll_and_never_draw_outside_the_viewport() {
        let crowd = (0..30).map(|i| member(&i.to_string(), &format!("Joueur {i}"))).collect();
        let snapshot = live(vec![VoiceChannel { id: "1".into(), name: "Salon".into(), members: crowd }]);
        let top = scene(&snapshot, &PanelState::default(), 1.5);
        assert!(top.max_scroll() > 0);

        let state = PanelState { scroll: top.max_scroll(), ..PanelState::default() };
        let bottom = scene(&snapshot, &state, 1.5);
        assert!(bottom.texts().contains(&"Joueur 29"));
        assert!(!bottom.texts().contains(&"Joueur 0"));
        let content_top = (CONTENT_TOP * 1.5).round() as i32;
        for op in &bottom.ops {
            if let Op::Avatar { rect, .. } = op {
                assert!(rect.y >= content_top, "avatar sous l'en-tête : {rect:?}");
            }
        }
    }

    #[test]
    fn more_tab_offers_quit_and_reconnect_only_when_offline() {
        let state = PanelState { tab: Tab::More, ..PanelState::default() };
        let live_scene = scene(&mockup(), &state, 1.0);
        assert!(live_scene.hits.iter().any(|h| h.action == Action::Quit));
        assert!(!live_scene.hits.iter().any(|h| h.action == Action::Reconnect));

        let offline = Snapshot { link: Link::Offline(Offline::Network), ..Snapshot::default() };
        assert!(scene(&offline, &state, 1.0).hits.iter().any(|h| h.action == Action::Reconnect));
    }

    #[test]
    fn the_bubble_shows_the_count_and_expands_on_click() {
        let snapshot = mockup();
        let bubble = bubble_scene(28, 56, 1.0, &snapshot, false);
        assert_eq!(bubble.texts(), vec!["4"]);
        assert_eq!(bubble.hit(14, 28), Some(Action::Expand));
        let offline = Snapshot { link: Link::Offline(Offline::Network), total: Some(4), details: Details::Idle };
        assert_eq!(bubble_scene(28, 56, 1.0, &offline, false).texts(), vec!["–"]);
    }

    #[test]
    fn initials_fall_back_gracefully() {
        assert_eq!(initial("léo"), "L");
        assert_eq!(initial("★ Nox"), "N");
        assert_eq!(initial("★"), "?");
    }
}
