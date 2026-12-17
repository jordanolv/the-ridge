use serde::Deserialize;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceMember {
    pub id: String,
    pub name: String,
    pub avatar_url: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct VoiceChannel {
    pub id: String,
    pub name: String,
    pub members: Vec<VoiceMember>,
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

    pub fn avatar_urls(&self) -> impl Iterator<Item = &str> {
        self.channels.iter().flat_map(|c| c.members.iter().map(|m| m.avatar_url.as_str()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SAMPLE: &str = r#"{
        "total": 2,
        "channels": [
            { "id": "c1", "name": "Salon Chill", "members": [
                { "id": "1", "name": "Joon", "avatarUrl": "https://cdn.discordapp.com/avatars/1/a.png?size=64" },
                { "id": "2", "name": "Léo", "avatarUrl": "https://cdn.discordapp.com/embed/avatars/2.png" }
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
        assert_eq!(presence.avatar_urls().count(), 2);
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
