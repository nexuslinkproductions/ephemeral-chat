use ephemeral_relay_rs::turn::TurnConfig;
use ephemeral_relay_rs::{build_router, AppState};
use std::net::SocketAddr;
use std::time::Duration;

#[tokio::main]
async fn main() {
    let host = std::env::var("HOST").unwrap_or_else(|_| "127.0.0.1".to_string());
    let port: u16 = std::env::var("PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(8787);
    let ttl_ms: u64 = std::env::var("TTL_MS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(120_000)
        .clamp(500, 300_000);
    let rate_max: u32 = std::env::var("RATE_MAX")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(120);
    let max_rooms: usize = std::env::var("MAX_ROOMS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(500);

    let turn = TurnConfig::from_env();
    let state = AppState::new(Duration::from_millis(ttl_ms), max_rooms, rate_max, turn);
    let _sweeper = state.spawn_sweeper();

    let addr: SocketAddr = format!("{host}:{port}")
        .parse()
        .expect("invalid HOST:PORT");
    let listener = tokio::net::TcpListener::bind(addr)
        .await
        .expect("failed to bind relay socket");

    eprintln!(
        "ephemeral-relay-rs listening on http://{addr} (ws://{addr}/ws, zero-disk RAM only, ttl={}s)",
        ttl_ms / 1000
    );

    let app = build_router(state);
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(async {
        let _ = tokio::signal::ctrl_c().await;
    })
    .await
    .expect("relay serve failed");
}
