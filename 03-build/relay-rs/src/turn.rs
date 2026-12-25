use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use hmac::{Hmac, Mac};
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use subtle::ConstantTimeEq;

type HmacSha1 = Hmac<Sha1>;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct IceServer {
    pub urls: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub username: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub credential: Option<String>,
}

#[derive(Clone, Debug)]
pub struct TurnConfig {
    pub stun_urls: Vec<String>,
    pub turn_urls: Vec<String>,
    pub secret: Vec<u8>,
    pub ttl_sec: u64,
}

impl TurnConfig {
    pub fn from_env() -> Self {
        let stun_urls = std::env::var("STUN_URLS")
            .ok()
            .map(|s| split_urls(&s))
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| vec!["stun:stun.l.google.com:19302".to_string()]);

        let turn_urls = std::env::var("TURN_URLS")
            .ok()
            .map(|s| split_urls(&s))
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                vec![
                    "turn:127.0.0.1:3478?transport=udp".to_string(),
                    "turns:127.0.0.1:5349?transport=tcp".to_string(),
                ]
            });

        let secret = match std::env::var("TURN_SECRET") {
            Ok(s) if !s.trim().is_empty() => s.into_bytes(),
            _ => {
                // Ephemeral RAM-only CSPRNG secret when operator has not set TURN_SECRET.
                let mut buf = [0u8; 32];
                let _ = getrandom::fill(&mut buf);
                buf.to_vec()
            }
        };

        let ttl_sec = std::env::var("TURN_TTL_SEC")
            .ok()
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(600)
            .clamp(30, 86400);

        Self {
            stun_urls,
            turn_urls,
            secret,
            ttl_sec,
        }
    }
}

impl Drop for TurnConfig {
    fn drop(&mut self) {
        for b in &mut self.secret {
            *b = 0;
        }
    }
}

fn split_urls(raw: &str) -> Vec<String> {
    raw.split(',')
        .map(|p| p.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

pub fn now_unix_sec() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Mints STUN + ephemeral RFC-compatible HMAC-SHA1 TURN REST credentials.
/// username = "<expiry_unix>:<opaque_id>"
/// credential = base64(HMAC-SHA1(secret, username))
pub fn mint_ice_servers(cfg: &TurnConfig, now_sec: u64, room_hint: Option<&str>) -> (Vec<IceServer>, u64) {
    let expires_at = now_sec.saturating_add(cfg.ttl_sec);
    let mut rand_id = [0u8; 6];
    let _ = getrandom::fill(&mut rand_id);
    let tag = room_hint
        .filter(|s| !s.is_empty())
        .map(|s| {
            let clean: String = s
                .chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .take(8)
                .collect();
            if clean.is_empty() {
                "eph".to_string()
            } else {
                clean
            }
        })
        .unwrap_or_else(|| "eph".to_string());
    let username = format!("{}:{}-{}", expires_at, tag, hex::encode(rand_id));

    let mut mac = HmacSha1::new_from_slice(&cfg.secret).expect("HMAC-SHA1 accepts any key size");
    mac.update(username.as_bytes());
    let credential = B64.encode(mac.finalize().into_bytes());

    let mut servers = Vec::with_capacity(2);
    if !cfg.stun_urls.is_empty() {
        servers.push(IceServer {
            urls: cfg.stun_urls.clone(),
            username: None,
            credential: None,
        });
    }
    if !cfg.turn_urls.is_empty() {
        servers.push(IceServer {
            urls: cfg.turn_urls.clone(),
            username: Some(username),
            credential: Some(credential),
        });
    }
    (servers, expires_at)
}

/// Constant-time verification helper for ephemeral HMAC-SHA1 TURN credentials.
pub fn verify_turn_credential(secret: &[u8], username: &str, credential_b64: &str, now_sec: u64) -> bool {
    let mut parts = username.splitn(2, ':');
    let exp_str = match parts.next() {
        Some(s) => s,
        None => return false,
    };
    let _id = match parts.next() {
        Some(s) if !s.is_empty() => s,
        _ => return false,
    };
    let exp: u64 = match exp_str.parse() {
        Ok(v) => v,
        Err(_) => return false,
    };
    if exp < now_sec {
        return false;
    }
    let mut mac = match HmacSha1::new_from_slice(secret) {
        Ok(m) => m,
        Err(_) => return false,
    };
    mac.update(username.as_bytes());
    let expected = B64.encode(mac.finalize().into_bytes());
    expected.as_bytes().ct_eq(credential_b64.as_bytes()).into()
}
