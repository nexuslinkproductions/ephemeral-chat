use ephemeral_relay_rs::rooms::validate_envelope_bytes;
use ephemeral_relay_rs::spake2plus::{
    derive_slot_from_code, generate_short_code, normalize_short_code, point_size_bytes,
    Spake2pProver, Spake2pVerifier,
};
use ephemeral_relay_rs::turn::{mint_ice_servers, verify_turn_credential, TurnConfig};
use ephemeral_relay_rs::{build_router, AppState};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::{connect_async, tungstenite::Message};

async fn spawn_server() -> (String, String, tokio::task::JoinHandle<()>) {
    let turn = TurnConfig {
        stun_urls: vec!["stun:127.0.0.1:3478".to_string()],
        turn_urls: vec!["turn:127.0.0.1:3478?transport=udp".to_string()],
        secret: b"test-ephemeral-turn-secret-key".to_vec(),
        ttl_sec: 600,
    };
    let state = AppState::new(Duration::from_secs(60), 50, 200, turn);
    let app = build_router(state);
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    let http = format!("http://{addr}");
    let ws = format!("ws://{addr}/ws");
    let handle = tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });
    (http, ws, handle)
}

async fn recv_json<S>(rx: &mut S) -> Value
where
    S: StreamExt<Item = Result<Message, tokio_tungstenite::tungstenite::Error>> + Unpin,
{
    tokio::time::timeout(Duration::from_secs(3), async {
        while let Some(Ok(msg)) = rx.next().await {
            if let Message::Text(t) = msg {
                return serde_json::from_str::<Value>(&t).unwrap();
            }
        }
        panic!("ws stream closed unexpectedly");
    })
    .await
    .expect("timed out waiting for ws json")
}

#[test]
fn spake2p_six_char_pairing_match_and_mismatch() {
    let code = generate_short_code();
    let clean = normalize_short_code(&code).unwrap();
    assert_eq!(clean.len(), 6);
    assert_eq!(point_size_bytes(), 33);

    let slot = derive_slot_from_code(&code).unwrap();
    assert_eq!(slot.len(), 64);

    // Matching 6-char code succeeds with identical session keys & confirmation MACs.
    let prover = Spake2pProver::start(&code, &slot).unwrap();
    let verifier = Spake2pVerifier::new(&clean.to_lowercase(), &slot).unwrap();
    let k_a = prover.finish(&verifier.share_b).unwrap();
    let k_b = verifier.finish(&prover.share_a).unwrap();

    assert_eq!(k_a.session_key, k_b.session_key);
    assert_eq!(k_a.sas_hex, k_b.sas_hex);
    assert!(Spake2pVerifier::verify_peer_confirm(&k_b, &k_a.confirm_a));
    assert!(Spake2pProver::verify_peer_confirm(&k_a, &k_b.confirm_b));

    // Wrong 6-char code MUST fail confirmation and produce different keys.
    let wrong_code = if clean == "AAAAAA" { "BBBBBB" } else { "AAAAAA" };
    let wrong_verifier = Spake2pVerifier::new(wrong_code, &slot).unwrap();
    let k_bad_a = prover.finish(&wrong_verifier.share_b).unwrap();
    let k_bad_b = wrong_verifier.finish(&prover.share_a).unwrap();
    assert_ne!(k_bad_a.session_key, k_bad_b.session_key);
    assert!(!Spake2pVerifier::verify_peer_confirm(&k_bad_b, &k_bad_a.confirm_a));
    assert!(!Spake2pProver::verify_peer_confirm(&k_bad_a, &k_bad_b.confirm_b));
}

#[test]
fn hmac_sha1_turn_credential_mint_and_verify() {
    let cfg = TurnConfig {
        stun_urls: vec!["stun:stun.example:3478".to_string()],
        turn_urls: vec!["turns:turn.example:5349?transport=tcp".to_string()],
        secret: b"super-secret-turn-key".to_vec(),
        ttl_sec: 600,
    };
    let now = 1_750_000_000;
    let (servers, exp) = mint_ice_servers(&cfg, now, Some("abcd1234deadbeef"));
    assert_eq!(servers.len(), 2);
    assert_eq!(exp, now + 600);
    let turn_srv = &servers[1];
    let user = turn_srv.username.as_deref().unwrap();
    let cred = turn_srv.credential.as_deref().unwrap();
    assert!(user.starts_with("1750000600:"));
    assert!(verify_turn_credential(&cfg.secret, user, cred, now));
    assert!(verify_turn_credential(&cfg.secret, user, cred, now + 599));
    assert!(!verify_turn_credential(&cfg.secret, user, cred, now + 601));
    assert!(!verify_turn_credential(b"wrong-secret", user, cred, now));
}

#[test]
fn envelope_validation_blocks_pollution_and_oversize() {
    let good = r#"{"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"BBBBBBBBBBBBBBBBBBBBBBBB"}"#;
    assert!(validate_envelope_bytes(good.as_bytes()).is_ok());
    let bad_proto = r#"{"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"BBBBBBBBBBBBBBBBBBBBBBBB","__proto__":{}}"#;
    assert!(validate_envelope_bytes(bad_proto.as_bytes()).is_err());
    let big = vec![b'A'; 20 * 1024];
    assert_eq!(validate_envelope_bytes(&big).unwrap_err().0, 413);
}

#[tokio::test]
async fn ws_roundtrip_spake_trickle_ice_and_nuke_panic() {
    let (_http, ws_url, server) = spawn_server().await;
    let code = "K7M-2QD";
    let slot = derive_slot_from_code(code).unwrap();

    let (ws_a, _) = connect_async(&ws_url).await.unwrap();
    let (ws_b, _) = connect_async(&ws_url).await.unwrap();
    let (mut a_tx, mut a_rx) = ws_a.split();
    let (mut b_tx, mut b_rx) = ws_b.split();

    // Host joins first.
    a_tx.send(Message::Text(json!({ "type": "join", "room": slot, "role": "host" }).to_string().into())).await.unwrap();
    let joined_a = recv_json(&mut a_rx).await;
    assert_eq!(joined_a["type"], "joined");
    assert_eq!(joined_a["iceServers"].as_array().unwrap().len(), 2);
    let host_token = joined_a["token"].as_str().unwrap().to_string();

    // Host sends Trickle ICE before peer arrives (must queue in RAM and push on peer join).
    a_tx.send(Message::Text(json!({
        "type": "ice",
        "room": slot,
        "candidate": { "candidate": "candidate:1 1 udp 2130706431 127.0.0.1 50000 typ host" }
    }).to_string().into())).await.unwrap();

    // Peer joins.
    b_tx.send(Message::Text(json!({ "type": "join", "room": slot, "role": "peer" }).to_string().into())).await.unwrap();
    let host_saw_join = recv_json(&mut a_rx).await;
    assert_eq!(host_saw_join["type"], "peer-joined");

    let joined_b = recv_json(&mut b_rx).await;
    assert_eq!(joined_b["type"], "joined");
    assert_eq!(joined_b["peers"], 2);

    // Peer receives host's queued Trickle ICE candidate automatically.
    let ice_from_host = recv_json(&mut b_rx).await;
    assert_eq!(ice_from_host["type"], "ice");

    // Live SPAKE2+ relay over WS (relay never sees the 6-char code!).
    let prover = Spake2pProver::start(code, &slot).unwrap();
    let verifier = Spake2pVerifier::new(code, &slot).unwrap();
    b_tx.send(Message::Text(json!({
        "type": "spake",
        "step": "p1",
        "payload": { "share": hex::encode(&prover.share_a) }
    }).to_string().into())).await.unwrap();
    let host_spake1 = recv_json(&mut a_rx).await;
    assert_eq!(host_spake1["type"], "spake");
    assert_eq!(host_spake1["step"], "p1");
    let share_a = hex::decode(host_spake1["payload"]["share"].as_str().unwrap()).unwrap();
    let k_host = verifier.finish(&share_a).unwrap();

    a_tx.send(Message::Text(json!({
        "type": "spake",
        "step": "p2",
        "payload": { "share": hex::encode(&verifier.share_b), "confirm": hex::encode(k_host.confirm_b) }
    }).to_string().into())).await.unwrap();
    let peer_spake2 = recv_json(&mut b_rx).await;
    assert_eq!(peer_spake2["step"], "p2");
    let share_b = hex::decode(peer_spake2["payload"]["share"].as_str().unwrap()).unwrap();
    let conf_b = hex::decode(peer_spake2["payload"]["confirm"].as_str().unwrap()).unwrap();
    let k_peer = prover.finish(&share_b).unwrap();
    assert_eq!(k_peer.session_key, k_host.session_key);
    assert!(Spake2pProver::verify_peer_confirm(&k_peer, &conf_b));

    // Opaque sealed signal push.
    let env = json!({ "v": 1, "iv": "AAAAAAAAAAAAAAAA", "ct": "BBBBBBBBBBBBBBBBBBBBBBBB" });
    a_tx.send(Message::Text(json!({ "type": "signal", "envelope": env }).to_string().into())).await.unwrap();
    let peer_sig = recv_json(&mut b_rx).await;
    assert_eq!(peer_sig["type"], "signal");
    assert_eq!(peer_sig["envelope"]["ct"], "BBBBBBBBBBBBBBBBBBBBBBBB");

    // Live presence typing pulse.
    b_tx.send(Message::Text(json!({ "type": "presence", "typing": true }).to_string().into())).await.unwrap();
    let host_pres = recv_json(&mut a_rx).await;
    assert_eq!(host_pres["type"], "presence");
    assert_eq!(host_pres["typing"], true);

    // Panic nuke endpoint broadcasts room-nuked to both peers and wipes room from RAM.
    a_tx.send(Message::Text(json!({ "type": "nuke", "room": slot, "token": host_token }).to_string().into())).await.unwrap();
    let nuked_a = recv_json(&mut a_rx).await;
    let nuked_b = recv_json(&mut b_rx).await;
    assert_eq!(nuked_a["type"], "room-nuked");
    assert_eq!(nuked_b["type"], "room-nuked");
    assert_eq!(nuked_b["reason"], "panic");

    server.abort();
}

async fn raw_http(
    addr: &str,
    method: &str,
    path: &str,
    extra_headers: &[(&str, &str)],
    body: &str,
) -> (u16, String) {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let host_port = addr.strip_prefix("http://").unwrap_or(addr);
    let mut stream = tokio::net::TcpStream::connect(host_port).await.unwrap();
    let mut req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {host_port}\r\nConnection: close\r\nContent-Length: {}\r\n",
        body.len()
    );
    for (k, v) in extra_headers {
        req.push_str(&format!("{k}: {v}\r\n"));
    }
    req.push_str("\r\n");
    req.push_str(body);
    stream.write_all(req.as_bytes()).await.unwrap();
    let mut buf = Vec::new();
    stream.read_to_end(&mut buf).await.unwrap();
    let raw = String::from_utf8_lossy(&buf).into_owned();
    let status = raw
        .lines()
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(0);
    let resp_body = raw
        .split_once("\r\n\r\n")
        .map(|(_, b)| b.to_string())
        .unwrap_or_default();
    (status, resp_body)
}

#[tokio::test]
async fn http_lock_and_nuke_require_valid_room_token() {
    let (http, _ws_url, server) = spawn_server().await;
    let slot = derive_slot_from_code("M8P-4QR").unwrap();
    let env = r#"{"v":1,"iv":"AAAAAAAAAAAAAAAA","ct":"BBBBBBBBBBBBBBBBBBBBBBBB"}"#;

    let (st_put, put_body) = raw_http(
        &http,
        "PUT",
        &format!("/room/{slot}/offer"),
        &[("Content-Type", "application/json")],
        env,
    )
    .await;
    assert_eq!(st_put, 200, "put offer failed: {put_body}");
    let put_val: Value = serde_json::from_str(&put_body).unwrap();
    let token = put_val["token"].as_str().unwrap().to_string();
    assert_eq!(token.len(), 64);

    // Unauthenticated lock/nuke without X-Room-Token must fail closed with 403.
    let (st_no_tok_lock, _) = raw_http(&http, "POST", &format!("/room/{slot}/lock"), &[], "").await;
    assert_eq!(st_no_tok_lock, 403);
    let (st_no_tok_nuke, _) = raw_http(&http, "POST", &format!("/room/{slot}/nuke"), &[], "").await;
    assert_eq!(st_no_tok_nuke, 403);

    // Wrong token must also return 403.
    let (st_bad_tok, _) = raw_http(
        &http,
        "POST",
        &format!("/room/{slot}/lock"),
        &[("X-Room-Token", "00000000000000000000000000000000")],
        "",
    )
    .await;
    assert_eq!(st_bad_tok, 403);

    // Valid token succeeds on lock and nuke, and removes room from RAM.
    let (st_ok_lock, _) = raw_http(
        &http,
        "POST",
        &format!("/room/{slot}/lock"),
        &[("X-Room-Token", &token)],
        "",
    )
    .await;
    assert_eq!(st_ok_lock, 200);
    let (st_ok_nuke, _) = raw_http(
        &http,
        "POST",
        &format!("/room/{slot}/nuke"),
        &[("X-Room-Token", &token)],
        "",
    )
    .await;
    assert_eq!(st_ok_nuke, 200);
    let (st_after, _) = raw_http(&http, "GET", &format!("/room/{slot}/offer"), &[], "").await;
    assert_eq!(st_after, 404);

    server.abort();
}

#[test]
fn zero_disk_source_audit() {
    let manifest_dir = env!("CARGO_MANIFEST_DIR");
    let src_dir = std::path::Path::new(manifest_dir).join("src");
    let banned = [
        "std::fs",
        "tokio::fs",
        "File::create",
        "File::open",
        "OpenOptions",
        "write_to_file",
        "rusqlite",
        "sqlite",
    ];
    for entry in std::fs::read_dir(&src_dir).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().and_then(|e| e.to_str()) != Some("rs") {
            continue;
        }
        let content = std::fs::read_to_string(&path).unwrap();
        for pat in banned {
            assert!(
                !content.contains(pat),
                "zero-disk violation: found '{}' in {}",
                pat,
                path.display()
            );
        }
    }
}
