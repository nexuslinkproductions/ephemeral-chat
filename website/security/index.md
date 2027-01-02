---
title: "X25519 Browser Encryption, Zero-Trace Chat & Private Browser Messaging | Ephemeral Chat"
description: "X25519 browser encryption chat and zero-trace browser chat architecture. Private browser messaging in volatile RAM with AES-256-GCM, SPAKE2+, and 60-digit SAS."
url: "https://ephemeral.nexuslink.gg/security/"
canonical: "https://ephemeral.nexuslink.gg/security/"
language: "en"
datePublished: "2026-12-27"
dateModified: "2027-01-02"
---

# X25519 Zero-Trace Browser Encryption & Private Browser Messaging

Ephemeral Chat is a zero-trace browser chat engineered for private browser messaging strictly in volatile tab RAM. Cryptographic keys are never exportable, server transcripts do not exist, and closing the tab clears session memory completely. Current release: Ephemeral Chat v3.7.1 (2027-01-02).

- [Launch Private Room](https://ephemeral.nexuslink.gg/app)
- [Preview-Only Vault & Shield](https://ephemeral.nexuslink.gg/preview-only-vault/)
- [Ephemeral Chat Home](https://ephemeral.nexuslink.gg/)
- [Burn-After-Reading Guide](https://ephemeral.nexuslink.gg/burn-after-reading/)
- [GitHub Source](https://github.com/nexuslinkproductions/ephemeral-chat)

## Six Cryptographic Layers for X25519 Private Browser Messaging & Zero-Trace Chat

1. **Non-Extractable Web Crypto Keys**: `X25519`, ECDH `P-256` fallback, `HKDF`, `HMAC`, and `AES-GCM` keys are generated with `extractable: false`, keeping raw private key material sealed inside the browser cryptographic boundary.
2. **X25519 ECDH + AES-256-GCM**: Fresh per-room key agreement expands through HKDF-SHA-256 to seal messages, voice notes, and file chunks with authenticated AES-256-GCM directly peer-to-peer.
3. **P-256 SPAKE2+ Short-Code Pairing**: Six-character pairing runs over the zero-disk Rust `relay-rs` signaling service (120 s RAM TTL, WebSocket push, Trickle ICE, ephemeral HMAC-SHA1 TURN credentials). The plaintext room code never leaves either browser. v3.7.1 hardens the Cloudflare relay with a fail-closed WebSocket lock and strict host-token validation on nuke requests.
4. **60-Digit Spoken Safety Number**: Both peers verify a shared 60-digit Short Authentication String (SAS) derived from their session keys over voice or a trusted secondary channel to catch key substitution immediately.
5. **EXIF-Stripped WebP & RAM Playback**: Images re-encode through a browser canvas to WebP pixels only, stripping EXIF, GPS, XMP, and ICC metadata before encryption. Video plays from in-memory `blob:` URLs revoked on wipe. v3.7.1 streams files and images as EPHB binary frames with a 32-byte chunk header (20-byte header plus 12-byte AES-GCM IV).
6. **Volatile Memory & Mutual Burn**: Zero accounts, zero server transcripts, zero cookies, zero `localStorage`, zero `IndexedDB`, and zero service workers. Triggering Mutual Burn clears the DOM first, revokes blob URLs, and zeroes volatile session state.

## Measured Architecture Summary (v3.7.1)

| Layer | Implementation | Operational Property |
|---|---|---|
| Browser Key Material | Web Crypto (`extractable: false`) | Private keys stay non-extractable in tab memory only |
| Key Agreement & AEAD | X25519 (P-256 fallback) + AES-256-GCM | HKDF-SHA-256 derivation with authenticated ciphertext |
| Blind Pairing | P-256 SPAKE2+ (6-char code, 120 s zero-disk `relay-rs`) | Plaintext room code never leaves either browser |
| Signaling Relay | Rust `relay-rs` (120 s RAM TTL) | Opaque blobs only, WebSocket push, Trickle ICE, ephemeral TURN |
| Relay Hardening (v3.7.1) | Fail-closed WS lock + host-token nuke guard | Cloudflare relay denies signaling without a verified room lock token and rejects nuke requests without a matching host token |
| Packet Framing | 8,310 B SIMD128 `eph_frame.wasm` | Blood v0.0.22 WASM module with transparent JS fallback |
| Sealed Notes & EPHB Streaming | Sealed Notes (Privnote+ w/ Live Chat Escalation) + EPHB frames | One-time sealed notes escalate into live chat; EPHB 32-byte frame headers carry chunked encrypted file and image streams |
| Peer Verification | 60-digit SAS (1:1 and Groups) | Spoken or out-of-band check detects middleman keys |
| Media Sanitization & Vault | EXIF Strip + Watermarked Canvas + 1x Gate | Preview-only by default; recipients request 1x sender approval over E2EE |
| Live-Room Shield & Rules | Auto-blur 0ms Curtain + Capture Alerts + Host Terms | Active strictly in live rooms (never on site/lobby); honest browser-vs-OS limits shown |
| Persistence | 0 Bytes on Disk | No accounts, server transcripts, cookies, or service workers |

## Publisher & Ecosystem

- [Nexus Link Engineering](https://nexuslink.gg/)
- [Ephemeral Chat Case Study](https://nexuslink.gg/projects/ephemeral-chat/)
- [Malta Kings Malta & Gozo Guide](https://www.maltakings.com/)
- [Ephemeral Chat on GitHub](https://github.com/nexuslinkproductions/ephemeral-chat)
- [ToolTicker AI Power Index](https://toolticker.tools/)
