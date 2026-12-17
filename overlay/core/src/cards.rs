use crate::presence::Member;
use crate::whole;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Deserializer};
use serde_json::Value;

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Section<T> {
    Ok {
        data: T,
    },
    Disabled,
    #[default]
    Error,
}

/// Une section illisible devient `Error` au lieu de faire échouer la réponse entière : les autres
/// cartes restent affichées quand le bot ajoute ou change un champ d'une seule d'entre elles.
impl<'de, T: DeserializeOwned> Deserialize<'de> for Section<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let value = Value::deserialize(deserializer)?;
        Ok(match value.get("status").and_then(Value::as_str) {
            Some("ok") => value
                .get("data")
                .and_then(|data| T::deserialize(data).ok())
                .map_or(Self::Error, |data| Self::Ok { data }),
            Some("disabled") => Self::Disabled,
            _ => Self::Error,
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct LeaderboardEntry {
    #[serde(default, deserialize_with = "whole::u32")]
    pub rank: u32,
    #[serde(default, deserialize_with = "whole::u64")]
    pub points: u64,
    #[serde(flatten)]
    pub member: Member,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Leaderboard {
    pub period: String,
    pub entries: Vec<LeaderboardEntry>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct RankRow {
    pub rank: String,
    #[serde(default, deserialize_with = "whole::u32")]
    pub mmr: u32,
    #[serde(flatten)]
    pub member: Member,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Playlist {
    pub label: String,
    pub rows: Vec<RankRow>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Tournament {
    pub name: String,
    pub format: String,
    pub when: String,
    pub open: bool,
    pub status: String,
    pub estimated: bool,
    #[serde(default, deserialize_with = "whole::u32")]
    pub registered_count: u32,
    pub registered: Vec<Member>,
    pub second_chance: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RocketLeague {
    #[serde(default, deserialize_with = "whole::u32")]
    pub linked_count: u32,
    pub playlists: Vec<Playlist>,
    pub updated: Option<String>,
    #[serde(default)]
    pub tournaments: Option<Vec<Tournament>>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Party {
    pub name: String,
    pub game: String,
    pub when: String,
    pub live: bool,
    #[serde(default, deserialize_with = "whole::optional_u32")]
    pub slots_left: Option<u32>,
    #[serde(default, deserialize_with = "whole::u32")]
    pub participant_count: u32,
    pub participants: Vec<Member>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct NextParty {
    pub party: Option<Party>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Challenge {
    pub title: String,
    pub goal: String,
    #[serde(default, deserialize_with = "whole::u32")]
    pub streak: u32,
    pub done_today: bool,
    pub completed: bool,
    pub next_milestone: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Challenges {
    pub challenges: Vec<Challenge>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum GameState {
    Live,
    Upcoming,
    #[serde(other)]
    Idle,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Game {
    pub name: String,
    pub state: GameState,
    pub detail: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Games {
    pub games: Vec<Game>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Cards {
    pub leaderboard: Section<Leaderboard>,
    pub rocket_league: Section<RocketLeague>,
    pub next_party: Section<NextParty>,
    pub challenges: Section<Challenges>,
    pub games: Section<Games>,
}

impl Cards {
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "leaderboard": { "status": "ok", "data": { "period": "Cette semaine", "entries": [
            { "rank": 1, "name": "Joon", "avatar": "Ab3_-Ab3_-Ab3_-Ab3_-Ab", "points": 2840 }
        ] } },
        "rocketLeague": { "status": "ok", "data": { "linkedCount": 4, "updated": "Relevé il y a 3 h", "playlists": [
            { "label": "Doubles", "rows": [ { "rank": "Champion I · Div. 2", "mmr": 1180, "name": "Nox", "avatar": null } ] }
        ], "tournaments": [ { "name": "2v2 Soccar", "format": "2v2", "when": "Aujourd'hui · 21:00", "open": true,
            "status": "Inscriptions ouvertes", "estimated": false, "registeredCount": 1,
            "registered": [ { "name": "Joon", "avatar": null } ], "secondChance": "Seconde chance 21:15 · 0 inscrit" } ] } },
        "nextParty": { "status": "ok", "data": { "party": { "name": "Arcade Night", "game": "Valorant",
            "when": "Aujourd'hui · 21:00", "live": false, "slotsLeft": 3, "participantCount": 2,
            "participants": [ { "name": "Léo", "avatar": null } ] } } },
        "challenges": { "status": "error" },
        "games": { "status": "ok", "data": { "games": [
            { "name": "Bingo", "state": "live", "detail": "4 joueurs" },
            { "name": "Quiz", "state": "paused", "detail": null }
        ] } },
        "updatedAt": "2026-12-17T20:00:00.000Z",
        "futureCard": { "status": "ok", "data": {} }
    }"#;

    #[test]
    fn parses_every_card_and_ignores_unknown_fields() {
        let cards = Cards::parse(SAMPLE).unwrap();
        let Section::Ok { data: leaderboard } = &cards.leaderboard else { panic!("classement") };
        assert_eq!(leaderboard.entries[0].member.name, "Joon");
        assert_eq!(leaderboard.entries[0].points, 2840);
        let Section::Ok { data: rl } = &cards.rocket_league else { panic!("rl") };
        assert_eq!(rl.playlists[0].rows[0].rank, "Champion I · Div. 2");
        let tournaments = rl.tournaments.as_ref().expect("tournois");
        assert_eq!((tournaments[0].registered_count, tournaments[0].registered[0].name.as_str()), (1, "Joon"));
        let Section::Ok { data: NextParty { party: Some(party) } } = &cards.next_party else { panic!("soirée") };
        assert_eq!((party.slots_left, party.participant_count), (Some(3), 2));
        assert_eq!(cards.challenges, Section::Error);
        let Section::Ok { data: games } = &cards.games else { panic!("jeux") };
        assert_eq!(games.games[1].state, GameState::Idle);
    }

    #[test]
    fn a_missing_or_unknown_section_is_an_error_not_a_crash() {
        let cards =
            Cards::parse(r#"{ "leaderboard": { "status": "disabled" }, "games": { "status": "nouveau" } }"#).unwrap();
        assert_eq!(cards.leaderboard, Section::Disabled);
        assert_eq!(cards.rocket_league, Section::Error);
        assert_eq!(cards.games, Section::Error);
        assert!(Cards::parse(r#"{"error":"Token invalide ou expiré"}"#).is_ok_and(|c| c.next_party == Section::Error));
        assert!(Cards::parse("<html>").is_err());
        let without =
            r#"{ "rocketLeague": { "status": "ok", "data": { "linkedCount": 0, "playlists": [], "updated": null } } }"#;
        let Section::Ok { data } = Cards::parse(without).unwrap().rocket_league else { panic!("rl") };
        assert_eq!(data.tournaments, None);
    }

    #[test]
    fn fractional_counts_and_a_broken_card_keep_the_others() {
        let cards = Cards::parse(
            r#"{
                "leaderboard": { "status": "ok", "data": { "period": "Cette semaine",
                    "entries": [ { "rank": 1, "points": 2840.5, "name": "Joon", "avatar": null } ] } },
                "nextParty": { "status": "ok", "data": { "party": { "name": "Soirée", "game": "RL", "when": "Demain",
                    "live": false, "slotsLeft": null, "participantCount": 2, "participants": [] } } },
                "games": { "status": "ok", "data": { "games": null } }
            }"#,
        )
        .unwrap();
        let Section::Ok { data: leaderboard } = &cards.leaderboard else { panic!("classement") };
        assert_eq!(leaderboard.entries[0].points, 2840);
        let Section::Ok { data: NextParty { party: Some(party) } } = &cards.next_party else { panic!("soirée") };
        assert_eq!(party.slots_left, None);
        assert_eq!(cards.games, Section::Error);
    }
}
