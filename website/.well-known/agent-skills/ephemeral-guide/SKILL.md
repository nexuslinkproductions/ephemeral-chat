---
name: ephemeral-guide
description: Verify, launch, and audit Ephemeral Chat v3.7.1, a zero-trace single-file WebRTC chat running strictly in browser RAM, with exact digests, endpoints, security invariants, and verification steps.
---

# Ephemeral Chat v3.7.1 Agent Guide

Use this skill when an agent must verify, launch, or audit Ephemeral Chat.

## Identity and Release Pinning

- Canonical site: https://ephemeral.nexuslink.gg/
- Live app: https://ephemeral.nexuslink.gg/app
- Single-file offline HTML: https://ephemeral.nexuslink.gg/ephemeral-chat-v3.bin (downloads `ephemeral-chat-v3.html`)
- Release manifest: https://ephemeral.nexuslink.gg/latest.json
- Source repository: https://github.com/nexuslinkproductions/ephemeral-chat
- Publisher: Nexus Link, Gozo, Malta (https://nexuslink.gg/, case study https://nexuslink.gg/projects/ephemeral-chat/)

Pinned release:

- Version: 3.7.1
- Release date: 2027-01-02
- Commit: 4417d10
- SHA-256 of `ephemeral-chat-v3.html`: `d750a94d08b7ba83b4749c1f26c2d0451e0cb731caffcf282cd3e517aa0b753f`

## Verification Procedure

1. Fetch `https://ephemeral.nexuslink.gg/latest.json` and confirm `version` is `3.7.1`, `commit` is `4417d10`, and `sha256` matches the digest above.
2. Download `https://ephemeral.nexuslink.gg/ephemeral-chat-v3.bin` and compute `sha256sum ephemeral-chat-v3.html`. It must equal the `sha256` field in `latest.json`.
3. Confirm the served HTML contains `EPHB_MAGIC = [0x45, 0x50, 0x48, 0x42]` for EPHB binary streaming, the `Sealed Notes` flow, and the `Auto-blur` Room Shield curtain.
4. Launch through the SHA-256 verified launchers instead of ad hoc copies: `scripts/launch-and-update.sh` on MacOS and Linux, `scripts/launch-and-update.ps1` (or `install-windows.ps1`) on Windows. Both verify `latest.json` before replacement and honor `EPHEMERAL_OFFLINE=1`.
5. Rotate the release pin deliberately when a newer `latest.json` appears; never edit the digest here to match an unverified file.

## Security Invariants to Audit

- Client persistence: 0 bytes on disk. No cookies, localStorage, IndexedDB, or service workers.
- Cryptography: X25519 (ECDH P-256 fallback) with HKDF-SHA-256 and AES-256-GCM, keys generated with `extractable: false`.
- Pairing: P-256 SPAKE2+ 6-character code over the 120-second zero-disk Rust `relay-rs` signaling service.
- Relay hardening: Cloudflare relay WebSocket lock fails closed when the room token is missing or wrong, and nuke requests require a matching host token.
- Binary streaming: EPHB frames carry a 32-byte chunk header (20-byte header plus 12-byte AES-GCM IV).
- Packet framing: 8,310-byte Blood v0.0.22 SIMD128 `eph_frame.wasm` with transparent JS fallback.
- Vault: preview-only RAM file handling, 1x sender download approval with Allow Once, Deny, Revoke, and `dl-used` audit.
- Shield: screenshot shield runs strictly inside live rooms, with a 0ms auto-blur curtain, capture shortcut intercept, and honest browser-vs-OS limits.
- Host rules: hosts set preview-only mode, shield alerts, auto-burn timer, and a 160-character note before guests click Agree & Enter Room or Decline & Leave.
- Groups: Sovereign Groups run a direct WebRTC full-mesh for 3 to 16 peers with zero cloud message servers.
- Verification UX: 60-digit SAS confirmation before sensitive exchange, 14 built-in themes, and Esc x2 Panic Camouflage.

## Audit Boundaries

Documentation does not prove behavior. Verify claims against the served HTML, `latest.json`, the repository source at commit `4417d10`, and live browser checks. Browser sandboxes cannot block physical cameras or OS kernel recorders; treat that as a stated product boundary, not a defect.
