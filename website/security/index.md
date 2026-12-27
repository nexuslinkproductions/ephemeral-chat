---
title: "X25519 Browser Encryption & Zero-Trace Security Architecture | Ephemeral Chat"
description: "Explore how Ephemeral Chat combines X25519 browser encryption, AES-256-GCM, P-256 SPAKE2+, non-extractable Web Crypto keys, 60-digit safety verification, and EXIF-stripped file transfer for zero-trace private browser messaging."
url: "https://ephemeral.nexuslink.gg/security/"
canonical: "https://ephemeral.nexuslink.gg/security/"
language: "en"
datePublished: "2026-12-27"
dateModified: "2026-12-27"
---

# X25519 Browser Encryption & Zero-Trace Security Architecture

Ephemeral Chat is a zero-trace browser chat engineered for private browser messaging strictly in volatile tab RAM. Cryptographic keys are never exportable, server transcripts do not exist, and closing the tab clears session memory completely.

- [Launch Private Room](https://ephemeral.nexuslink.gg/app.html)
- [Ephemeral Chat Home](https://ephemeral.nexuslink.gg/)
- [Burn-After-Reading Guide](https://ephemeral.nexuslink.gg/burn-after-reading/)
- [GitHub Source](https://github.com/nexuslinkproductions/ephemeral-chat)

## Six Cryptographic Layers Protecting Every Session

1. **Non-Extractable Web Crypto Keys**: `X25519`, ECDH `P-256` fallback, `HKDF`, `HMAC`, and `AES-GCM` keys are generated with `extractable: false`, keeping raw private key material sealed inside the browser cryptographic boundary.
2. **X25519 ECDH + AES-256-GCM**: Fresh per-room key agreement expands through HKDF-SHA-256 to seal messages, voice notes, and file chunks with authenticated AES-256-GCM directly peer-to-peer.
3. **P-256 SPAKE2+ Short-Code Pairing**: Six-character pairing runs over the zero-disk Rust `relay-rs` signaling service (120 s RAM TTL, WebSocket push, Trickle ICE, ephemeral HMAC-SHA1 TURN credentials). The plaintext room code never leaves either browser.
4. **60-Digit Spoken Safety Number**: Both peers verify a shared 60-digit Short Authentication String (SAS) derived from their session keys over voice or a trusted secondary channel to catch key substitution immediately.
5. **EXIF-Stripped WebP & RAM Playback**: Images re-encode through a browser canvas to WebP pixels only, stripping EXIF, GPS, XMP, and ICC metadata before encryption. Video plays from in-memory `blob:` URLs revoked on wipe.
6. **Volatile Memory & Mutual Burn**: Zero accounts, zero server transcripts, zero cookies, zero `localStorage`, zero `IndexedDB`, and zero service workers. Triggering Mutual Burn clears the DOM first, revokes blob URLs, and zeroes volatile session state.

## Measured Architecture Summary (v3.3.0)

| Layer | Implementation | Operational Property |
|---|---|---|
| Browser Key Material | Web Crypto (`extractable: false`) | Private keys stay non-extractable in tab memory only |
| Key Agreement & AEAD | X25519 (P-256 fallback) + AES-256-GCM | HKDF-SHA-256 derivation with authenticated ciphertext |
| Blind Pairing | P-256 SPAKE2+ (6-char code) | Plaintext room code never leaves either browser |
| Signaling Relay | Rust `relay-rs` (120 s RAM TTL) | Opaque blobs only, WebSocket push, Trickle ICE, ephemeral TURN |
| Packet Framing | 8,310 B SIMD128 `eph_frame.wasm` | Blood v0.0.22 WASM module with transparent JS fallback |
| Peer Verification | 60-digit SAS (1:1 and Groups) | Spoken or out-of-band check detects middleman keys |
| Media Sanitization | Canvas WebP Re-encode | Strips EXIF, GPS, XMP, and ICC before encryption |
| Persistence | 0 Bytes on Disk | No accounts, server transcripts, cookies, or service workers |

## Publisher & Ecosystem

- [Nexus Link](https://nexuslink.gg/)
- [Ephemeral Chat Case Study](https://nexuslink.gg/projects/ephemeral-chat/)
- [Malta Kings](https://www.maltakings.com/)
- [ToolTicker AI Index](https://toolticker.tools/)
