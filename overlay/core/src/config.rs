use serde::Deserialize;
use std::fmt;

pub const ENV_API_URL: &str = "RIDGE_OVERLAY_API_URL";
pub const ENV_TOKEN: &str = "RIDGE_OVERLAY_TOKEN";
pub const ENV_CONFIG_PATH: &str = "RIDGE_OVERLAY_CONFIG";
pub const DEFAULT_API_URL: &str = "https://theridge.fr";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StreamView {
    Count,
    Full,
}

impl StreamView {
    pub fn as_query(self) -> &'static str {
        match self {
            Self::Count => "count",
            Self::Full => "full",
        }
    }
}

#[derive(Clone, PartialEq)]
pub struct Config {
    pub api_url: String,
    pub token: Option<String>,
    pub screen: usize,
    pub bubble_y: f32,
}

impl fmt::Debug for Config {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Config")
            .field("api_url", &self.api_url)
            .field("token", &self.token.as_ref().map(|_| "<masqué>"))
            .field("screen", &self.screen)
            .field("bubble_y", &self.bubble_y)
            .finish()
    }
}

#[derive(Debug, Deserialize, Default)]
#[serde(deny_unknown_fields)]
struct RawConfig {
    api_url: Option<String>,
    token: Option<String>,
    screen: Option<usize>,
    bubble_y: Option<f32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ConfigError {
    Syntax(String),
    InvalidApiUrl,
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Syntax(detail) => write!(f, "overlay.toml illisible : {detail}"),
            Self::InvalidApiUrl => write!(f, "api_url doit commencer par https:// (ou http://localhost)"),
        }
    }
}

impl Config {
    pub fn resolve(file_contents: &str, env: impl Fn(&str) -> Option<String>) -> Result<Self, ConfigError> {
        let raw: RawConfig = toml::from_str(file_contents).map_err(|e| ConfigError::Syntax(e.message().to_string()))?;
        let non_empty = |value: Option<String>| value.map(|v| v.trim().to_string()).filter(|v| !v.is_empty());

        let api_url = non_empty(env(ENV_API_URL))
            .or_else(|| non_empty(raw.api_url))
            .unwrap_or_else(|| DEFAULT_API_URL.to_string());
        let api_url = normalize_api_url(&api_url)?;
        let token = non_empty(env(ENV_TOKEN)).or_else(|| non_empty(raw.token));

        Ok(Self {
            api_url,
            token,
            screen: raw.screen.unwrap_or(0),
            bubble_y: raw.bubble_y.filter(|y| y.is_finite()).unwrap_or(0.4).clamp(0.0, 1.0),
        })
    }

    pub fn voice_stream_url(&self, view: StreamView) -> String {
        format!("{}/api/overlay/voice/stream?view={}", self.api_url, view.as_query())
    }

    pub fn cards_url(&self) -> String {
        format!("{}/api/overlay/cards", self.api_url)
    }

    pub fn avatar_url(&self, key: &str) -> String {
        format!("{}/api/overlay/avatar/{key}", self.api_url)
    }

    pub fn profile_url(&self) -> String {
        format!("{}/api/overlay/me", self.api_url)
    }

    pub fn login_start_url(&self, port: u16, challenge: &str) -> String {
        format!("{}/api/overlay/auth/start?port={port}&challenge={challenge}", self.api_url)
    }

    pub fn redeem_url(&self) -> String {
        format!("{}/api/overlay/auth/redeem", self.api_url)
    }

    pub fn logout_url(&self) -> String {
        format!("{}/api/overlay/auth/logout", self.api_url)
    }

    pub fn host(&self) -> &str {
        self.api_url.split_once("://").map_or(self.api_url.as_str(), |(_, rest)| rest)
    }
}

fn normalize_api_url(url: &str) -> Result<String, ConfigError> {
    let url = url.trim_end_matches('/');
    let local = ["http://localhost", "http://127.0.0.1"].iter().any(|prefix| {
        url == *prefix || url.starts_with(&format!("{prefix}:")) || url.starts_with(&format!("{prefix}/"))
    });
    if url.starts_with("https://") && url.len() > "https://".len() || local {
        Ok(url.to_string())
    } else {
        Err(ConfigError::InvalidApiUrl)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn no_env(_: &str) -> Option<String> {
        None
    }

    #[test]
    fn reads_a_complete_file() {
        let config = Config::resolve(
            r#"
                api_url = "https://theridge.fr/"
                token = "abc"
                screen = 1
                bubble_y = 0.25
            "#,
            no_env,
        )
        .unwrap();
        assert_eq!(config.api_url, "https://theridge.fr");
        assert_eq!(
            config.voice_stream_url(StreamView::Count),
            "https://theridge.fr/api/overlay/voice/stream?view=count"
        );
        assert_eq!(config.voice_stream_url(StreamView::Full), "https://theridge.fr/api/overlay/voice/stream?view=full");
        assert_eq!(config.cards_url(), "https://theridge.fr/api/overlay/cards");
        assert_eq!(config.profile_url(), "https://theridge.fr/api/overlay/me");
        assert_eq!(
            config.login_start_url(51234, "abc"),
            "https://theridge.fr/api/overlay/auth/start?port=51234&challenge=abc"
        );
        assert_eq!(config.avatar_url("k"), "https://theridge.fr/api/overlay/avatar/k");
        assert_eq!(config.host(), "theridge.fr");
        assert_eq!((config.screen, config.bubble_y), (1, 0.25));
    }

    #[test]
    fn defaults_and_clamps() {
        let config = Config::resolve("api_url = \"https://a.fr\"\ntoken = \"t\"\nbubble_y = 3.0", no_env).unwrap();
        assert_eq!(config.bubble_y, 1.0);
        assert_eq!(config.screen, 0);
    }

    #[test]
    fn environment_wins_over_the_file() {
        let env = |key: &str| match key {
            ENV_API_URL => Some("https://staging.theridge.fr".into()),
            ENV_TOKEN => Some(" env-token ".into()),
            _ => None,
        };
        let config = Config::resolve("api_url = \"https://theridge.fr\"\ntoken = \"file\"", env).unwrap();
        assert_eq!(config.api_url, "https://staging.theridge.fr");
        assert_eq!(config.token.as_deref(), Some("env-token"));
    }

    #[test]
    fn works_from_environment_alone() {
        let env = |key: &str| match key {
            ENV_API_URL => Some("http://localhost:3001".into()),
            ENV_TOKEN => Some("t".into()),
            _ => None,
        };
        assert!(Config::resolve("", env).is_ok());
    }

    #[test]
    fn no_file_at_all_targets_the_ridge_and_waits_for_a_discord_login() {
        let config = Config::resolve("", no_env).unwrap();
        assert_eq!(config.api_url, DEFAULT_API_URL);
        assert_eq!(config.token, None);
        assert_eq!(config.host(), "theridge.fr");
        let blank = Config::resolve("api_url = \"  \"\ntoken = \"  \"", no_env).unwrap();
        assert_eq!((blank.api_url.as_str(), blank.token), (DEFAULT_API_URL, None));
        let staging = Config::resolve("api_url = \"https://staging.theridge.fr\"", no_env).unwrap();
        assert_eq!((staging.host(), staging.token.as_deref()), ("staging.theridge.fr", None));
    }

    #[test]
    fn rejects_unsafe_values() {
        for url in ["http://theridge.fr", "ftp://a", "https://", "http://localhost.evil.fr"] {
            let text = format!("api_url = \"{url}\"\ntoken = \"t\"");
            assert_eq!(Config::resolve(&text, no_env), Err(ConfigError::InvalidApiUrl), "{url}");
        }
        assert!(matches!(Config::resolve("api_url = ", no_env), Err(ConfigError::Syntax(_))));
        assert!(matches!(Config::resolve("tokn = \"t\"", no_env), Err(ConfigError::Syntax(_))));
    }

    #[test]
    fn debug_never_prints_the_token() {
        let config = Config::resolve("api_url = \"https://a.fr\"\ntoken = \"super-secret\"", no_env).unwrap();
        assert!(!format!("{config:?}").contains("super-secret"));
    }
}
