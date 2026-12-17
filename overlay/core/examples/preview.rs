use ridge_overlay_core::cards::Cards;
use ridge_overlay_core::layout::{self, LayoutSpec, Monitor, Rect, Shape};
use ridge_overlay_core::member::{Account, MemberSnapshot, Profile, ProfileState};
use ridge_overlay_core::presence::{Member, VoiceChannel, VoicePresence};
use ridge_overlay_core::raster::{apply_shape, Canvas, Rgb};
use ridge_overlay_core::status::{CardsState, Details, Link, Snapshot};
use ridge_overlay_core::view::{self, palette, Card, Op, PanelInput, PanelState, Scene, Tab};

const SAMPLE_PROFILE: &str = r#"{
    "member": { "name": "Joueur A", "avatar": null },
    "level": { "status": "ok", "data": { "progress": { "level": 12, "xp": 340, "xpRequired": 900 } } },
    "rocketLeague": { "status": "ok", "data": { "epicName": "JoueurA", "updated": "Relevé il y a 3 h",
        "ranks": [ { "playlist": "Doubles", "rank": "Diamant II · Div. 1", "mmr": 1050 } ] } },
    "challenges": { "status": "ok", "data": { "challenges": [
        { "title": "Pompes", "validated": 2, "last": "Preuve du 17/12 en attente de revue" } ] } },
    "tournaments": { "status": "ok", "data": { "tournaments": [
        { "name": "2v2 Soccar", "format": "2v2", "when": "Aujourd'hui · 21:00", "entry": "Inscrit" } ] } }
}"#;

const SAMPLE_CARDS: &str = r#"{
    "leaderboard": { "status": "ok", "data": { "period": "Cette semaine", "entries": [
        { "rank": 1, "name": "Joueur A", "avatar": null, "points": 1200 },
        { "rank": 2, "name": "Joueur B", "avatar": null, "points": 900 }
    ] } },
    "rocketLeague": { "status": "ok", "data": { "linkedCount": 2, "updated": "Relevé il y a 1 h", "playlists": [
        { "label": "Doubles", "rows": [ { "rank": "Rang A", "mmr": 1, "name": "Joueur A", "avatar": null } ] }
    ], "tournaments": [ { "name": "Tournoi", "format": "2v2", "when": "Aujourd'hui · 21:00", "open": true,
        "status": "Inscriptions ouvertes", "estimated": false, "registeredCount": 4, "registered": [],
        "secondChance": null } ] } },
    "nextParty": { "status": "ok", "data": { "party": { "name": "Soirée", "game": "Jeu", "when": "Aujourd'hui · 21:00",
        "live": false, "slotsLeft": null, "participantCount": 3, "participants": [] } } },
    "challenges": { "status": "ok", "data": { "challenges": [
        { "title": "Défi A", "goal": "Objectif", "streak": 2, "doneToday": false, "completed": false, "nextMilestone": null },
        { "title": "Défi B", "goal": "Objectif", "streak": 5, "doneToday": true, "completed": false, "nextMilestone": null }
    ] } },
    "games": { "status": "ok", "data": { "games": [ { "name": "Bingo", "state": "live", "detail": "Détail" } ] } }
}"#;

fn sample() -> Snapshot {
    let member = |name: &str| Member { name: name.into(), avatar: None };
    let channels = vec![
        VoiceChannel { name: "Salon Chill".into(), members: vec![member("Joon"), member("Nox"), member("Léo")] },
        VoiceChannel { name: "Salon Duo".into(), members: vec![member("Max")] },
    ];
    Snapshot {
        link: Link::Live,
        total: Some(4),
        details: Details::Ready(VoicePresence { total: 4, channels, updated_at: String::new() }),
        cards: CardsState::Ready(Box::new(Cards::parse(SAMPLE_CARDS).expect("exemple de cartes"))),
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
    let member = MemberSnapshot {
        account: Account::SignedIn { name: "Joueur A".into() },
        profile: ProfileState::Ready(Box::new(Profile::parse(SAMPLE_PROFILE).expect("exemple de profil"))),
        notice: None,
    };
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
    let collapsed =
        vec![Card::Voice, Card::Rankings, Card::RocketLeague, Card::NextParty, Card::Challenges, Card::Games];
    for (name, tab, closed_cards) in [
        ("home", Tab::Home, Vec::new()),
        ("home-collapsed", Tab::Home, collapsed),
        ("rankings", Tab::Rankings, Vec::new()),
        ("rocket-league", Tab::RocketLeague, Vec::new()),
        ("parties", Tab::Parties, Vec::new()),
        ("more", Tab::More, Vec::new()),
    ] {
        let state = PanelState { tab, closed_cards, ..PanelState::default() };
        let input = PanelInput {
            snapshot: &snapshot,
            member: &member,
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
