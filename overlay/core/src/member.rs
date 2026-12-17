use crate::cards::Section;
use crate::login::LoginFailure;
use crate::presence::Member;
use crate::status::Offline;
use crate::whole;
use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LevelProgress {
    #[serde(default, deserialize_with = "whole::u32")]
    pub level: u32,
    #[serde(default, deserialize_with = "whole::u64")]
    pub xp: u64,
    #[serde(default, deserialize_with = "whole::u64")]
    pub xp_required: u64,
}

impl LevelProgress {
    pub fn fraction(&self) -> f32 {
        if self.xp_required == 0 {
            return 0.0;
        }
        (self.xp as f32 / self.xp_required as f32).clamp(0.0, 1.0)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileLevel {
    pub progress: Option<LevelProgress>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileRank {
    pub playlist: String,
    pub rank: String,
    #[serde(default, deserialize_with = "whole::u32")]
    pub mmr: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileRocketLeague {
    pub epic_name: Option<String>,
    pub ranks: Vec<ProfileRank>,
    pub updated: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileChallenge {
    pub title: String,
    #[serde(default, deserialize_with = "whole::u32")]
    pub validated: u32,
    pub last: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileChallenges {
    pub challenges: Vec<ProfileChallenge>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileTournament {
    pub name: String,
    pub format: String,
    pub when: String,
    pub entry: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct ProfileTournaments {
    pub tournaments: Vec<ProfileTournament>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub member: Member,
    #[serde(default)]
    pub level: Section<ProfileLevel>,
    #[serde(default)]
    pub rocket_league: Section<ProfileRocketLeague>,
    #[serde(default)]
    pub challenges: Section<ProfileChallenges>,
    #[serde(default)]
    pub tournaments: Section<ProfileTournaments>,
}

impl Profile {
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Account {
    #[default]
    SignedOut,
    SigningIn,
    SignedIn {
        name: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum ProfileState {
    #[default]
    Idle,
    Loading,
    Ready(Box<Profile>),
    NotProvided,
    Failed(Offline),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Notice {
    Login(LoginFailure),
    SessionEnded,
    StorageFailed,
    LogoutUnconfirmed,
}

impl Notice {
    pub fn message(&self) -> &'static str {
        match self {
            Self::Login(failure) => failure.message(),
            Self::SessionEnded => "Session terminée (déconnexion ailleurs ou expiration) : reconnecte-toi.",
            Self::LogoutUnconfirmed => {
                "Déconnecté sur ce PC, mais le bot n'a pas confirmé la fin de la session : demande à un admin de la révoquer (dashboard)."
            }
            Self::StorageFailed => {
                "Connexion réussie, mais Windows n'a pas pu la mémoriser : elle sera perdue à la fermeture."
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct MemberSnapshot {
    pub account: Account,
    pub profile: ProfileState,
    pub notice: Option<Notice>,
}

#[derive(Debug)]
pub enum ProfileFetch {
    Loaded(Box<Profile>),
    NotProvided,
    SignedOut,
    Failed(Offline),
}

impl MemberSnapshot {
    pub fn apply(&mut self, fetch: ProfileFetch) {
        match fetch {
            ProfileFetch::Loaded(profile) => self.profile = ProfileState::Ready(profile),
            ProfileFetch::NotProvided => self.profile = ProfileState::NotProvided,
            ProfileFetch::SignedOut => {
                self.account = Account::SignedOut;
                self.profile = ProfileState::Idle;
                self.notice = Some(Notice::SessionEnded);
            }
            ProfileFetch::Failed(reason) => {
                if !matches!(self.profile, ProfileState::Ready(_)) {
                    self.profile = ProfileState::Failed(reason);
                }
            }
        }
    }

    pub fn signed_in(&self) -> bool {
        matches!(self.account, Account::SignedIn { .. })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "member": { "name": "Joon", "avatar": "Ab3_-Ab3_-Ab3_-Ab3_-Ab" },
        "level": { "status": "ok", "data": { "progress": { "level": 12, "xp": 340, "xpRequired": 900, "percent": 0.38 } } },
        "rocketLeague": { "status": "ok", "data": { "epicName": "JoonRL", "updated": "Relevé il y a 3 h",
            "ranks": [ { "playlist": "Doubles", "rank": "Diamant II · Div. 1", "mmr": 1050 } ] } },
        "challenges": { "status": "ok", "data": { "challenges": [ { "title": "Pompes", "validated": 2, "last": null } ] } },
        "tournaments": { "status": "disabled" },
        "updatedAt": "2026-12-17T20:00:00.000Z",
        "futureField": 1
    }"#;

    #[test]
    fn parses_the_profile_and_ignores_unknown_fields() {
        let profile = Profile::parse(SAMPLE).unwrap();
        assert_eq!(profile.member.name, "Joon");
        let Section::Ok { data: level } = &profile.level else { panic!("niveau") };
        let progress = level.progress.as_ref().unwrap();
        assert_eq!((progress.level, progress.xp, progress.xp_required), (12, 340, 900));
        assert!((progress.fraction() - 0.3777).abs() < 0.001);
        let Section::Ok { data: rl } = &profile.rocket_league else { panic!("rl") };
        assert_eq!(rl.ranks[0].mmr, 1050);
        assert_eq!(profile.tournaments, Section::Disabled);
        let bare = Profile::parse(r#"{ "member": { "name": "Léo" } }"#).unwrap();
        assert_eq!(bare.level, Section::Error);
    }

    #[test]
    fn reads_a_production_profile_with_fractional_voice_xp() {
        let profile = Profile::parse(
            r#"{
                "member": { "name": "Jordan", "avatar": null },
                "level": { "status": "ok", "data": { "progress": { "level": 23, "xp": 1234.5, "xpRequired": 3755, "percent": 0.33 } } },
                "rocketLeague": { "status": "ok", "data": { "epicName": "Jordan", "ranks": [], "updated": null } },
                "challenges": { "status": "ok", "data": { "challenges": [] } },
                "tournaments": { "status": "ok", "data": { "tournaments": [] } },
                "updatedAt": "2026-12-17T20:00:00.000Z"
            }"#,
        )
        .unwrap();
        let Section::Ok { data: level } = &profile.level else { panic!("niveau") };
        let progress = level.progress.as_ref().unwrap();
        assert_eq!((progress.level, progress.xp, progress.xp_required), (23, 1234, 3755));
        assert!(matches!(profile.rocket_league, Section::Ok { .. }));
        assert!(matches!(profile.tournaments, Section::Ok { .. }));
    }

    #[test]
    fn a_broken_section_only_hides_that_section() {
        let profile = Profile::parse(
            r#"{
                "member": { "name": "Jordan" },
                "level": { "status": "ok", "data": { "progress": null } },
                "rocketLeague": { "status": "ok", "data": { "epicName": null, "ranks": null, "updated": null } },
                "challenges": { "status": "ok" },
                "tournaments": null
            }"#,
        )
        .unwrap();
        assert_eq!(profile.level, Section::Ok { data: ProfileLevel { progress: None } });
        assert_eq!(profile.rocket_league, Section::Error);
        assert_eq!(profile.challenges, Section::Error);
        assert_eq!(profile.tournaments, Section::Error);
        assert!(Profile::parse(r#"{ "level": { "status": "disabled" } }"#).is_err(), "le membre reste obligatoire");
    }

    #[test]
    fn a_rejected_token_signs_the_member_out_and_says_why() {
        let mut snapshot = MemberSnapshot { account: Account::SignedIn { name: "Joon".into() }, ..Default::default() };
        snapshot.apply(ProfileFetch::Failed(Offline::Network));
        assert_eq!(snapshot.profile, ProfileState::Failed(Offline::Network));
        snapshot.apply(ProfileFetch::Loaded(Box::new(Profile::parse(SAMPLE).unwrap())));
        snapshot.apply(ProfileFetch::Failed(Offline::Network));
        assert!(matches!(snapshot.profile, ProfileState::Ready(_)));
        snapshot.apply(ProfileFetch::SignedOut);
        assert_eq!(snapshot.account, Account::SignedOut);
        assert_eq!(snapshot.profile, ProfileState::Idle);
        assert_eq!(snapshot.notice, Some(Notice::SessionEnded));
    }
}
