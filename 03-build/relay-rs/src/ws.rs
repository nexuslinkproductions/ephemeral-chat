use crate::rooms::{
    new_token, validate_envelope_value, validate_slot, Room, Subscriber, MAX_ICE_QUEUE,
    MAX_WS_FRAME,
};
use crate::turn::{mint_ice_servers, now_unix_sec};
use crate::AppState;
use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::sync::mpsc;

fn send_to_others(subs: &[Subscriber], sender_id: u64, payload: &str) -> usize {
    let mut delivered = 0usize;
    for sub in subs {
        if sub.id != sender_id && sub.tx.send(payload.to_string()).is_ok() {
            delivered += 1;
        }
    }
    delivered
}

fn send_json(tx: &mpsc::UnboundedSender<String>, val: Value) {
    let _ = tx.send(val.to_string());
}

pub async fn handle_socket(socket: WebSocket, state: AppState) {
    let (mut ws_tx, mut ws_rx) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    let writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if ws_tx.send(Message::Text(msg.into())).await.is_err() {
                break;
            }
        }
    });

    let sub_id = {
        let mut store = state.store.write().await;
        store.alloc_sub_id()
    };

    let mut joined_room: Option<String> = None;
    let mut my_role = String::new();

    while let Some(Ok(msg)) = ws_rx.next().await {
        let text = match msg {
            Message::Text(t) => t.to_string(),
            Message::Close(_) => break,
            Message::Ping(_) | Message::Pong(_) => continue,
            Message::Binary(_) => {
                send_json(&tx, json!({ "type": "error", "error": "text_json_only" }));
                continue;
            }
        };

        if text.len() > MAX_WS_FRAME {
            send_json(&tx, json!({ "type": "error", "error": "frame_too_large" }));
            continue;
        }

        let val: Value = match serde_json::from_str(&text) {
            Ok(v) => v,
            Err(_) => {
                send_json(&tx, json!({ "type": "error", "error": "bad_json" }));
                continue;
            }
        };

        let msg_type = val.get("type").and_then(|v| v.as_str()).unwrap_or("");
        match msg_type {
            "ping" => {
                send_json(&tx, json!({ "type": "pong", "ts": now_unix_sec() }));
            }
            "join" => {
                let room_slot = match val.get("room").and_then(|v| v.as_str()) {
                    Some(s) if validate_slot(s) => s.to_string(),
                    _ => {
                        send_json(&tx, json!({ "type": "error", "error": "invalid_room_slot" }));
                        continue;
                    }
                };
                let role_req = val
                    .get("role")
                    .and_then(|v| v.as_str())
                    .unwrap_or("peer");
                let role = if role_req == "host" { "host" } else { "peer" };

                let mut store = state.store.write().await;
                if let Some(prev) = joined_room.take() {
                    if let Some(r) = store.rooms.get_mut(&prev) {
                        r.subscribers.retain(|s| s.id != sub_id);
                    }
                }

                if !store.rooms.contains_key(&room_slot) {
                    store.evict_if_needed();
                }

                let (token, peer_count, locked, pending_offer, pending_answer, queued_ice, queued_spake) = {
                    let room = store.rooms.entry(room_slot.clone()).or_insert_with(Room::new);
                    if room.locked {
                        send_json(&tx, json!({ "type": "error", "error": "room_locked" }));
                        continue;
                    }
                    if room.subscribers.len() >= 8 {
                        send_json(&tx, json!({ "type": "error", "error": "room_full" }));
                        continue;
                    }

                    let issued = new_token();
                    if role == "host" && room.creator_token.is_none() {
                        room.creator_token = Some(issued.clone());
                    } else if role == "peer" && room.peer_token.is_none() {
                        room.peer_token = Some(issued.clone());
                    } else if room.peer_token.is_none() {
                        room.peer_token = Some(issued.clone());
                    }

                    room.subscribers.push(Subscriber {
                        id: sub_id,
                        role: role.to_string(),
                        tx: tx.clone(),
                    });

                    let notice = json!({
                        "type": "peer-joined",
                        "room": room_slot,
                        "role": role,
                        "peers": room.subscribers.len(),
                    })
                    .to_string();
                    send_to_others(&room.subscribers, sub_id, &notice);

                    let q_ice = if role == "peer" {
                        std::mem::take(&mut room.host_ice)
                    } else {
                        std::mem::take(&mut room.peer_ice)
                    };
                    let q_spake = if room.subscribers.len() >= 2 {
                        std::mem::take(&mut room.spake_pending)
                    } else {
                        Vec::new()
                    };

                    (
                        issued,
                        room.subscribers.len(),
                        room.locked,
                        room.offer.clone(),
                        room.answer.clone(),
                        q_ice,
                        q_spake,
                    )
                };

                joined_room = Some(room_slot.clone());
                my_role = role.to_string();

                let (ice_servers, expires_at) =
                    mint_ice_servers(&state.turn, now_unix_sec(), Some(&room_slot));

                send_json(
                    &tx,
                    json!({
                        "type": "joined",
                        "room": room_slot,
                        "role": role,
                        "peers": peer_count,
                        "locked": locked,
                        "token": token,
                        "iceServers": ice_servers,
                        "iceExpiresAt": expires_at,
                    }),
                );

                // Push any waiting offer/answer immediately.
                if role == "peer" {
                    if let Some(off) = pending_offer {
                        if let Ok(env) = serde_json::from_str::<Value>(&off) {
                            send_json(
                                &tx,
                                json!({ "type": "signal", "room": room_slot, "role": "host", "envelope": env }),
                            );
                        }
                    }
                } else if let Some(ans) = pending_answer {
                    if let Ok(env) = serde_json::from_str::<Value>(&ans) {
                        send_json(
                            &tx,
                            json!({ "type": "signal", "room": room_slot, "role": "peer", "envelope": env }),
                        );
                    }
                }

                for cand in queued_ice {
                    send_json(&tx, json!({ "type": "ice", "room": room_slot, "candidate": cand }));
                }
                for (step, payload) in queued_spake {
                    send_json(&tx, json!({ "type": "spake", "room": room_slot, "step": step, "payload": payload }));
                }
            }
            "signal" => {
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => {
                        send_json(&tx, json!({ "type": "error", "error": "not_joined" }));
                        continue;
                    }
                };
                let env_val = match val.get("envelope") {
                    Some(v) => v,
                    None => {
                        send_json(&tx, json!({ "type": "error", "error": "missing_envelope" }));
                        continue;
                    }
                };
                let env = match validate_envelope_value(env_val, MAX_WS_FRAME) {
                    Ok(e) => e,
                    Err(err) => {
                        send_json(&tx, json!({ "type": "error", "error": err }));
                        continue;
                    }
                };
                let env_str = serde_json::to_string(&env).unwrap_or_default();
                let mut store = state.store.write().await;
                if let Some(room) = store.rooms.get_mut(&room_slot) {
                    if my_role == "host" {
                        room.offer = Some(env_str);
                    } else {
                        room.answer = Some(env_str);
                    }
                    let push = json!({
                        "type": "signal",
                        "room": room_slot,
                        "role": my_role,
                        "envelope": env,
                    })
                    .to_string();
                    send_to_others(&room.subscribers, sub_id, &push);
                }
            }
            "ice" => {
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => continue,
                };
                let cand = match val.get("candidate") {
                    Some(v) => v.clone(),
                    None => continue,
                };
                let mut store = state.store.write().await;
                if let Some(room) = store.rooms.get_mut(&room_slot) {
                    let push = json!({
                        "type": "ice",
                        "room": room_slot,
                        "role": my_role,
                        "candidate": cand,
                    })
                    .to_string();
                    let delivered = send_to_others(&room.subscribers, sub_id, &push);
                    if delivered == 0 {
                        let q = if my_role == "host" {
                            &mut room.host_ice
                        } else {
                            &mut room.peer_ice
                        };
                        if q.len() < MAX_ICE_QUEUE {
                            q.push(cand);
                        }
                    }
                }
            }
            "spake" => {
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => continue,
                };
                let step = val
                    .get("step")
                    .and_then(|v| v.as_str())
                    .unwrap_or("p1")
                    .to_string();
                let payload = match val.get("payload") {
                    Some(v) => v.clone(),
                    None => continue,
                };
                let mut store = state.store.write().await;
                if let Some(room) = store.rooms.get_mut(&room_slot) {
                    let push = json!({
                        "type": "spake",
                        "room": room_slot,
                        "role": my_role,
                        "step": step,
                        "payload": payload,
                    })
                    .to_string();
                    let delivered = send_to_others(&room.subscribers, sub_id, &push);
                    if delivered == 0 && room.spake_pending.len() < 16 {
                        room.spake_pending.push((step, payload));
                    }
                }
            }
            "frame" => {
                // Blind E2EE ciphertext frame relay fallback (when direct WebRTC DataChannel is unavailable).
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => continue,
                };
                let env_val = match val.get("envelope") {
                    Some(v) => v,
                    None => continue,
                };
                let env = match validate_envelope_value(env_val, MAX_WS_FRAME) {
                    Ok(e) => e,
                    Err(err) => {
                        send_json(&tx, json!({ "type": "error", "error": err }));
                        continue;
                    }
                };
                let store = state.store.read().await;
                if let Some(room) = store.rooms.get(&room_slot) {
                    let push = json!({
                        "type": "frame",
                        "room": room_slot,
                        "role": my_role,
                        "envelope": env,
                    })
                    .to_string();
                    send_to_others(&room.subscribers, sub_id, &push);
                }
            }
            "presence" => {
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => continue,
                };
                let typing = val.get("typing").and_then(|v| v.as_bool()).unwrap_or(false);
                let store = state.store.read().await;
                if let Some(room) = store.rooms.get(&room_slot) {
                    let push = json!({
                        "type": "presence",
                        "room": room_slot,
                        "role": my_role,
                        "typing": typing,
                    })
                    .to_string();
                    send_to_others(&room.subscribers, sub_id, &push);
                }
            }
            "lock" => {
                let room_slot = match joined_room.as_deref() {
                    Some(s) => s.to_string(),
                    None => continue,
                };
                let tok = val.get("token").and_then(|v| v.as_str()).unwrap_or("");
                let mut store = state.store.write().await;
                if let Some(room) = store.rooms.get_mut(&room_slot) {
                    let allowed = if !tok.is_empty() {
                        room.token_matches(tok)
                    } else {
                        room.subscribers.iter().any(|s| s.id == sub_id)
                    };
                    if !allowed {
                        send_json(&tx, json!({ "type": "error", "error": "unauthorized" }));
                        continue;
                    }
                    room.locked = true;
                    let push = json!({
                        "type": "room-locked",
                        "room": room_slot,
                    })
                    .to_string();
                    for sub in &room.subscribers {
                        let _ = sub.tx.send(push.clone());
                    }
                }
            }
            "nuke" => {
                let room_slot = match val
                    .get("room")
                    .and_then(|v| v.as_str())
                    .or(joined_room.as_deref())
                {
                    Some(s) if validate_slot(s) => s.to_string(),
                    _ => continue,
                };
                let tok = val.get("token").and_then(|v| v.as_str()).unwrap_or("");
                let mut store = state.store.write().await;
                let allowed = match store.rooms.get(&room_slot) {
                    Some(room) => {
                        if !tok.is_empty() {
                            room.token_matches(tok)
                        } else {
                            room.subscribers.iter().any(|s| s.id == sub_id)
                        }
                    }
                    None => false,
                };
                if allowed {
                    store.nuke_room(&room_slot, "panic");
                    joined_room = None;
                } else {
                    send_json(&tx, json!({ "type": "error", "error": "unauthorized" }));
                }
            }
            _ => {
                send_json(&tx, json!({ "type": "error", "error": "unknown_type" }));
            }
        }
    }

    if let Some(room_slot) = joined_room {
        let mut store = state.store.write().await;
        let remove_empty = if let Some(room) = store.rooms.get_mut(&room_slot) {
            room.subscribers.retain(|s| s.id != sub_id);
            let leave = json!({
                "type": "peer-left",
                "room": room_slot,
                "role": my_role,
                "peers": room.subscribers.len(),
            })
            .to_string();
            send_to_others(&room.subscribers, sub_id, &leave);
            room.subscribers.is_empty() && room.offer.is_none() && room.answer.is_none()
        } else {
            false
        };
        if remove_empty {
            if let Some(mut r) = store.rooms.remove(&room_slot) {
                r.wipe();
            }
        }
    }

    drop(tx);
    let _ = writer.await;
}
