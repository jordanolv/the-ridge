use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::time::Duration;

pub const VERIFIER_BYTES: usize = 32;
pub const LOGIN_WINDOW: Duration = Duration::from_secs(5 * 60);
pub const MAX_REQUEST_HEAD: usize = 4096;

const BASE64URL: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

pub fn base64url(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = chunk.iter().enumerate().fold(0u32, |acc, (i, b)| acc | (u32::from(*b) << (16 - 8 * i)));
        for index in 0..=chunk.len() {
            out.push(BASE64URL[((n >> (18 - 6 * index)) & 0x3f) as usize] as char);
        }
    }
    out
}

pub fn challenge_for(verifier: &str) -> String {
    base64url(&Sha256::digest(verifier.as_bytes()))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LoopbackRequest {
    Ticket(String),
    Failed(LoginFailure),
    Other,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoginFailure {
    Denied,
    NotMember,
    Discord,
    Redeem,
    TimedOut,
    Browser,
}

impl LoginFailure {
    fn from_code(code: &str) -> Self {
        match code {
            "denied" => Self::Denied,
            "not_member" => Self::NotMember,
            _ => Self::Discord,
        }
    }

    pub fn message(self) -> &'static str {
        match self {
            Self::Denied => "Connexion annulée sur Discord.",
            Self::NotMember => "Ce compte Discord n'est pas membre du serveur The Ridge.",
            Self::Discord => "Discord n'a pas confirmé la connexion. Réessaie dans un instant.",
            Self::Redeem => "Le bot a refusé la connexion (lien expiré ?). Réessaie.",
            Self::TimedOut => "Connexion abandonnée : aucune réponse du navigateur après 5 minutes.",
            Self::Browser => "Impossible d'ouvrir le navigateur ou d'attendre sa réponse.",
        }
    }
}

fn query_value<'a>(query: &'a str, key: &str) -> Option<&'a str> {
    query.split('&').find_map(|pair| pair.split_once('=').filter(|(k, _)| *k == key).map(|(_, v)| v))
}

fn is_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || c == '_'
}

impl LoopbackRequest {
    pub fn parse(head: &str) -> Self {
        let mut parts = head.lines().next().unwrap_or_default().split(' ');
        let (Some("GET"), Some(target)) = (parts.next(), parts.next()) else { return Self::Other };
        let Some(query) = target.strip_prefix("/callback?") else { return Self::Other };
        if let Some(ticket) = query_value(query, "ticket").filter(|t| !t.is_empty() && t.chars().all(is_token_char)) {
            return Self::Ticket(ticket.to_string());
        }
        query_value(query, "error").map_or(Self::Other, |code| Self::Failed(LoginFailure::from_code(code)))
    }
}

pub fn loopback_response(status: &str, title: &str, message: &str) -> String {
    let body = format!(
        "<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><title>{title}</title>\
         <body style=\"font-family:Segoe UI,sans-serif;background:#161a22;color:#eef1f6;display:grid;place-items:center;height:100vh;margin:0\">\
         <main style=\"max-width:420px;text-align:center\"><h1 style=\"font-size:20px\">{title}</h1>\
         <p style=\"color:#8b93a3\">{message}</p></main></body></html>"
    );
    format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\n\
         Referrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

pub fn redeem_body(ticket: &str, verifier: &str) -> String {
    serde_json::json!({ "ticket": ticket, "verifier": verifier }).to_string()
}

#[derive(Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Redeemed {
    pub token: String,
    pub name: String,
}

impl std::fmt::Debug for Redeemed {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Redeemed").field("token", &"<masqué>").field("name", &self.name).finish()
    }
}

impl Redeemed {
    pub fn parse(json: &str) -> Option<Self> {
        serde_json::from_str::<Self>(json).ok().filter(|r| !r.token.is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64url_matches_rfc_4648_without_padding() {
        assert_eq!(base64url(b""), "");
        assert_eq!(base64url(b"f"), "Zg");
        assert_eq!(base64url(b"fo"), "Zm8");
        assert_eq!(base64url(b"foo"), "Zm9v");
        assert_eq!(base64url(b"foob"), "Zm9vYg");
        assert_eq!(base64url(&[0xfb, 0xff]), "-_8");
        assert_eq!(base64url(&[0u8; 32]).len(), 43);
    }

    #[test]
    fn challenge_is_the_pkce_s256_of_the_verifier() {
        assert_eq!(
            challenge_for("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn loopback_reads_only_the_callback_line() {
        assert_eq!(
            LoopbackRequest::parse("GET /callback?ticket=abc_D-9 HTTP/1.1\r\nHost: 127.0.0.1\r\n"),
            LoopbackRequest::Ticket("abc_D-9".into())
        );
        assert_eq!(
            LoopbackRequest::parse("GET /callback?error=not_member HTTP/1.1\r\n"),
            LoopbackRequest::Failed(LoginFailure::NotMember)
        );
        assert_eq!(
            LoopbackRequest::parse("GET /callback?error=denied HTTP/1.1"),
            LoopbackRequest::Failed(LoginFailure::Denied)
        );
        assert_eq!(
            LoopbackRequest::parse("GET /callback?error=autre HTTP/1.1"),
            LoopbackRequest::Failed(LoginFailure::Discord)
        );
        assert_eq!(LoopbackRequest::parse("GET /favicon.ico HTTP/1.1"), LoopbackRequest::Other);
        assert_eq!(LoopbackRequest::parse("POST /callback?ticket=abc HTTP/1.1"), LoopbackRequest::Other);
        assert_eq!(LoopbackRequest::parse("GET /callback?ticket=<script> HTTP/1.1"), LoopbackRequest::Other);
        assert_eq!(LoopbackRequest::parse(""), LoopbackRequest::Other);
    }

    #[test]
    fn redeemed_token_never_shows_in_debug() {
        let redeemed =
            Redeemed::parse(r#"{"token":"secret-jwt","expiresAt":"2027-03-17T00:00:00Z","name":"Joon"}"#).unwrap();
        assert_eq!(redeemed.name, "Joon");
        assert!(!format!("{redeemed:?}").contains("secret-jwt"));
        assert!(Redeemed::parse(r#"{"token":"","name":"Joon"}"#).is_none());
        assert!(Redeemed::parse("<html>").is_none());
    }

    #[test]
    fn redeem_body_is_json() {
        let body: serde_json::Value = serde_json::from_str(&redeem_body("t", "v")).unwrap();
        assert_eq!((body["ticket"].as_str(), body["verifier"].as_str()), (Some("t"), Some("v")));
    }
}
