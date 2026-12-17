use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Member {
    pub name: String,
    #[serde(default)]
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct VoiceChannel {
    pub name: String,
    pub members: Vec<Member>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePresence {
    pub total: u32,
    pub channels: Vec<VoiceChannel>,
    pub updated_at: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub struct VoiceCount {
    pub total: u32,
}

impl VoiceCount {
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }
}

impl VoicePresence {
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "total": 2,
        "channels": [
            { "name": "Salon Chill", "members": [
                { "name": "Joon", "avatar": "Ab3_-Ab3_-Ab3_-Ab3_-Ab" },
                { "name": "Léo", "avatar": null }
            ] }
        ],
        "updatedAt": "2026-12-17T20:00:00.000Z",
        "futureField": true
    }"#;

    #[test]
    fn parses_the_bot_payload_and_ignores_new_fields() {
        let presence = VoicePresence::parse(SAMPLE).unwrap();
        assert_eq!(presence.total, 2);
        assert_eq!(presence.channels[0].members[1].name, "Léo");
        assert_eq!(presence.channels[0].members[0].avatar.as_deref(), Some("Ab3_-Ab3_-Ab3_-Ab3_-Ab"));
        assert_eq!(presence.channels[0].members[1].avatar, None);
    }

    #[test]
    fn the_count_view_only_needs_the_total() {
        assert_eq!(VoiceCount::parse(r#"{"total":3,"updatedAt":"x"}"#).unwrap(), VoiceCount { total: 3 });
        assert_eq!(VoiceCount::parse(SAMPLE).unwrap().total, 2);
        assert!(VoiceCount::parse(r#"{"total":-1}"#).is_err());
    }

    #[test]
    fn rejects_a_payload_without_the_expected_shape() {
        assert!(VoicePresence::parse(r#"{"error":"Token invalide ou expiré"}"#).is_err());
        assert!(VoicePresence::parse("<html>").is_err());
    }
}
