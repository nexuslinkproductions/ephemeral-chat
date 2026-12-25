use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::time::{Duration, Instant};
use subtle::ConstantTimeEq;
use tokio::sync::mpsc;

pub const MAX_BODY: usize = 16 * 1024;
pub const MAX_WS_FRAME: usize = 64 * 1024;
pub const MAX_ICE_QUEUE: usize = 64;
pub const MAX_RATES: usize = 10_000;
pub const RATE_WINDOW: Duration = Duration::from_secs(60);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Envelope {
    pub v: u8,
    pub iv: String,
    pub ct: String,
}

pub fn validate_slot(slot: &str) -> bool {
    slot.len() == 64 && slot.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

pub fn is_valid_b64url(s: &str) -> bool {
    !s.is_empty()
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub fn validate_envelope_value(val: &Value, max_ct_bytes: usize) -> Result<Envelope, &'static str> {
    let obj = val.as_object().ok_or("bad_shape")?;
    for k in obj.keys() {
        if k == "__proto__" || k == "constructor" || k == "prototype" {
            return Err("pollution");
        }
    }
    if obj.get("v").and_then(|v| v.as_u64()) != Some(1) {
        return Err("bad_version");
    }
    let iv = obj.get("iv").and_then(|v| v.as_str()).ok_or("bad_iv")?;
    let ct = obj.get("ct").and_then(|v| v.as_str()).ok_or("bad_ct")?;
    if !is_valid_b64url(iv) || !is_valid_b64url(ct) {
        return Err("bad_b64url");
    }
    let iv_raw = URL_SAFE_NO_PAD.decode(iv).map_err(|_| "bad_iv")?;
    let ct_raw = URL_SAFE_NO_PAD.decode(ct).map_err(|_| "bad_ct")?;
    if iv_raw.len() < 12 || iv_raw.len() > 64 {
        return Err("bad_iv_len");
    }
    if ct_raw.len() < 16 || ct_raw.len() > max_ct_bytes {
        return Err("bad_ct_len");
    }
    Ok(Envelope {
        v: 1,
        iv: iv.to_string(),
        ct: ct.to_string(),
    })
}

pub fn validate_envelope_bytes(body: &[u8]) -> Result<String, (u16, &'static str)> {
    if body.len() > MAX_BODY {
        return Err((413, "too_large"));
    }
    let val: Value = serde_json::from_slice(body).map_err(|_| (400, "bad_json"))?;
    let env = validate_envelope_value(&val, MAX_BODY).map_err(|e| (400, e))?;
    serde_json::to_string(&env).map_err(|_| (400, "encode_error"))
}

pub fn new_token() -> String {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("OS CSPRNG unavailable");
    hex::encode(b)
}

pub fn ct_eq_str(a: &str, b: &str) -> bool {
    if a.is_empty() || b.is_empty() {
        return false;
    }
    a.as_bytes().ct_eq(b.as_bytes()).into()
}

pub fn zero_string(s: &mut String) {
    // Safety: writing ASCII zeros preserves valid UTF-8.
    unsafe {
        for b in s.as_bytes_mut() {
            *b = 0;
        }
    }
    s.clear();
}

#[derive(Clone, Debug)]
pub struct Subscriber {
    pub id: u64,
    pub role: String,
    pub tx: mpsc::UnboundedSender<String>,
}

pub struct Room {
    pub created_at: Instant,
    pub locked: bool,
    pub creator_token: Option<String>,
    pub peer_token: Option<String>,
    pub offer: Option<String>,
    pub answer: Option<String>,
    pub host_ice: Vec<Value>,
    pub peer_ice: Vec<Value>,
    pub spake_pending: Vec<(String, Value)>,
    pub subscribers: Vec<Subscriber>,
}

impl Room {
    pub fn new() -> Self {
        Self {
            created_at: Instant::now(),
            locked: false,
            creator_token: None,
            peer_token: None,
            offer: None,
            answer: None,
            host_ice: Vec::new(),
            peer_ice: Vec::new(),
            spake_pending: Vec::new(),
            subscribers: Vec::new(),
        }
    }

    pub fn token_matches(&self, candidate: &str) -> bool {
        let mut ok = false;
        if let Some(ref ct) = self.creator_token {
            if ct_eq_str(ct, candidate) {
                ok = true;
            }
        }
        if let Some(ref pt) = self.peer_token {
            if ct_eq_str(pt, candidate) {
                ok = true;
            }
        }
        ok
    }

    pub fn wipe(&mut self) {
        if let Some(ref mut s) = self.offer {
            zero_string(s);
        }
        self.offer = None;
        if let Some(ref mut s) = self.answer {
            zero_string(s);
        }
        self.answer = None;
        if let Some(ref mut s) = self.creator_token {
            zero_string(s);
        }
        self.creator_token = None;
        if let Some(ref mut s) = self.peer_token {
            zero_string(s);
        }
        self.peer_token = None;
        self.host_ice.clear();
        self.peer_ice.clear();
        self.spake_pending.clear();
        self.locked = true;
    }
}

impl Drop for Room {
    fn drop(&mut self) {
        self.wipe();
    }
}

pub struct RoomStore {
    pub rooms: HashMap<String, Room>,
    pub ttl: Duration,
    pub max_rooms: usize,
    pub next_sub_id: u64,
}

impl RoomStore {
    pub fn new(ttl: Duration, max_rooms: usize) -> Self {
        Self {
            rooms: HashMap::new(),
            ttl,
            max_rooms: max_rooms.max(1),
            next_sub_id: 1,
        }
    }

    pub fn alloc_sub_id(&mut self) -> u64 {
        let id = self.next_sub_id;
        self.next_sub_id = self.next_sub_id.wrapping_add(1).max(1);
        id
    }

    pub fn evict_if_needed(&mut self) {
        if self.rooms.len() < self.max_rooms {
            return;
        }
        if let Some(oldest_key) = self
            .rooms
            .iter()
            .min_by_key(|(_, r)| r.created_at)
            .map(|(k, _)| k.clone())
        {
            if let Some(mut old) = self.rooms.remove(&oldest_key) {
                old.wipe();
            }
        }
    }

    pub fn sweep_expired(&mut self) -> usize {
        let now = Instant::now();
        let expired: Vec<String> = self
            .rooms
            .iter()
            .filter(|(_, r)| now.duration_since(r.created_at) >= self.ttl)
            .map(|(k, _)| k.clone())
            .collect();
        let count = expired.len();
        for key in expired {
            if let Some(mut room) = self.rooms.remove(&key) {
                room.wipe();
            }
        }
        count
    }

    pub fn active_ws_clients(&self) -> usize {
        self.rooms.values().map(|r| r.subscribers.len()).sum()
    }

    /// Removes a room from RAM, broadcasts panic nuke payload to every subscriber, and wipes memory.
    pub fn nuke_room(&mut self, slot: &str, reason: &str) -> bool {
        if let Some(mut room) = self.rooms.remove(slot) {
            let msg = serde_json::json!({
                "type": "room-nuked",
                "room": slot,
                "reason": reason,
            })
            .to_string();
            for sub in room.subscribers.drain(..) {
                let _ = sub.tx.send(msg.clone());
            }
            room.wipe();
            true
        } else {
            false
        }
    }
}

struct RateBucket {
    count: u32,
    reset_at: Instant,
}

pub struct RateLimiter {
    buckets: HashMap<String, RateBucket>,
    max_per_window: u32,
}

impl RateLimiter {
    pub fn new(max_per_window: u32) -> Self {
        Self {
            buckets: HashMap::new(),
            max_per_window: max_per_window.max(1),
        }
    }

    pub fn allow(&mut self, ip: &str) -> bool {
        let now = Instant::now();
        let needs_reset = match self.buckets.get(ip) {
            None => true,
            Some(b) => now >= b.reset_at,
        };
        if needs_reset {
            if !self.buckets.contains_key(ip) && self.buckets.len() >= MAX_RATES {
                if let Some(k) = self.buckets.keys().next().cloned() {
                    self.buckets.remove(&k);
                }
            }
            self.buckets.insert(
                ip.to_string(),
                RateBucket {
                    count: 1,
                    reset_at: now + RATE_WINDOW,
                },
            );
            return true;
        }
        if let Some(b) = self.buckets.get_mut(ip) {
            b.count = b.count.saturating_add(1);
            b.count <= self.max_per_window
        } else {
            false
        }
    }

    pub fn sweep(&mut self) {
        let now = Instant::now();
        self.buckets.retain(|_, b| now < b.reset_at);
    }
}
