pub mod rooms;
pub mod spake2plus;
pub mod turn;
pub mod ws;

use axum::body::Bytes;
use axum::extract::{ConnectInfo, Path, Query, State, WebSocketUpgrade};
use axum::http::{header, HeaderMap, Method, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use rooms::{
    new_token, validate_envelope_bytes, validate_slot, RateLimiter, Room, RoomStore,
};
use serde::Deserialize;
use serde_json::json;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{Mutex, RwLock};
use tower_http::cors::{Any, CorsLayer};
use turn::{mint_ice_servers, now_unix_sec, TurnConfig};

#[derive(Clone)]
pub struct AppState {
    pub store: Arc<RwLock<RoomStore>>,
    pub rates: Arc<Mutex<RateLimiter>>,
    pub turn: Arc<TurnConfig>,
    pub ttl_sec: u64,
}

impl AppState {
    pub fn new(ttl: Duration, max_rooms: usize, rate_max: u32, turn: TurnConfig) -> Self {
        Self {
            store: Arc::new(RwLock::new(RoomStore::new(ttl, max_rooms))),
            rates: Arc::new(Mutex::new(RateLimiter::new(rate_max))),
            turn: Arc::new(turn),
            ttl_sec: ttl.as_secs().max(1),
        }
    }

    pub fn spawn_sweeper(&self) -> tokio::task::JoinHandle<()> {
        let store = self.store.clone();
        let rates = self.rates.clone();
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_secs(10));
            loop {
                interval.tick().await;
                store.write().await.sweep_expired();
                rates.lock().await.sweep();
            }
        })
    }
}

struct MaybeConnectInfo(Option<SocketAddr>);

impl<S: Send + Sync> axum::extract::FromRequestParts<S> for MaybeConnectInfo {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        _state: &S,
    ) -> Result<Self, Self::Rejection> {
        Ok(Self(
            parts
                .extensions
                .get::<ConnectInfo<SocketAddr>>()
                .map(|ci| ci.0),
        ))
    }
}

fn trust_proxy_headers() -> bool {
    matches!(
        std::env::var("EPHEMERAL_TRUST_PROXY")
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase()
            .as_str(),
        "1" | "true" | "yes"
    )
}

fn client_ip(headers: &HeaderMap, addr: Option<SocketAddr>) -> String {
    if trust_proxy_headers() {
        if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
            if let Some(last) = xff.split(',').next_back().map(str::trim) {
                if !last.is_empty() {
                    return last.to_string();
                }
            }
        }
    }
    addr.map(|a| a.ip().to_string())
        .unwrap_or_else(|| "local".to_string())
}

async fn check_rate(state: &AppState, headers: &HeaderMap, addr: Option<SocketAddr>) -> bool {
    let ip = client_ip(headers, addr);
    state.rates.lock().await.allow(&ip)
}

fn json_err(code: StatusCode, msg: &str) -> Response {
    (
        code,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "error": msg })),
    )
        .into_response()
}

fn room_token_header(headers: &HeaderMap) -> &str {
    headers
        .get("x-room-token")
        .or_else(|| headers.get("x-panic-token"))
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
}

async fn health(State(state): State<AppState>) -> Response {
    let store = state.store.read().await;
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({
            "ok": true,
            "engine": "relay-rs",
            "zeroDisk": true,
            "ttlSec": state.ttl_sec,
            "rooms": store.rooms.len(),
            "wsClients": store.active_ws_clients(),
            "turnEnabled": !state.turn.turn_urls.is_empty(),
            "spake2p": true,
            "trickleIce": true,
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
struct IceQuery {
    room: Option<String>,
}

async fn get_ice(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Query(q): Query<IceQuery>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    let (servers, expires_at) =
        mint_ice_servers(&state.turn, now_unix_sec(), q.room.as_deref());
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({
            "iceServers": servers,
            "ttlSec": state.turn.ttl_sec,
            "expiresAt": expires_at,
        })),
    )
        .into_response()
}

async fn put_offer(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
    body: Bytes,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let env_json = match validate_envelope_bytes(&body) {
        Ok(s) => s,
        Err((code, msg)) => {
            return json_err(
                StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_REQUEST),
                msg,
            );
        }
    };
    let mut store = state.store.write().await;
    if let Some(existing) = store.rooms.get(&slot) {
        if existing.locked {
            return json_err(StatusCode::LOCKED, "room_locked");
        }
        let tok = room_token_header(&headers);
        if existing.offer.is_some() && !existing.token_matches(tok) {
            return json_err(StatusCode::CONFLICT, "slot_occupied");
        }
    } else {
        store.evict_if_needed();
    }
    let token = new_token();
    let room = store.rooms.entry(slot.clone()).or_insert_with(Room::new);
    room.offer = Some(env_json.clone());
    if room.creator_token.is_none() {
        room.creator_token = Some(token.clone());
    }
    if let Ok(env_val) = serde_json::from_str::<serde_json::Value>(&env_json) {
        let push = json!({ "type": "signal", "room": slot, "role": "host", "envelope": env_val })
            .to_string();
        for sub in &room.subscribers {
            if sub.role == "peer" {
                let _ = sub.tx.send(push.clone());
            }
        }
    }
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "ok": true, "token": token })),
    )
        .into_response()
}

async fn get_offer(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let store = state.store.read().await;
    match store.rooms.get(&slot).and_then(|r| r.offer.clone()) {
        Some(offer) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/json"),
                (header::CACHE_CONTROL, "no-store"),
            ],
            offer,
        )
            .into_response(),
        None => json_err(StatusCode::NOT_FOUND, "not_found"),
    }
}

async fn put_answer(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
    body: Bytes,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let env_json = match validate_envelope_bytes(&body) {
        Ok(s) => s,
        Err((code, msg)) => {
            return json_err(
                StatusCode::from_u16(code).unwrap_or(StatusCode::BAD_REQUEST),
                msg,
            );
        }
    };
    let mut store = state.store.write().await;
    let room = match store.rooms.get_mut(&slot) {
        Some(r) => r,
        None => return json_err(StatusCode::NOT_FOUND, "not_found"),
    };
    if room.locked {
        return json_err(StatusCode::LOCKED, "room_locked");
    }
    let token = new_token();
    room.answer = Some(env_json.clone());
    if room.peer_token.is_none() {
        room.peer_token = Some(token.clone());
    }
    if let Ok(env_val) = serde_json::from_str::<serde_json::Value>(&env_json) {
        let push = json!({ "type": "signal", "room": slot, "role": "peer", "envelope": env_val })
            .to_string();
        for sub in &room.subscribers {
            if sub.role == "host" {
                let _ = sub.tx.send(push.clone());
            }
        }
    }
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "ok": true, "token": token })),
    )
        .into_response()
}

async fn get_answer(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let mut store = state.store.write().await;
    let answer = match store.rooms.get_mut(&slot) {
        Some(r) => r.answer.take(),
        None => return (StatusCode::NO_CONTENT, [(header::CACHE_CONTROL, "no-store")]).into_response(),
    };
    match answer {
        Some(ans) => {
            if store
                .rooms
                .get(&slot)
                .map(|r| r.subscribers.is_empty())
                .unwrap_or(false)
            {
                if let Some(mut old) = store.rooms.remove(&slot) {
                    old.wipe();
                }
            }
            (
                StatusCode::OK,
                [
                    (header::CONTENT_TYPE, "application/json"),
                    (header::CACHE_CONTROL, "no-store"),
                ],
                ans,
            )
                .into_response()
        }
        None => (StatusCode::NO_CONTENT, [(header::CACHE_CONTROL, "no-store")]).into_response(),
    }
}

async fn delete_room(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let tok = room_token_header(&headers);
    let mut store = state.store.write().await;
    let authorized = match store.rooms.get(&slot) {
        Some(r) => r.token_matches(tok),
        None => return json_err(StatusCode::NOT_FOUND, "not_found"),
    };
    if !authorized {
        return json_err(StatusCode::FORBIDDEN, "forbidden");
    }
    store.nuke_room(&slot, "burn");
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "ok": true, "burned": true })),
    )
        .into_response()
}

async fn lock_room(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let tok = room_token_header(&headers);
    let mut store = state.store.write().await;
    let room = match store.rooms.get_mut(&slot) {
        Some(r) => r,
        None => return json_err(StatusCode::NOT_FOUND, "not_found"),
    };
    if !room.token_matches(tok) {
        return json_err(StatusCode::FORBIDDEN, "forbidden");
    }
    room.locked = true;
    let push = json!({ "type": "room-locked", "room": slot }).to_string();
    for sub in &room.subscribers {
        let _ = sub.tx.send(push.clone());
    }
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "ok": true, "locked": true })),
    )
        .into_response()
}

async fn nuke_room_http(
    State(state): State<AppState>,
    MaybeConnectInfo(peer): MaybeConnectInfo,
    headers: HeaderMap,
    Path(slot): Path<String>,
) -> Response {
    if !check_rate(&state, &headers, peer).await {
        return json_err(StatusCode::TOO_MANY_REQUESTS, "rate_limit");
    }
    if !validate_slot(&slot) {
        return json_err(StatusCode::BAD_REQUEST, "invalid_slot");
    }
    let tok = room_token_header(&headers);
    let mut store = state.store.write().await;
    let allowed = match store.rooms.get(&slot) {
        Some(r) => r.token_matches(tok),
        None => return json_err(StatusCode::NOT_FOUND, "not_found"),
    };
    if !allowed {
        return json_err(StatusCode::FORBIDDEN, "forbidden");
    }
    store.nuke_room(&slot, "panic");
    (
        StatusCode::OK,
        [(header::CACHE_CONTROL, "no-store")],
        Json(json!({ "ok": true, "nuked": true })),
    )
        .into_response()
}

async fn ws_route(State(state): State<AppState>, ws: WebSocketUpgrade) -> Response {
    ws.on_upgrade(move |socket| ws::handle_socket(socket, state))
}

pub fn build_router(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(Any)
        .allow_methods([Method::GET, Method::PUT, Method::POST, Method::DELETE, Method::OPTIONS])
        .allow_headers(Any);

    Router::new()
        .route("/health", get(health))
        .route("/ice", get(get_ice))
        .route("/ws", get(ws_route))
        .route("/room/{slot}/offer", put(put_offer).get(get_offer))
        .route("/room/{slot}/answer", put(put_answer).get(get_answer))
        .route("/room/{slot}/lock", post(lock_room))
        .route("/room/{slot}/nuke", post(nuke_room_http).delete(nuke_room_http))
        .route("/room/{slot}", delete(delete_room))
        .layer(cors)
        .with_state(state)
}
