use crate::cards::Cards;
use crate::presence::VoicePresence;
use std::time::Duration;

pub const CARDS_REFRESH: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Link {
    NotConfigured(String),
    SignedOut,
    Connecting,
    Live,
    Offline(Offline),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Offline {
    Network,
    Rejected,
    ServerError,
    BadPayload,
}

impl Offline {
    pub fn from_status(code: u16) -> Self {
        match code {
            401 | 403 => Self::Rejected,
            _ => Self::ServerError,
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            Self::Network => "Hors ligne : bot injoignable. Nouvelle tentative automatique.",
            Self::Rejected => "Jeton d'overlay.toml refusé : retire-le pour te connecter avec Discord.",
            Self::ServerError => "Bot indisponible pour le moment. Nouvelle tentative automatique.",
            Self::BadPayload => {
                "Réponse illisible : mets l'overlay à jour si ça persiste. Nouvelle tentative automatique."
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum Details {
    #[default]
    Idle,
    Loading,
    Ready(VoicePresence),
    Failed(Offline),
}

#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub enum CardsState {
    #[default]
    Idle,
    Loading,
    Ready(Box<Cards>),
    NotProvided,
    Failed(Offline),
}

#[derive(Debug)]
pub enum CardsFetch {
    Loaded(Box<Cards>),
    NotProvided,
    Failed(Offline),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NextFetch {
    In(Duration),
    Backoff,
    Stop,
}

impl CardsState {
    pub fn apply(&mut self, fetch: CardsFetch) -> NextFetch {
        match fetch {
            CardsFetch::Loaded(cards) => {
                *self = Self::Ready(cards);
                NextFetch::In(CARDS_REFRESH)
            }
            CardsFetch::NotProvided => {
                *self = Self::NotProvided;
                NextFetch::Stop
            }
            CardsFetch::Failed(reason) => {
                if !matches!(self, Self::Ready(_)) {
                    *self = Self::Failed(reason);
                }
                NextFetch::Backoff
            }
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Snapshot {
    pub link: Link,
    pub total: Option<u32>,
    pub details: Details,
    pub cards: CardsState,
}

impl Default for Snapshot {
    fn default() -> Self {
        Self { link: Link::Connecting, total: None, details: Details::Idle, cards: CardsState::Idle }
    }
}

impl Snapshot {
    pub fn live_total(&self) -> Option<u32> {
        match self.link {
            Link::Live => self.total,
            _ => None,
        }
    }

    pub fn bubble_label(&self) -> String {
        match (&self.link, self.live_total()) {
            (Link::NotConfigured(_), _) => "!".into(),
            (Link::SignedOut, _) => "?".into(),
            (_, Some(total)) => total.to_string(),
            _ => "–".into(),
        }
    }

    pub fn voice_title(&self) -> String {
        match &self.details {
            Details::Ready(presence) => format!("En vocal · {}", presence.total),
            _ => "En vocal".into(),
        }
    }

    pub fn link_label(&self) -> &'static str {
        match self.link {
            Link::NotConfigured(_) => "Configuration invalide",
            Link::SignedOut => "Non connecté",
            Link::Connecting => "Connexion…",
            Link::Live => "En direct",
            Link::Offline(_) => "Hors ligne",
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn presence(total: u32) -> VoicePresence {
        VoicePresence { total, channels: vec![], updated_at: String::new() }
    }

    #[test]
    fn live_count_drives_the_bubble() {
        let snap = Snapshot { link: Link::Live, total: Some(4), ..Snapshot::default() };
        assert_eq!(snap.bubble_label(), "4");
        assert_eq!(snap.voice_title(), "En vocal");
    }

    #[test]
    fn the_title_counts_the_listed_members() {
        let snap =
            Snapshot { link: Link::Live, total: Some(4), details: Details::Ready(presence(3)), ..Snapshot::default() };
        assert_eq!(snap.voice_title(), "En vocal · 3");
    }

    #[test]
    fn a_stale_count_is_never_shown_as_live() {
        for link in [Link::Connecting, Link::Offline(Offline::Network)] {
            let snap = Snapshot { link, total: Some(4), ..Snapshot::default() };
            assert_eq!(snap.bubble_label(), "–");
            assert_eq!(snap.live_total(), None);
        }
    }

    #[test]
    fn missing_configuration_is_flagged() {
        let snap = Snapshot { link: Link::NotConfigured("api_url invalide".into()), ..Snapshot::default() };
        assert_eq!(snap.bubble_label(), "!");
        assert_eq!(snap.link_label(), "Configuration invalide");
        let signed_out = Snapshot { link: Link::SignedOut, total: Some(4), ..Snapshot::default() };
        assert_eq!((signed_out.bubble_label().as_str(), signed_out.link_label()), ("?", "Non connecté"));
    }

    #[test]
    fn cards_refresh_while_open_and_stop_on_an_older_bot() {
        let mut state = CardsState::Loading;
        assert_eq!(state.apply(CardsFetch::Failed(Offline::Network)), NextFetch::Backoff);
        assert_eq!(state, CardsState::Failed(Offline::Network));

        assert_eq!(state.apply(CardsFetch::Loaded(Box::default())), NextFetch::In(CARDS_REFRESH));
        assert!(matches!(state, CardsState::Ready(_)));

        assert_eq!(state.apply(CardsFetch::Failed(Offline::ServerError)), NextFetch::Backoff);
        assert!(matches!(state, CardsState::Ready(_)), "un rafraîchissement raté garde les dernières données reçues");

        assert_eq!(state.apply(CardsFetch::NotProvided), NextFetch::Stop);
        assert_eq!(state, CardsState::NotProvided);
    }

    #[test]
    fn http_status_maps_to_a_reason() {
        assert_eq!(Offline::from_status(401), Offline::Rejected);
        assert_eq!(Offline::from_status(503), Offline::ServerError);
    }
}
