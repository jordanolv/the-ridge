use crate::badges::{self, Badge, Tone};
use crate::cards::{Challenges, GameState, Games, Leaderboard, NextParty, RocketLeague, Section, Tournament};
use crate::layout::Rect;
use crate::member::{
    Account, MemberSnapshot, Profile, ProfileChallenges, ProfileLevel, ProfileRocketLeague, ProfileState,
    ProfileTournaments,
};
use crate::presence::Member;
use crate::raster::Rgb;
use crate::status::{CardsState, Details, Link, Snapshot};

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
    pub const FLAG: &str = "\u{E7C1}";
    pub const PLAY: &str = "\u{E768}";
    pub const CONTACT: &str = "\u{E77B}";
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
    Challenges,
    Games,
    Profile,
}

impl Card {
    fn title(self) -> &'static str {
        match self {
            Self::Voice => "En vocal",
            Self::Rankings => "Classement The Ridge",
            Self::RocketLeague => "Rocket League",
            Self::NextParty => "Prochaine soirée",
            Self::Challenges => "Challenges en cours",
            Self::Games => "Jeux du jour",
            Self::Profile => "Mon profil",
        }
    }

    fn icon(self) -> &'static str {
        match self {
            Self::Voice => icon::MIC,
            Self::Rankings => icon::STAR,
            Self::RocketLeague => icon::GAME,
            Self::NextParty => icon::CALENDAR,
            Self::Challenges => icon::FLAG,
            Self::Games => icon::PLAY,
            Self::Profile => icon::CONTACT,
        }
    }

    fn badged_title_width(self) -> Option<f32> {
        match self {
            Self::RocketLeague => Some(118.0),
            Self::NextParty => Some(134.0),
            Self::Challenges => Some(160.0),
            Self::Games => Some(102.0),
            Self::Voice | Self::Rankings | Self::Profile => None,
        }
    }

    fn disabled(self) -> &'static str {
        match self {
            Self::RocketLeague => "Le suivi des ranks Rocket League n'est pas activé sur le bot.",
            _ => "Cette fonction n'est pas activée sur le bot.",
        }
    }
}

const NOT_PROVIDED: &str = "Le bot connecté ne fournit pas encore cette carte : il doit être mis à jour.";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Action {
    Expand,
    Collapse,
    SelectTab(Tab),
    ToggleCard(Card),
    Reconnect,
    SignIn,
    CancelSignIn,
    SignOut,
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
    Right,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Op {
    Fill { rect: Rect, color: Rgb, radius: f32 },
    Circle { cx: f32, cy: f32, r: f32, color: Rgb },
    Avatar { rect: Rect, key: Option<String>, initial: String },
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

    pub fn avatar_keys(&self) -> impl Iterator<Item = &str> {
        self.ops.iter().filter_map(|op| match op {
            Op::Avatar { key: Some(key), .. } => Some(key.as_str()),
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
    pub member: &'a MemberSnapshot,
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
        (Link::NotConfigured(_) | Link::SignedOut | Link::Offline(_), _) => AMBER,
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
            Op::Avatar { rect, key, initial } => Op::Avatar { rect: self.place(rect), key, initial },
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
    let cards: &[Card] = match state.tab {
        Tab::Home => &[Card::Voice, Card::Rankings, Card::RocketLeague, Card::NextParty, Card::Challenges, Card::Games],
        Tab::Rankings => &[Card::Rankings, Card::Challenges],
        Tab::RocketLeague => &[Card::RocketLeague],
        Tab::Parties => &[Card::NextParty, Card::Games],
        Tab::More => &[Card::Profile],
    };
    if state.tab != Tab::More && input.snapshot.link == Link::SignedOut {
        sign_in_block(&mut content, w, state, input);
    } else {
        for &card in cards {
            card_block(&mut content, w, card, state, input);
        }
    }
    if state.tab == Tab::More {
        more_block(&mut content, w, state, input);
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
        Link::Offline(_) | Link::NotConfigured(_) | Link::SignedOut => AMBER,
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
    let badge = if open { None } else { card_badge(card, input) };
    let title_room = badge.as_ref().and(card.badged_title_width());
    let title_w = title_room.unwrap_or(w - 2.0 * PAD - 86.0);
    body.push(text(s.rect(PAD + 46.0, top, title_w, CARD_HEADER_H), title, Font::Heading, TEXT));
    if let (Some(badge), Some(room)) = (badge, title_room) {
        badge_ops(&mut body, w, top, room, badge);
    }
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
            Card::Profile => profile_body(&mut body, w, input),
            _ => cards_body(&mut body, w, card, input, state.tab == Tab::Home),
        }
        body.y += 8.0;
    }

    content.y = body.y;
    card_frame(content, w, top);
    content.absorb(body);
    content.y += CARD_GAP;
}

const BADGE_GAP: f32 = 8.0;

fn section_data<T>(section: &Section<T>) -> Option<&T> {
    match section {
        Section::Ok { data } => Some(data),
        Section::Disabled | Section::Error => None,
    }
}

fn card_badge(card: Card, input: &PanelInput) -> Option<Badge> {
    if matches!(input.snapshot.link, Link::NotConfigured(_)) {
        return None;
    }
    let CardsState::Ready(cards) = &input.snapshot.cards else {
        return None;
    };
    match card {
        Card::Voice | Card::Rankings | Card::Profile => None,
        Card::RocketLeague => section_data(&cards.rocket_league).and_then(badges::rocket_league),
        Card::NextParty => section_data(&cards.next_party).and_then(badges::next_party),
        Card::Challenges => section_data(&cards.challenges).and_then(badges::challenges),
        Card::Games => section_data(&cards.games).and_then(badges::games),
    }
}

fn badge_ops(content: &mut Content, w: f32, top: f32, title_room: f32, badge: Badge) {
    let s = content.s;
    let left = PAD + 46.0 + title_room + BADGE_GAP;
    let right = w - PAD - 50.0;
    content.push(Op::Text {
        rect: s.rect(left, top, right - left, CARD_HEADER_H),
        text: badge.label,
        font: Font::Caption,
        color: MUTED,
        align: Align::Right,
        wrap: false,
    });
    if let Some(tone) = badge.tone {
        let color = match tone {
            Tone::Live => GREEN,
            Tone::Soon => ACCENT,
            Tone::ToDo => AMBER,
        };
        content.push(Op::Circle { cx: s.f(w - PAD - 42.0), cy: s.f(top + CARD_HEADER_H / 2.0), r: s.f(3.5), color });
    }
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
            content.push(Op::Avatar { rect: avatar, key: member.avatar.clone(), initial: initial(&member.name) });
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

fn coming_soon_lines(content: &mut Content, w: f32, caption: &str) {
    note(content, w, "Bientôt disponible", MUTED, 1.0);
    note(content, w, caption, MUTED, 2.0);
}

fn cards_body(content: &mut Content, w: f32, card: Card, input: &PanelInput, compact: bool) {
    if matches!(input.snapshot.link, Link::NotConfigured(_)) {
        return note(content, w, "Configuration manquante : voir la carte « En vocal ».", MUTED, 2.0);
    }
    let cards = match &input.snapshot.cards {
        CardsState::Idle | CardsState::Loading => return note(content, w, "Chargement…", MUTED, 1.0),
        CardsState::NotProvided => return coming_soon_lines(content, w, NOT_PROVIDED),
        CardsState::Failed(reason) => return note(content, w, reason.message(), AMBER, 2.0),
        CardsState::Ready(cards) => cards,
    };
    match card {
        Card::Voice | Card::Profile => {}
        Card::Rankings => section(content, w, card, &cards.leaderboard, leaderboard_body),
        Card::RocketLeague => {
            section(content, w, card, &cards.rocket_league, |c, w, rl| rocket_league_body(c, w, rl, compact))
        }
        Card::NextParty => section(content, w, card, &cards.next_party, next_party_body),
        Card::Challenges => section(content, w, card, &cards.challenges, challenges_body),
        Card::Games => section(content, w, card, &cards.games, games_body),
    }
}

fn section<T>(
    content: &mut Content,
    w: f32,
    card: Card,
    section: &Section<T>,
    body: impl FnOnce(&mut Content, f32, &T),
) {
    match section {
        Section::Ok { data } => body(content, w, data),
        Section::Disabled => coming_soon_lines(content, w, card.disabled()),
        Section::Error => note(content, w, "Données indisponibles pour le moment.", AMBER, 1.0),
    }
}

fn caption(content: &mut Content, w: f32, label: impl Into<String>, color: Rgb) {
    let s = content.s;
    content.push(text(s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, 22.0), label, Font::Caption, color));
    content.y += 22.0;
}

fn separator(content: &mut Content, w: f32) {
    let s = content.s;
    content.fill(s.rect(PAD + 14.0, content.y + 4.0, w - 2.0 * PAD - 28.0, 1.0), BORDER, 0.0);
    content.y += 10.0;
}

const RIGHT_COLUMN: f32 = 150.0;

struct Row<'a> {
    member: &'a Member,
    rank: Option<u32>,
    right: Option<(String, Rgb)>,
    right_below: Option<String>,
}

fn member_row(content: &mut Content, w: f32, row: Row) {
    let s = content.s;
    let height = if row.right_below.is_some() { 40.0 } else { 34.0 };
    let mut x = PAD + 16.0;
    if let Some(rank) = row.rank {
        content.push(Op::Text {
            rect: s.rect(x, content.y, 18.0, height),
            text: rank.to_string(),
            font: Font::Caption,
            color: MUTED,
            align: Align::Center,
            wrap: false,
        });
        x += 22.0;
    }
    let avatar = s.rect(x, content.y + (height - 24.0) / 2.0, 24.0, 24.0);
    content.push(Op::Avatar { rect: avatar, key: row.member.avatar.clone(), initial: initial(&row.member.name) });
    let name_x = x + 34.0;
    let right_x = w - PAD - 16.0 - RIGHT_COLUMN;
    let name_w = if row.right.is_some() { right_x - name_x - 8.0 } else { w - PAD - 16.0 - name_x };
    content.push(text(s.rect(name_x, content.y, name_w, height), row.member.name.clone(), Font::Body, TEXT));
    if let Some((label, color)) = row.right {
        let (top_h, below) = match row.right_below {
            Some(below) => (height / 2.0, Some(below)),
            None => (height, None),
        };
        let top = if below.is_some() { content.y + 2.0 } else { content.y };
        content.push(Op::Text {
            rect: s.rect(right_x, top, RIGHT_COLUMN, top_h - 2.0),
            text: label,
            font: Font::Caption,
            color,
            align: Align::Right,
            wrap: false,
        });
        if let Some(below) = below {
            content.push(Op::Text {
                rect: s.rect(right_x, content.y + top_h, RIGHT_COLUMN, top_h - 2.0),
                text: below,
                font: Font::Caption,
                color: MUTED,
                align: Align::Right,
                wrap: false,
            });
        }
    }
    content.y += height;
}

pub fn thousands(value: u64) -> String {
    let digits = value.to_string();
    let mut out = String::new();
    for (index, digit) in digits.chars().enumerate() {
        if index > 0 && (digits.len() - index).is_multiple_of(3) {
            out.push('\u{a0}');
        }
        out.push(digit);
    }
    out
}

fn plural(count: u32, one: &str, many: &str) -> String {
    format!("{count} {}", if count > 1 { many } else { one })
}

fn leaderboard_body(content: &mut Content, w: f32, leaderboard: &Leaderboard) {
    caption(content, w, format!("{} · points d'activité", leaderboard.period), MUTED);
    if leaderboard.entries.is_empty() {
        return note(content, w, "Aucun point d'activité pour l'instant.", MUTED, 1.0);
    }
    for entry in &leaderboard.entries {
        let points = format!("{} pts", thousands(entry.points));
        member_row(
            content,
            w,
            Row { member: &entry.member, rank: Some(entry.rank), right: Some((points, TEXT)), right_below: None },
        );
    }
}

const COMPACT_RANK_ROWS: usize = 3;

fn rocket_league_body(content: &mut Content, w: f32, rl: &RocketLeague, compact: bool) {
    if rl.linked_count == 0 {
        return note(content, w, "Aucun compte Epic lié pour l'instant : /rl lier sur Discord.", MUTED, 2.0);
    }
    let ranked: Vec<_> = rl.playlists.iter().filter(|p| !p.rows.is_empty()).collect();
    if ranked.is_empty() {
        note(content, w, "Aucun rank classé connu pour l'instant.", MUTED, 1.0);
    }
    for (index, playlist) in ranked.iter().enumerate() {
        if index > 0 {
            separator(content, w);
        }
        caption(content, w, playlist.label.clone(), MUTED);
        let limit = if compact { COMPACT_RANK_ROWS } else { playlist.rows.len() };
        for row in playlist.rows.iter().take(limit) {
            let mmr = (!compact).then(|| format!("{} MMR", thousands(row.mmr.into())));
            member_row(
                content,
                w,
                Row { member: &row.member, rank: None, right: Some((row.rank.clone(), TEXT)), right_below: mmr },
            );
        }
    }
    let linked = plural(rl.linked_count, "compte lié", "comptes liés");
    let footer = match &rl.updated {
        Some(updated) => format!("{updated} · {linked}"),
        None => linked,
    };
    caption(content, w, footer, MUTED);
    if let Some(tournaments) = &rl.tournaments {
        tournaments_block(content, w, tournaments, compact);
    }
}

const NAMES_SHOWN: usize = 3;

pub fn registered_label(tournament: &Tournament) -> String {
    let count = plural(tournament.registered_count, "inscrit", "inscrits");
    if tournament.registered.is_empty() {
        return count;
    }
    let names: Vec<&str> = tournament.registered.iter().take(NAMES_SHOWN).map(|m| m.name.as_str()).collect();
    let hidden = tournament.registered_count.saturating_sub(names.len() as u32);
    let more = if hidden > 0 { format!(" +{hidden}") } else { String::new() };
    format!("{count} : {}{more}", names.join(", "))
}

fn tournaments_block(content: &mut Content, w: f32, tournaments: &[Tournament], compact: bool) {
    let s = content.s;
    separator(content, w);
    caption(content, w, "Tournois", MUTED);
    if tournaments.is_empty() {
        return note(content, w, "Aucun tournoi à venir.", MUTED, 1.0);
    }
    let shown = if compact { 1 } else { tournaments.len() };
    for (index, tournament) in tournaments.iter().take(shown).enumerate() {
        if index > 0 {
            content.y += 6.0;
        }
        let name_w = w - 2.0 * PAD - 32.0 - 50.0;
        content.push(text(s.rect(PAD + 16.0, content.y, name_w, 26.0), tournament.name.clone(), Font::Body, TEXT));
        content.push(Op::Text {
            rect: s.rect(w - PAD - 16.0 - 50.0, content.y, 50.0, 26.0),
            text: tournament.format.clone(),
            font: Font::Caption,
            color: MUTED,
            align: Align::Right,
            wrap: false,
        });
        content.y += 26.0;
        let when = if tournament.estimated {
            format!("{} · horaire estimé", tournament.when)
        } else {
            tournament.when.clone()
        };
        caption(content, w, when, ACCENT);
        caption(content, w, tournament.status.clone(), if tournament.open { GREEN } else { AMBER });
        caption(content, w, registered_label(tournament), MUTED);
        if let Some(second) = &tournament.second_chance {
            caption(content, w, second.clone(), MUTED);
        }
    }
    let hidden = tournaments.len().saturating_sub(shown);
    if hidden > 0 {
        caption(content, w, format!("+{hidden} dans l'onglet Rocket League"), MUTED);
    }
}

const PARTY_AVATARS: usize = 5;

fn next_party_body(content: &mut Content, w: f32, next: &NextParty) {
    let s = content.s;
    let Some(party) = &next.party else {
        return note(content, w, "Aucune soirée prévue pour l'instant.", MUTED, 1.0);
    };
    content.push(text(
        s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, 26.0),
        party.name.clone(),
        Font::Heading,
        TEXT,
    ));
    content.y += 26.0;
    caption(content, w, party.game.clone(), MUTED);
    caption(content, w, party.when.clone(), if party.live { GREEN } else { ACCENT });
    let slots = match party.slots_left {
        Some(0) => "Complet".to_string(),
        Some(left) => plural(left, "place restante", "places restantes"),
        None => String::new(),
    };
    let registered = plural(party.participant_count, "inscrit", "inscrits");
    caption(content, w, if slots.is_empty() { registered } else { format!("{registered} · {slots}") }, MUTED);
    if party.participants.is_empty() {
        return;
    }
    content.y += 4.0;
    let mut x = PAD + 16.0;
    for member in party.participants.iter().take(PARTY_AVATARS) {
        content.push(Op::Avatar {
            rect: s.rect(x, content.y, 26.0, 26.0),
            key: member.avatar.clone(),
            initial: initial(&member.name),
        });
        x += 30.0;
    }
    let shown = party.participants.len().min(PARTY_AVATARS) as u32;
    if party.participant_count > shown {
        let more = format!("+{}", party.participant_count - shown);
        content.push(text(s.rect(x + 4.0, content.y, 60.0, 26.0), more, Font::Caption, MUTED));
    }
    content.y += 30.0;
}

fn challenges_body(content: &mut Content, w: f32, list: &Challenges) {
    let s = content.s;
    if list.challenges.is_empty() {
        return note(content, w, "Aucun défi en cours.", MUTED, 1.0);
    }
    for (index, challenge) in list.challenges.iter().enumerate() {
        if index > 0 {
            separator(content, w);
        }
        content.push(text(
            s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, 26.0),
            challenge.title.clone(),
            Font::Body,
            TEXT,
        ));
        content.y += 26.0;
        caption(content, w, challenge.goal.clone(), MUTED);
        let streak = plural(challenge.streak, "jour", "jours");
        let (status, color) = if challenge.completed {
            ("Défi terminé".to_string(), GREEN)
        } else if challenge.done_today {
            (format!("\u{2713} Validé aujourd'hui · série de {streak}"), GREEN)
        } else {
            (format!("À valider aujourd'hui · série de {streak}"), AMBER)
        };
        caption(content, w, status, color);
        if let Some(milestone) = &challenge.next_milestone {
            caption(content, w, milestone.clone(), MUTED);
        }
    }
}

fn games_body(content: &mut Content, w: f32, games: &Games) {
    let s = content.s;
    if games.games.is_empty() {
        return note(content, w, "Aucun jeu programmé aujourd'hui.", MUTED, 1.0);
    }
    for game in &games.games {
        let (dot, state) = match game.state {
            GameState::Live => (GREEN, Some("En cours")),
            GameState::Upcoming => (ACCENT, Some("À venir")),
            GameState::Idle => (MUTED, None),
        };
        content.push(Op::Circle { cx: s.f(PAD + 22.0), cy: s.f(content.y + 13.0), r: s.f(4.0), color: dot });
        content.push(text(
            s.rect(PAD + 34.0, content.y, w - 2.0 * PAD - 50.0 - 90.0, 26.0),
            game.name.clone(),
            Font::Body,
            TEXT,
        ));
        if let Some(state) = state {
            content.push(Op::Text {
                rect: s.rect(w - PAD - 16.0 - 90.0, content.y, 90.0, 26.0),
                text: state.into(),
                font: Font::Caption,
                color: dot,
                align: Align::Right,
                wrap: false,
            });
        }
        content.y += 26.0;
        if let Some(detail) = &game.detail {
            content.push(text(
                s.rect(PAD + 34.0, content.y, w - 2.0 * PAD - 50.0, 20.0),
                detail.clone(),
                Font::Caption,
                MUTED,
            ));
            content.y += 22.0;
        }
        content.y += 4.0;
    }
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

fn sign_in_block(content: &mut Content, w: f32, state: &PanelState, input: &PanelInput) {
    let s = content.s;
    content.push(text(s.rect(PAD, content.y, w - 2.0 * PAD, 32.0), "Connecte-toi pour commencer", Font::Heading, TEXT));
    content.y += 36.0;
    if let Some(notice) = &input.member.notice {
        note(content, w, notice.message(), AMBER, 2.0);
    }
    if input.member.account == Account::SigningIn {
        note(content, w, "Termine la connexion dans ton navigateur, puis reviens ici.", MUTED, 2.0);
        content.y += 8.0;
        return button(content, w, "Annuler la connexion", Action::CancelSignIn, CARD, state);
    }
    note(
        content,
        w,
        "Connecte-toi avec ton compte Discord pour afficher le vocal, les classements, Rocket League, les soirées et ton profil. Il faut être membre du serveur The Ridge.",
        MUTED,
        4.0,
    );
    content.y += 8.0;
    button(content, w, "Se connecter avec Discord", Action::SignIn, ACCENT_BG, state);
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
    note(content, w, &format!("Configuration facultative : {}", input.config_location), MUTED, 3.0);
    content.y += 8.0;
    if matches!(input.snapshot.link, Link::Offline(_)) {
        button(content, w, "Reconnecter maintenant", Action::Reconnect, CARD, state);
    }
    if !matches!(input.snapshot.link, Link::NotConfigured(_)) {
        match input.member.account {
            Account::SignedOut => button(content, w, "Se connecter avec Discord", Action::SignIn, ACCENT_BG, state),
            Account::SigningIn => button(content, w, "Annuler la connexion", Action::CancelSignIn, CARD, state),
            Account::SignedIn { .. } => button(content, w, "Se déconnecter", Action::SignOut, CARD, state),
        }
    }
    button(content, w, "Quitter l'overlay", Action::Quit, DANGER_BG, state);
}

fn profile_body(content: &mut Content, w: f32, input: &PanelInput) {
    if matches!(input.snapshot.link, Link::NotConfigured(_)) {
        return note(content, w, "Configuration manquante : voir la carte « En vocal ».", MUTED, 2.0);
    }
    if let Some(notice) = &input.member.notice {
        note(content, w, notice.message(), AMBER, 2.0);
    }
    match &input.member.account {
        Account::SignedOut => {
            return note(
                content,
                w,
                "Connecte-toi avec Discord pour voir ton niveau, tes ranks, tes challenges et tes inscriptions aux tournois.",
                MUTED,
                3.0,
            )
        }
        Account::SigningIn => {
            return note(content, w, "Termine la connexion dans ton navigateur, puis reviens ici.", MUTED, 2.0)
        }
        Account::SignedIn { .. } => {}
    }
    let profile = match &input.member.profile {
        ProfileState::Idle | ProfileState::Loading => return note(content, w, "Chargement…", MUTED, 1.0),
        ProfileState::NotProvided => return coming_soon_lines(content, w, NOT_PROVIDED),
        ProfileState::Failed(reason) => return note(content, w, reason.message(), AMBER, 2.0),
        ProfileState::Ready(profile) => profile,
    };
    profile_sections(content, w, profile);
}

fn profile_sections(content: &mut Content, w: f32, profile: &Profile) {
    member_row(content, w, Row { member: &profile.member, rank: None, right: None, right_below: None });
    separator(content, w);
    profile_section(content, w, "Niveau", &profile.level, level_lines);
    separator(content, w);
    profile_section(content, w, "Rocket League", &profile.rocket_league, profile_rl_lines);
    separator(content, w);
    profile_section(content, w, "Mes challenges", &profile.challenges, profile_challenge_lines);
    separator(content, w);
    profile_section(content, w, "Mes tournois", &profile.tournaments, profile_tournament_lines);
}

fn profile_section<T>(
    content: &mut Content,
    w: f32,
    label: &str,
    section: &Section<T>,
    body: impl FnOnce(&mut Content, f32, &T),
) {
    caption(content, w, label, MUTED);
    match section {
        Section::Ok { data } => body(content, w, data),
        Section::Disabled => note(content, w, "Cette fonction n'est pas activée sur le bot.", MUTED, 1.0),
        Section::Error => note(content, w, "Données indisponibles pour le moment.", AMBER, 1.0),
    }
}

fn level_lines(content: &mut Content, w: f32, level: &ProfileLevel) {
    let s = content.s;
    let Some(progress) = &level.progress else {
        return note(content, w, "Aucune activité enregistrée pour l'instant.", MUTED, 1.0);
    };
    content.push(text(
        s.rect(PAD + 16.0, content.y, w - 2.0 * PAD - 32.0, 26.0),
        format!("Niveau {}", progress.level),
        Font::Heading,
        TEXT,
    ));
    content.y += 28.0;
    let track_w = w - 2.0 * PAD - 32.0;
    content.fill(s.rect(PAD + 16.0, content.y, track_w, 6.0), BORDER, s.f(3.0));
    let filled = track_w * progress.fraction();
    if filled >= 1.0 {
        content.fill(s.rect(PAD + 16.0, content.y, filled, 6.0), ACCENT, s.f(3.0));
    }
    content.y += 10.0;
    let xp = format!("{} / {} XP", thousands(progress.xp), thousands(progress.xp_required));
    caption(content, w, xp, MUTED);
}

fn profile_rl_lines(content: &mut Content, w: f32, rl: &ProfileRocketLeague) {
    let s = content.s;
    let Some(epic_name) = &rl.epic_name else {
        return note(content, w, "Aucun compte Epic lié : /rl lier sur Discord.", MUTED, 1.0);
    };
    caption(content, w, format!("Compte Epic : {epic_name}"), TEXT);
    if rl.ranks.is_empty() {
        return note(content, w, "Aucun rank classé connu pour l'instant.", MUTED, 1.0);
    }
    for rank in &rl.ranks {
        let right_x = w - PAD - 16.0 - RIGHT_COLUMN;
        content.push(text(
            s.rect(PAD + 16.0, content.y, right_x - PAD - 24.0, 40.0),
            rank.playlist.clone(),
            Font::Body,
            TEXT,
        ));
        content.push(Op::Text {
            rect: s.rect(right_x, content.y + 2.0, RIGHT_COLUMN, 18.0),
            text: rank.rank.clone(),
            font: Font::Caption,
            color: TEXT,
            align: Align::Right,
            wrap: false,
        });
        content.push(Op::Text {
            rect: s.rect(right_x, content.y + 20.0, RIGHT_COLUMN, 18.0),
            text: format!("{} MMR", thousands(rank.mmr.into())),
            font: Font::Caption,
            color: MUTED,
            align: Align::Right,
            wrap: false,
        });
        content.y += 40.0;
    }
    if let Some(updated) = &rl.updated {
        caption(content, w, updated.clone(), MUTED);
    }
}

fn profile_challenge_lines(content: &mut Content, w: f32, list: &ProfileChallenges) {
    if list.challenges.is_empty() {
        return note(content, w, "Aucun défi en cours.", MUTED, 1.0);
    }
    for challenge in &list.challenges {
        caption(content, w, challenge.title.clone(), TEXT);
        let validated = match challenge.validated {
            0 => "Aucune preuve validée".to_string(),
            1 => "1 preuve validée".to_string(),
            count => format!("{count} preuves validées"),
        };
        let color = if challenge.validated > 0 { GREEN } else { MUTED };
        caption(content, w, validated, color);
        caption(content, w, challenge.last.clone().unwrap_or_else(|| "Aucune preuve envoyée".into()), MUTED);
    }
}

fn profile_tournament_lines(content: &mut Content, w: f32, list: &ProfileTournaments) {
    if list.tournaments.is_empty() {
        return note(content, w, "Aucune inscription à un tournoi à venir.", MUTED, 1.0);
    }
    for tournament in &list.tournaments {
        caption(content, w, format!("{} · {}", tournament.name, tournament.format), TEXT);
        caption(content, w, tournament.when.clone(), ACCENT);
        caption(content, w, tournament.entry.clone(), GREEN);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cards::{Cards, Challenge, Game, LeaderboardEntry, Party, Playlist, RankRow};
    use crate::member::Notice;
    use crate::presence::{VoiceChannel, VoicePresence};
    use crate::status::Offline;

    fn member(key: &str, name: &str) -> Member {
        Member { name: name.into(), avatar: Some(format!("{key:_>22}")) }
    }

    fn live(channels: Vec<VoiceChannel>) -> Snapshot {
        let total = channels.iter().map(|c| c.members.len() as u32).sum();
        Snapshot {
            link: Link::Live,
            total: Some(total),
            details: Details::Ready(VoicePresence { total, channels, updated_at: String::new() }),
            cards: CardsState::NotProvided,
        }
    }

    fn mockup() -> Snapshot {
        live(vec![
            VoiceChannel {
                name: "Salon Chill".into(),
                members: vec![member("1", "Joon"), member("2", "Nox"), member("3", "Léo")],
            },
            VoiceChannel { name: "Salon Duo".into(), members: vec![member("4", "Max")] },
        ])
    }

    fn scene(snapshot: &Snapshot, state: &PanelState, scale: f32) -> Scene {
        let input = PanelInput {
            member: &MemberSnapshot::default(),
            snapshot,
            server: "theridge.fr",
            config_location: "C:\\overlay.toml",
        };
        panel_scene((380.0 * scale) as i32, (900.0 * scale) as i32, scale, state, &input)
    }

    fn whole_panel(snapshot: &Snapshot, state: &PanelState) -> String {
        let input = PanelInput {
            member: &MemberSnapshot::default(),
            snapshot,
            server: "theridge.fr",
            config_location: "C:\\overlay.toml",
        };
        panel_scene(380, 4000, 1.0, state, &input).texts().join("\n")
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
        assert_eq!(scene.avatar_keys().count(), 4);
    }

    #[test]
    fn cards_from_an_older_bot_show_no_invented_values() {
        let joined = whole_panel(&mockup(), &PanelState::default());
        let texts: Vec<&str> = joined.lines().collect();
        for title in
            ["Classement The Ridge", "Rocket League", "Prochaine soirée", "Challenges en cours", "Jeux du jour"]
        {
            assert!(texts.contains(&title));
        }
        assert_eq!(texts.iter().filter(|t| **t == "Bientôt disponible").count(), 5);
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
        assert_eq!(scene.avatar_keys().count(), 0);
        state.toggle(Card::Voice);
        assert!(state.closed_cards.is_empty());
    }

    #[test]
    fn offline_and_missing_config_are_explained_not_hidden() {
        let offline = Snapshot {
            link: Link::Offline(Offline::Rejected),
            total: None,
            details: Details::Failed(Offline::Rejected),
            cards: CardsState::Idle,
        };
        assert!(scene(&offline, &PanelState::default(), 1.0).texts().iter().any(|t| t.contains("refusé")));

        let missing = Snapshot { link: Link::NotConfigured("api_url invalide".into()), ..Snapshot::default() };
        let texts = scene(&missing, &PanelState::default(), 1.0).texts().join("\n");
        assert!(texts.contains("api_url invalide") && texts.contains("C:\\overlay.toml"));
    }

    #[test]
    fn long_lists_scroll_and_never_draw_outside_the_viewport() {
        let crowd = (0..30).map(|i| member(&i.to_string(), &format!("Joueur {i}"))).collect();
        let snapshot = live(vec![VoiceChannel { name: "Salon".into(), members: crowd }]);
        let only_voice = PanelState {
            closed_cards: vec![Card::Rankings, Card::RocketLeague, Card::NextParty, Card::Challenges, Card::Games],
            ..PanelState::default()
        };
        let top = scene(&snapshot, &only_voice, 1.5);
        assert!(top.max_scroll() > 0);

        let state = PanelState { scroll: top.max_scroll(), ..only_voice };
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
        let offline = Snapshot { link: Link::Offline(Offline::Network), total: Some(4), ..Snapshot::default() };
        assert_eq!(bubble_scene(28, 56, 1.0, &offline, false).texts(), vec!["–"]);
    }

    fn real_cards() -> Cards {
        Cards {
            leaderboard: Section::Ok {
                data: Leaderboard {
                    period: "Cette semaine".into(),
                    entries: vec![LeaderboardEntry { rank: 1, points: 2840, member: member("1", "Joon") }],
                },
            },
            rocket_league: Section::Ok {
                data: RocketLeague {
                    linked_count: 4,
                    updated: Some("Relevé il y a 3 h".into()),
                    tournaments: Some(vec![tournament("2v2 Soccar", 7, true), tournament("3v3 Hoops", 0, false)]),
                    playlists: (0..2)
                        .map(|p| Playlist {
                            label: ["Duel", "Doubles"][p].into(),
                            rows: (0..5)
                                .map(|i| RankRow {
                                    rank: format!("Diamant {i}"),
                                    mmr: 1000 + i,
                                    member: member(&i.to_string(), &format!("Pilote {p}{i}")),
                                })
                                .collect(),
                        })
                        .collect(),
                },
            },
            next_party: Section::Ok {
                data: NextParty {
                    party: Some(Party {
                        name: "Soirée Valo".into(),
                        game: "Valorant".into(),
                        when: "Aujourd'hui · 21:00".into(),
                        live: false,
                        slots_left: Some(3),
                        participant_count: 7,
                        participants: (0..5).map(|i| member(&i.to_string(), "Léo")).collect(),
                    }),
                },
            },
            challenges: Section::Ok {
                data: Challenges {
                    challenges: vec![Challenge {
                        title: "Pompes".into(),
                        goal: "Aujourd'hui : 12 pompes".into(),
                        streak: 4,
                        done_today: false,
                        completed: false,
                        next_milestone: None,
                    }],
                },
            },
            games: Section::Ok {
                data: Games {
                    games: vec![Game {
                        name: "Bingo".into(),
                        state: GameState::Live,
                        detail: Some("4 joueurs".into()),
                    }],
                },
            },
        }
    }

    fn tournament(name: &str, registered: u32, open: bool) -> Tournament {
        Tournament {
            name: name.into(),
            format: "2v2".into(),
            when: "Aujourd'hui · 21:00".into(),
            open,
            status: if open { "Inscriptions ouvertes" } else { "Commencé · seconde chance à 21:15" }.into(),
            estimated: !open,
            registered_count: registered,
            registered: (0..registered.min(5)).map(|i| member(&i.to_string(), &format!("Pilote {i}"))).collect(),
            second_chance: Some("Seconde chance 21:15 · 2 inscrits".into()),
        }
    }

    fn with_cards(cards: CardsState) -> Snapshot {
        Snapshot { cards, ..mockup() }
    }

    #[test]
    fn real_cards_show_the_bot_values_only() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        let texts = whole_panel(&snapshot, &PanelState::default());
        for expected in [
            "Cette semaine · points d'activité",
            "2\u{a0}840 pts",
            "Diamant 2",
            "Relevé il y a 3 h · 4 comptes liés",
            "Soirée Valo",
            "Aujourd'hui · 21:00",
            "7 inscrits · 3 places restantes",
            "+2",
            "Pompes",
            "À valider aujourd'hui · série de 4 jours",
            "Bingo",
            "4 joueurs",
            "Tournois",
            "2v2 Soccar",
            "Inscriptions ouvertes",
            "7 inscrits : Pilote 0, Pilote 1, Pilote 2 +4",
            "Seconde chance 21:15 · 2 inscrits",
            "+1 dans l'onglet Rocket League",
        ] {
            assert!(texts.contains(expected), "{expected} absent de {texts}");
        }
        assert!(!texts.contains("Bientôt disponible"));
        assert!(!texts.contains("Diamant 3"), "l'accueil garde 3 lignes par playlist");
    }

    #[test]
    fn the_parties_tab_never_draws_an_empty_text() {
        let mut cards = real_cards();
        cards.games = Section::Ok {
            data: Games {
                games: vec![
                    Game { name: "Quiz".into(), state: GameState::Idle, detail: Some("Pas de quiz en cours".into()) },
                    Game { name: "Bingo".into(), state: GameState::Live, detail: Some("4 joueurs".into()) },
                ],
            },
        };
        let snapshot = with_cards(CardsState::Ready(Box::new(cards)));
        let scene = scene(&snapshot, &PanelState { tab: Tab::Parties, ..PanelState::default() }, 1.0);
        let texts = scene.texts();
        assert!(texts.iter().all(|t| !t.is_empty()), "texte vide dans {texts:?}");
        for expected in ["Quiz", "Pas de quiz en cours", "Bingo", "En cours", "4 joueurs"] {
            assert!(texts.contains(&expected), "{expected} absent de {texts:?}");
        }
    }

    #[test]
    fn the_rocket_league_tab_shows_every_row_with_its_mmr() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        let state = PanelState { tab: Tab::RocketLeague, ..PanelState::default() };
        let texts = whole_panel(&snapshot, &state);
        assert!(texts.contains("Diamant 4") && texts.contains("1\u{a0}004 MMR"));
        assert!(texts.contains("3v3 Hoops") && texts.contains("Aujourd'hui · 21:00 · horaire estimé"));
        assert!(texts.contains("0 inscrit") && !texts.contains("dans l'onglet"));
    }

    #[test]
    fn each_section_state_is_explained() {
        let cards = Cards {
            rocket_league: Section::Disabled,
            leaderboard: Section::Error,
            next_party: Section::Ok { data: NextParty { party: None } },
            ..Cards::default()
        };
        let texts = whole_panel(&with_cards(CardsState::Ready(Box::new(cards))), &PanelState::default());
        assert!(texts.contains("n'est pas activé sur le bot"));
        assert!(texts.contains("Données indisponibles pour le moment."));
        assert!(texts.contains("Aucune soirée prévue pour l'instant."));

        let loading = whole_panel(&with_cards(CardsState::Loading), &PanelState::default());
        assert_eq!(loading.lines().filter(|t| *t == "Chargement…").count(), 5);
        let failed = whole_panel(&with_cards(CardsState::Failed(Offline::Network)), &PanelState::default());
        assert!(failed.contains("bot injoignable"));
    }

    #[test]
    fn tabs_regroup_the_cards() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        let cards = |tab| {
            let input =
                PanelInput { member: &MemberSnapshot::default(), snapshot: &snapshot, server: "", config_location: "" };
            let scene = panel_scene(380, 4000, 1.0, &PanelState { tab, ..PanelState::default() }, &input);
            scene
                .hits
                .iter()
                .filter_map(|hit| match hit.action {
                    Action::ToggleCard(card) => Some(card),
                    _ => None,
                })
                .collect::<Vec<_>>()
        };
        assert_eq!(cards(Tab::Home).len(), 6);
        assert_eq!(cards(Tab::Rankings), vec![Card::Rankings, Card::Challenges]);
        assert_eq!(cards(Tab::RocketLeague), vec![Card::RocketLeague]);
        assert_eq!(cards(Tab::Parties), vec![Card::NextParty, Card::Games]);
        assert_eq!(cards(Tab::More), vec![Card::Profile]);
    }

    fn more_tab(member: &MemberSnapshot, snapshot: &Snapshot) -> Scene {
        let input = PanelInput { member, snapshot, server: "theridge.fr", config_location: "" };
        panel_scene(380, 4000, 1.0, &PanelState { tab: Tab::More, ..PanelState::default() }, &input)
    }

    fn has_action(scene: &Scene, action: Action) -> bool {
        scene.hits.iter().any(|h| h.action == action)
    }

    #[test]
    fn signed_out_every_tab_offers_discord_login_instead_of_cards() {
        let snapshot = Snapshot { link: Link::SignedOut, ..Snapshot::default() };
        for tab in [Tab::Home, Tab::Rankings, Tab::RocketLeague, Tab::Parties] {
            let input = PanelInput {
                member: &MemberSnapshot::default(),
                snapshot: &snapshot,
                server: "theridge.fr",
                config_location: "",
            };
            let panel = panel_scene(380, 900, 1.0, &PanelState { tab, ..PanelState::default() }, &input);
            assert!(has_action(&panel, Action::SignIn), "{tab:?}");
            assert!(!panel.hits.iter().any(|h| matches!(h.action, Action::ToggleCard(_))), "{tab:?} : aucune carte");
            assert!(panel.texts().contains(&"Connecte-toi pour commencer"));
        }

        let waiting = MemberSnapshot { account: Account::SigningIn, ..MemberSnapshot::default() };
        let input = PanelInput { member: &waiting, snapshot: &snapshot, server: "theridge.fr", config_location: "" };
        let panel = panel_scene(380, 900, 1.0, &PanelState::default(), &input);
        assert!(has_action(&panel, Action::CancelSignIn) && !has_action(&panel, Action::SignIn));

        let ended = MemberSnapshot { notice: Some(Notice::SessionEnded), ..MemberSnapshot::default() };
        let input = PanelInput { member: &ended, snapshot: &snapshot, server: "theridge.fr", config_location: "" };
        let panel = panel_scene(380, 900, 1.0, &PanelState::default(), &input);
        assert!(panel.texts().contains(&Notice::SessionEnded.message()));
        let footer = panel.texts().join("\n");
        assert!(footer.contains("Non connecté · theridge.fr"));

        let more = more_tab(&MemberSnapshot::default(), &snapshot);
        assert!(has_action(&more, Action::SignIn) && has_action(&more, Action::Quit));
    }

    #[test]
    fn the_more_tab_offers_sign_in_cancel_or_sign_out() {
        let snapshot = mockup();
        let signed_out = more_tab(&MemberSnapshot::default(), &snapshot);
        assert!(has_action(&signed_out, Action::SignIn) && !has_action(&signed_out, Action::SignOut));
        assert!(signed_out.texts().iter().any(|t| t.starts_with("Connecte-toi avec Discord")));

        let waiting = MemberSnapshot { account: Account::SigningIn, ..MemberSnapshot::default() };
        let waiting = more_tab(&waiting, &snapshot);
        assert!(has_action(&waiting, Action::CancelSignIn) && !has_action(&waiting, Action::SignIn));

        let signed_in =
            MemberSnapshot { account: Account::SignedIn { name: "Joon".into() }, ..MemberSnapshot::default() };
        let signed_in = more_tab(&signed_in, &snapshot);
        assert!(has_action(&signed_in, Action::SignOut) && !has_action(&signed_in, Action::SignIn));
        assert!(signed_in.texts().contains(&"Chargement…"));

        let missing = Snapshot { link: Link::NotConfigured("api_url invalide".into()), ..Snapshot::default() };
        let missing = more_tab(&MemberSnapshot::default(), &missing);
        assert!(!has_action(&missing, Action::SignIn));
    }

    #[test]
    fn the_profile_card_shows_only_what_the_bot_sent() {
        let profile = crate::member::Profile::parse(
            r#"{ "member": { "name": "Joon", "avatar": null },
                "level": { "status": "ok", "data": { "progress": { "level": 12, "xp": 3400, "xpRequired": 9000 } } },
                "rocketLeague": { "status": "ok", "data": { "epicName": null, "ranks": [], "updated": null } },
                "challenges": { "status": "ok", "data": { "challenges": [ { "title": "Pompes", "validated": 2, "last": null } ] } },
                "tournaments": { "status": "disabled" } }"#,
        )
        .unwrap();
        let member = MemberSnapshot {
            account: Account::SignedIn { name: "Joon".into() },
            profile: ProfileState::Ready(Box::new(profile)),
            notice: None,
        };
        let scene = more_tab(&member, &mockup());
        let texts = scene.texts();
        for expected in [
            "Joon",
            "Niveau 12",
            "3\u{a0}400 / 9\u{a0}000 XP",
            "Aucun compte Epic lié : /rl lier sur Discord.",
            "Pompes",
            "2 preuves validées",
            "Aucune preuve envoyée",
            "Cette fonction n'est pas activée sur le bot.",
        ] {
            assert!(texts.contains(&expected), "{expected}");
        }
        assert!(texts.iter().all(|t| !t.contains("MMR")));
    }

    #[test]
    fn a_failed_login_is_explained_in_the_card() {
        let member = MemberSnapshot {
            notice: Some(crate::member::Notice::Login(crate::login::LoginFailure::NotMember)),
            ..MemberSnapshot::default()
        };
        let scene = more_tab(&member, &mockup());
        assert!(scene.texts().iter().any(|t| t.contains("pas membre du serveur")));
        assert!(has_action(&scene, Action::SignIn));
    }

    const ALL_CARDS: [Card; 6] =
        [Card::Voice, Card::Rankings, Card::RocketLeague, Card::NextParty, Card::Challenges, Card::Games];

    fn all_closed() -> PanelState {
        PanelState { closed_cards: ALL_CARDS.to_vec(), ..PanelState::default() }
    }

    fn header_badges(scene: &Scene) -> Vec<(Rect, &str)> {
        scene
            .ops
            .iter()
            .filter_map(|op| match op {
                Op::Text { rect, text, font: Font::Caption, align: Align::Right, .. } => Some((*rect, text.as_str())),
                _ => None,
            })
            .collect()
    }

    fn dots(scene: &Scene) -> Vec<Rgb> {
        scene
            .ops
            .iter()
            .filter_map(|op| match op {
                Op::Circle { color, .. } => Some(*color),
                _ => None,
            })
            .collect()
    }

    #[test]
    fn collapsed_cards_show_a_status_badge_from_the_bot_data() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        let scene = scene(&snapshot, &all_closed(), 1.0);
        let labels: Vec<&str> = header_badges(&scene).into_iter().map(|(_, label)| label).collect();
        assert_eq!(labels, vec!["21:00 · 7 inscrits", "Ce soir 21:00", "1 en cours", "Bingo en cours"]);
        let footer_dot = 1;
        assert_eq!(dots(&scene).len(), 4 + footer_dot);
        for color in [ACCENT, AMBER, GREEN] {
            assert!(dots(&scene).contains(&color), "{color:?}");
        }
    }

    #[test]
    fn an_open_card_keeps_its_title_alone() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        let texts = whole_panel(&snapshot, &PanelState::default());
        for badge in ["21:00 · 7 inscrits", "Ce soir 21:00", "1 en cours", "Bingo en cours"] {
            assert!(!texts.lines().any(|t| t == badge), "{badge}");
        }
    }

    #[test]
    fn badges_sit_between_the_title_and_the_chevron_at_every_scale() {
        let snapshot = with_cards(CardsState::Ready(Box::new(real_cards())));
        for scale in [1.0, 1.25, 1.5, 1.75, 2.0] {
            let scene = scene(&snapshot, &all_closed(), scale);
            let headings: Vec<Rect> = scene
                .ops
                .iter()
                .filter_map(|op| match op {
                    Op::Text { rect, font: Font::Heading, .. } => Some(*rect),
                    _ => None,
                })
                .collect();
            let chevrons: Vec<Rect> = scene
                .ops
                .iter()
                .filter_map(|op| match op {
                    Op::Text { rect, text, .. } if text == icon::CHEVRON_RIGHT && rect.y > 0 => Some(*rect),
                    _ => None,
                })
                .collect();
            for (badge, label) in header_badges(&scene) {
                let title = headings.iter().find(|t| t.y == badge.y).expect("titre de la carte");
                let chevron = chevrons.iter().find(|c| c.y == badge.y).expect("chevron de la carte");
                assert!(title.right() < badge.x, "{label} chevauche le titre à {scale}");
                assert!(badge.right() < chevron.x, "{label} chevauche le chevron à {scale}");
                assert!(badge.w as f32 >= 80.0 * scale, "{label} trop étroit à {scale}");
            }
            for op in &scene.ops {
                let Op::Circle { cx, cy, r, .. } = op else { continue };
                let Some(chevron) = chevrons.iter().find(|c| (c.y as f32) < *cy && *cy < c.bottom() as f32) else {
                    continue;
                };
                let badge = header_badges(&scene).into_iter().find(|(b, _)| b.y == chevron.y).expect("pastille").0;
                assert!(badge.right() as f32 <= cx - r && cx + r <= chevron.x as f32, "point mal placé à {scale}");
            }
        }
    }

    #[test]
    fn a_card_without_data_has_no_badge() {
        let empty = Cards {
            leaderboard: Section::Ok { data: Leaderboard { period: "Cette semaine".into(), entries: Vec::new() } },
            rocket_league: Section::Ok {
                data: RocketLeague { linked_count: 2, playlists: Vec::new(), updated: None, tournaments: None },
            },
            next_party: Section::Ok { data: NextParty { party: None } },
            challenges: Section::Ok { data: Challenges { challenges: Vec::new() } },
            games: Section::Ok { data: Games { games: Vec::new() } },
        };
        let unavailable = Cards { rocket_league: Section::Disabled, challenges: Section::Disabled, ..Cards::default() };
        let missing_config = Snapshot {
            link: Link::NotConfigured("api_url invalide".into()),
            ..with_cards(CardsState::Ready(Box::new(real_cards())))
        };
        for snapshot in [
            with_cards(CardsState::Ready(Box::new(empty))),
            with_cards(CardsState::Ready(Box::new(unavailable))),
            with_cards(CardsState::Loading),
            with_cards(CardsState::NotProvided),
            with_cards(CardsState::Failed(Offline::Network)),
            missing_config,
        ] {
            let scene = scene(&snapshot, &all_closed(), 1.0);
            assert_eq!(header_badges(&scene), Vec::new(), "{:?}", snapshot.cards);
            assert_eq!(dots(&scene).len(), 1, "seul le point du pied de panneau");
        }
    }

    #[test]
    fn thousands_use_a_non_breaking_space() {
        assert_eq!(thousands(7), "7");
        assert_eq!(thousands(2840), "2\u{a0}840");
        assert_eq!(thousands(1_234_567), "1\u{a0}234\u{a0}567");
    }

    #[test]
    fn initials_fall_back_gracefully() {
        assert_eq!(initial("léo"), "L");
        assert_eq!(initial("★ Nox"), "N");
        assert_eq!(initial("★"), "?");
    }
}
