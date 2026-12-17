use crate::cards::{Challenges, Game, GameState, Games, NextParty, RocketLeague};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    Live,
    Soon,
    ToDo,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Badge {
    pub label: String,
    pub tone: Option<Tone>,
}

impl Badge {
    fn new(label: impl Into<String>, tone: Option<Tone>) -> Self {
        Self { label: label.into(), tone }
    }
}

enum Moment<'a> {
    Today(&'a str),
    Tomorrow(&'a str),
    Later(&'a str),
}

fn moment(when: &str) -> Option<Moment<'_>> {
    let (day, time) = when.split_once(" · ")?;
    Some(match day {
        "Aujourd'hui" => Moment::Today(time),
        "Demain" => Moment::Tomorrow(time),
        _ => Moment::Later(day),
    })
}

const EVENING_HOUR: u32 = 18;

fn is_evening(time: &str) -> bool {
    time.split_once(':').and_then(|(hour, _)| hour.parse::<u32>().ok()).is_some_and(|hour| hour >= EVENING_HOUR)
}

fn capitalized(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map(|first| first.to_uppercase().chain(chars).collect()).unwrap_or_default()
}

fn plural(count: usize, one: &str, many: &str) -> String {
    format!("{count} {}", if count > 1 { many } else { one })
}

pub fn next_party(next: &NextParty) -> Option<Badge> {
    let party = next.party.as_ref()?;
    if party.live {
        return Some(Badge::new("En cours", Some(Tone::Live)));
    }
    match moment(&party.when) {
        Some(Moment::Today(time)) if is_evening(time) => Some(Badge::new(format!("Ce soir {time}"), Some(Tone::Soon))),
        Some(Moment::Today(time)) => Some(Badge::new(format!("Aujourd'hui {time}"), Some(Tone::Soon))),
        Some(Moment::Tomorrow(time)) => Some(Badge::new(format!("Demain {time}"), None)),
        Some(Moment::Later(day)) => Some(Badge::new(capitalized(day), None)),
        None => (!party.when.is_empty()).then(|| Badge::new(party.when.clone(), None)),
    }
}

pub fn rocket_league(rl: &RocketLeague) -> Option<Badge> {
    let tournament = rl.tournaments.as_ref()?.first()?;
    if !tournament.open {
        return Some(Badge::new("Tournoi en cours", Some(Tone::Live)));
    }
    let approx = if tournament.estimated { "~" } else { "" };
    let registered = tournament.registered_count as usize;
    match moment(&tournament.when)? {
        Moment::Today(time) if registered > 0 => Some(Badge::new(
            format!("{approx}{time} · {}", plural(registered, "inscrit", "inscrits")),
            Some(Tone::Soon),
        )),
        Moment::Today(time) => Some(Badge::new(format!("Tournoi {approx}{time}"), Some(Tone::Soon))),
        Moment::Tomorrow(time) => Some(Badge::new(format!("Demain {approx}{time}"), None)),
        Moment::Later(day) => Some(Badge::new(capitalized(day), None)),
    }
}

pub fn challenges(list: &Challenges) -> Option<Badge> {
    let active: Vec<_> = list.challenges.iter().filter(|c| !c.completed).collect();
    if active.is_empty() {
        let completed = list.challenges.len();
        return (completed > 0).then(|| Badge::new(plural(completed, "terminé", "terminés"), None));
    }
    let to_validate = active.iter().any(|c| !c.done_today);
    Some(Badge::new(format!("{} en cours", active.len()), to_validate.then_some(Tone::ToDo)))
}

pub fn games(list: &Games) -> Option<Badge> {
    let in_state = |state: GameState| list.games.iter().filter(move |g| g.state == state);
    let live: Vec<_> = in_state(GameState::Live).collect();
    if let [game] = live.as_slice() {
        return Some(Badge::new(format!("{} en cours", game.name), Some(Tone::Live)));
    }
    if !live.is_empty() {
        return Some(Badge::new(format!("{} en cours", live.len()), Some(Tone::Live)));
    }
    let upcoming: Vec<_> = in_state(GameState::Upcoming).collect();
    let starts_at = |game: &Game| game.detail.as_deref()?.strip_prefix("Aujourd'hui à ").map(str::to_owned);
    match upcoming.as_slice() {
        [] if list.games.is_empty() => None,
        [] => Some(Badge::new(plural(list.games.len(), "jeu", "jeux"), None)),
        [game] => Some(Badge::new(
            starts_at(game).map_or_else(|| format!("{} à venir", game.name), |time| format!("{} {time}", game.name)),
            Some(Tone::Soon),
        )),
        _ => Some(Badge::new(format!("{} à venir", upcoming.len()), Some(Tone::Soon))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::cards::{Challenge, Party, Tournament};

    fn badge(label: &str, tone: Option<Tone>) -> Option<Badge> {
        Some(Badge::new(label, tone))
    }

    fn party(when: &str, live: bool) -> NextParty {
        NextParty {
            party: Some(Party {
                name: "Soirée Valo".into(),
                game: "Valorant".into(),
                when: when.into(),
                live,
                slots_left: None,
                participant_count: 3,
                participants: Vec::new(),
            }),
        }
    }

    #[test]
    fn a_party_says_when_it_happens() {
        assert_eq!(next_party(&party("En cours", true)), badge("En cours", Some(Tone::Live)));
        assert_eq!(next_party(&party("Aujourd'hui · 21:00", false)), badge("Ce soir 21:00", Some(Tone::Soon)));
        assert_eq!(next_party(&party("Aujourd'hui · 18:00", false)), badge("Ce soir 18:00", Some(Tone::Soon)));
        assert_eq!(next_party(&party("Aujourd'hui · 14:30", false)), badge("Aujourd'hui 14:30", Some(Tone::Soon)));
        assert_eq!(next_party(&party("Demain · 21:00", false)), badge("Demain 21:00", None));
        assert_eq!(next_party(&party("ven. 19 déc. · 21:00", false)), badge("Ven. 19 déc.", None));
    }

    #[test]
    fn a_party_label_never_invents_a_date() {
        assert_eq!(next_party(&NextParty { party: None }), None);
        assert_eq!(next_party(&party("", false)), None);
        assert_eq!(next_party(&party("Bientôt", false)), badge("Bientôt", None));
    }

    fn rl(tournaments: Option<Vec<Tournament>>) -> RocketLeague {
        RocketLeague { linked_count: 4, playlists: Vec::new(), updated: None, tournaments }
    }

    fn tournament(when: &str, open: bool, estimated: bool, registered: u32) -> Tournament {
        Tournament {
            name: "2v2 Soccar".into(),
            format: "2v2".into(),
            when: when.into(),
            open,
            status: String::new(),
            estimated,
            registered_count: registered,
            registered: Vec::new(),
            second_chance: None,
        }
    }

    #[test]
    fn rocket_league_announces_the_next_tournament() {
        let one = |t| rocket_league(&rl(Some(vec![t])));
        assert_eq!(
            one(tournament("Aujourd'hui · 21:00", true, false, 4)),
            badge("21:00 · 4 inscrits", Some(Tone::Soon))
        );
        assert_eq!(
            one(tournament("Aujourd'hui · 21:00", true, false, 1)),
            badge("21:00 · 1 inscrit", Some(Tone::Soon))
        );
        assert_eq!(one(tournament("Aujourd'hui · 14:00", true, false, 0)), badge("Tournoi 14:00", Some(Tone::Soon)));
        assert_eq!(one(tournament("Aujourd'hui · 14:00", true, true, 0)), badge("Tournoi ~14:00", Some(Tone::Soon)));
        assert_eq!(
            one(tournament("Aujourd'hui · 14:00", false, false, 6)),
            badge("Tournoi en cours", Some(Tone::Live))
        );
        assert_eq!(one(tournament("Demain · 21:00", true, false, 2)), badge("Demain 21:00", None));
        assert_eq!(one(tournament("Demain · 14:00", true, true, 0)), badge("Demain ~14:00", None));
        assert_eq!(one(tournament("sam. 20 déc. · 21:00", true, false, 0)), badge("Sam. 20 déc.", None));
    }

    #[test]
    fn rocket_league_without_tournament_has_no_badge() {
        assert_eq!(rocket_league(&rl(None)), None);
        assert_eq!(rocket_league(&rl(Some(Vec::new()))), None);
        assert_eq!(rocket_league(&rl(Some(vec![tournament("Plus tard", true, false, 0)]))), None);
    }

    fn challenge(done_today: bool, completed: bool) -> Challenge {
        Challenge {
            title: "Pompes".into(),
            goal: String::new(),
            streak: 3,
            done_today,
            completed,
            next_milestone: None,
        }
    }

    fn list(challenges: Vec<Challenge>) -> Challenges {
        Challenges { challenges }
    }

    #[test]
    fn challenges_count_the_running_ones_and_flag_what_is_left_to_validate() {
        let done = challenge(true, false);
        let pending = challenge(false, false);
        let finished = challenge(false, true);
        assert_eq!(challenges(&list(vec![done.clone(), done.clone()])), badge("2 en cours", None));
        assert_eq!(challenges(&list(vec![done, pending, finished.clone()])), badge("2 en cours", Some(Tone::ToDo)));
        assert_eq!(challenges(&list(vec![finished.clone()])), badge("1 terminé", None));
        assert_eq!(challenges(&list(vec![finished.clone(), finished])), badge("2 terminés", None));
    }

    #[test]
    fn no_challenge_no_badge() {
        assert_eq!(challenges(&list(Vec::new())), None);
    }

    fn game(name: &str, state: GameState, detail: Option<&str>) -> Game {
        Game { name: name.into(), state, detail: detail.map(Into::into) }
    }

    fn games_of(list: Vec<Game>) -> Games {
        Games { games: list }
    }

    #[test]
    fn games_put_what_is_live_first() {
        let bingo = game("Bingo", GameState::Live, Some("4 joueurs"));
        let quiz = game("Quiz", GameState::Live, None);
        let idle = game("Quiz", GameState::Idle, Some("Pas de quiz en cours"));
        assert_eq!(games(&games_of(vec![bingo.clone(), idle.clone()])), badge("Bingo en cours", Some(Tone::Live)));
        assert_eq!(games(&games_of(vec![bingo, quiz])), badge("2 en cours", Some(Tone::Live)));

        let later = game("Bingo", GameState::Upcoming, Some("Aujourd'hui à 21:00"));
        assert_eq!(games(&games_of(vec![later.clone(), idle.clone()])), badge("Bingo 21:00", Some(Tone::Soon)));
        let unknown_time = game("Bingo", GameState::Upcoming, None);
        assert_eq!(games(&games_of(vec![unknown_time])), badge("Bingo à venir", Some(Tone::Soon)));
        let other = game("Quiz", GameState::Upcoming, Some("Aujourd'hui à 22:00"));
        assert_eq!(games(&games_of(vec![later, other])), badge("2 à venir", Some(Tone::Soon)));

        assert_eq!(games(&games_of(vec![idle.clone()])), badge("1 jeu", None));
        assert_eq!(games(&games_of(vec![idle.clone(), idle])), badge("2 jeux", None));
    }

    #[test]
    fn no_game_no_badge() {
        assert_eq!(games(&games_of(Vec::new())), None);
    }
}
