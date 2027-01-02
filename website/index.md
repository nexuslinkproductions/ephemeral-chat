---
title: "Ephemeral Chat | Zero-Trace Disposable Encrypted Browser Chat & Preview-Only Vault"
description: "Ephemeral Chat v3.7.1: disposable encrypted browser chat in volatile RAM with preview-only file vault, 1x download approval, auto-blur room screenshot shield, host rules, Sealed Notes, EPHB binary streaming, and X25519 + AES-256-GCM."
url: "https://ephemeral.nexuslink.gg/"
canonical: "https://ephemeral.nexuslink.gg/"
language: "en"
datePublished: "2026-12-01"
dateModified: "2027-01-02"
---

# Ephemeral Chat: Private Rooms That Never Touch Disk

Open a disposable encrypted chat or temporary private chat room straight in browser RAM. Use encrypted chat without signup, verify 60 digits over X25519 browser encryption, send private browser messaging or anonymous encrypted voice chat, and trigger instant burn after reading on exit.

- [Launch Private Room](https://ephemeral.nexuslink.gg/app)
- [Preview-Only Vault & Room Shield Guide](https://ephemeral.nexuslink.gg/preview-only-vault/)
- [Security Architecture (X25519 & SPAKE2+)](https://ephemeral.nexuslink.gg/security/)
- [Burn-After-Reading Guide](https://ephemeral.nexuslink.gg/burn-after-reading/)
- [Download Offline HTML](https://ephemeral.nexuslink.gg/ephemeral-chat-v3.bin)
- [GitHub Source](https://github.com/nexuslinkproductions/ephemeral-chat)

## Release v3.7.1 (2027-01-02)

Current release: **Ephemeral Chat v3.7.1**, commit `4417d10`, single-file HTML SHA-256 `d750a94d08b7ba83b4749c1f26c2d0451e0cb731caffcf282cd3e517aa0b753f` (published in [latest.json](https://ephemeral.nexuslink.gg/latest.json)).

- **EPHB Binary Streaming**: Files and images stream as EPHB binary frames with a 32-byte chunk header (20-byte header plus 12-byte AES-GCM IV) instead of base64 text payloads.
- **Sealed Notes**: One-time Sealed Notes (Privnote+ w/ Live Chat Escalation) open once, self-destruct after reading, and escalate into a live encrypted room.
- **Fail-Closed WS Lock & Nuke Host-Token Validation**: The Cloudflare relay denies signaling without a verified room lock token and rejects nuke requests without a matching host token.
- **Auto-Blur Room Shield**: The live-room screenshot shield now auto-blurs messages and media behind a frosted glass and watermark curtain while hidden.

## Preview-Only File Vault, Live-Room Shield & Host Rules (v3.7.1)

- **Preview-Only RAM File Vault**: Images draw on watermarked `<canvas>` (zero draggable blobs), videos and voice notes hide download/PiP controls, text/Markdown/code renders non-selectable in RAM, and PDFs open in a sandboxed viewer.
- **1x P2P Download Approval Gate**: Recipients tap Request Download (`dl-req`). Senders choose Allow Once, Deny, or Revoke, and receive an audit line (`dl-used`) once the one-time download completes.
- **Room-Scoped Screenshot Shield**: Active only inside live rooms (zero effect on the marketing website or lobby) with an instant 0ms auto-blur curtain, capture shortcut intercept, encrypted peer alerts, and print redaction.
- **Pre-Launch Host Rules & Guest Agreement**: Hosts configure preview-only mode, shield alerts, default auto-burn timer, and an optional 160-character note before sharing the link; invited peers review and click Agree & Enter Room or Decline & Leave.
- **Sealed Notes**: Send a one-time sealed note that self-destructs after one read, with a one-step path into a live encrypted chat room.
- **EPHB Binary Streaming**: Chunked EPHB binary frames carry encrypted files and images over the peer channel, with header integrity checked before reassembly in RAM.

## How a Private Session Works

1. **Forge Keys in Tab RAM**: Both browsers generate ephemeral X25519 keypairs in volatile memory. Cookies, IndexedDB, localStorage, and service workers stay empty.
2. **Seal Invite via Direct Code or 120s Blind Signaling**: Share a sealed `E3.1` invite code directly out of band, via QR, or through a P-256 SPAKE2+ 6-character pairing code on the 120-second zero-disk Rust `relay-rs` signaling service (with the fail-closed Cloudflare relay lock and nuke host-token guard in v3.7.1), which sees only opaque ciphertext.
3. **Verify 60 Digits & Burn on Exit**: Confirm the 60-digit safety code over a separate channel, chat peer-to-peer over WebRTC, and wipe every key instantly when either person exits or triggers Burn Room.

## Fourteen Themes & Instant Panic Shield

Preview eight animated canvas worlds, three architectural dark studios, three daylight paper modes, and Esc x2 Panic Camouflage inside one compact interactive stage. Every theme is self-contained inside the single HTML file with zero external assets.

### Animated Live Canvas Themes (8)
- **Matrix Rain**: Falling green katakana and hex digital rain behind frosted glass panels.
- **Demon Ember**: Hinokami volcanic charcoal with drifting warm flame sparks and molten gold breath arcs.
- **Water Breathing**: Deep Seigaiha ocean ink with flowing Japanese cyan and seafoam wave ribbons.
- **Tactical Radar**: Olive-gunmetal tactical HUD with smooth rotating radar sweep and topographic range rings.
- **Blade Rain**: Diagonal Neo-Tokyo midnight rain streaks over soft warm amber and teal bokeh light.
- **Nordic Aurora**: Arctic fjord slate paired with slow undulating glacial teal and ice-blue aurora ribbons.
- **Ocean Sonar**: Abyssal navy console with expanding concentric aqua sonar ping rings.
- **Amber CRT**: Vintage phosphor amber workstation with crisp terminal scanlines and warm tube glow.

### Architectural Dark Themes (3)
- **Mineral Dusk** (Default): Eye-comfort architectural slate with muted sage-mint and warm sand accents.
- **Monaco Espresso**: Warm dark espresso surfaces paired with brushed champagne brass lounge details.
- **Stealth Mono**: Ultra-low-glare monochrome terminal tuned for quiet late-night screens.

### Daylight Paper Themes (3)
- **Limestone Paper**: Crisp Mediterranean limestone daylight paper with stone borders and deep pine ink.
- **Solarized Sand**: Warm sun-washed desert sand daylight palette for bright screens.
- **Swiss Ivory**: Dieter Rams Braun industrial white precision with graphite and vermilion accents.

- **Panic Camouflage (`Esc x2`)**: Double-tap Escape to instantly mask the chat room as neutral technical release notes until dismissed.

## Platforms & SHA-256 Verified Auto-Update

- **Web Browser (Instant RAM)**: Launch [Ephemeral App](https://ephemeral.nexuslink.gg/app) immediately in Chromium desktop/mobile or modern WebCrypto/WebRTC browsers.
- **MacOS & Linux**: Run `./scripts/launch-and-update.sh` to verify the `latest.json` SHA-256 against `main` and launch an extension-free Chromium app window.
- **Windows**: Run `.\scripts\launch-and-update.ps1` (or `install-windows.ps1`) to sync the SHA-256 verified single-file app and open an isolated window.
- **Mobile Browser & Offline HTML**: Save `ephemeral-chat-v3.html` once for portable or air-gapped handshakes.
- **Update transparency**: In-app `Check for Updates` is opt-in with zero idle telemetry. Launchers sync at start time with a 2-second timeout and skip network checks when `EPHEMERAL_OFFLINE=1` is set.

## Sovereign Groups over Direct P2P Mesh

100% pure peer-to-peer encrypted group rooms for 3 to 16 peers. Every frame is encrypted locally in browser RAM and travels directly browser-to-browser over a WebRTC full-mesh with zero cloud message servers, supporting offline QR pairing or an optional self-hosted local/private signaling handshake for invite-only groups.

- [Request Sovereign Group Preview](https://nexuslink.gg/contact/)

## Technical Specifications (v3.7.1, Updated 2027-01-02)

| Specification | Measured Value | Verification Basis |
|---|---|---|
| Client Disk Persistence | 0 Bytes | No cookies, localStorage, IndexedDB, or service worker |
| Key Agreement & Cipher | X25519 (256-bit) + AES-256-GCM | ECDH P-256 fallback via native WebCrypto API |
| Out-of-Band Verification | 60-Digit SAS + 6-Char SPAKE2+ | Shared session key digest plus P-256 blind pairing |
| Relay Memory Retention | 120 s RAM TTL (0 B Disk) | Rust relay-rs WebSocket signaling with Trickle ICE; fail-closed Cloudflare relay lock and nuke host-token guard (v3.7.1) |
| Binary Streaming | EPHB frames (32-byte chunk header) | 20-byte header plus 12-byte AES-GCM IV per chunked encrypted file or image stream |
| WASM Packet Framing | 8,310 Bytes (SIMD128) | Blood v0.0.22 eph_frame.wasm with transparent JS fallback |
| Group Mesh Capacity | 3 to 16 Peers (0 Servers) | Direct browser-to-browser WebRTC full-mesh transport |
| File Vault & Room Shield | Preview-Only RAM + 1x Approval | Watermarked canvas images, nodownload video/docs, 0ms auto-blur live-room curtain, pre-room host rules |
| Sealed Notes | One-Time Read + Live Chat Escalation | Privnote+ style single-open note that self-destructs and escalates into a room |
| Themes & Panic Shield | 14 Themes + Esc x2 | 8 animated canvas, 3 dark architectural, 3 daylight paper, instant panic camouflage |
| Release & Update Check | v3.7.1 (2027-01-02, commit 4417d10) | SHA-256 `d750a94d08b7ba83b4749c1f26c2d0451e0cb731caffcf282cd3e517aa0b753f` verified against commit-pinned latest.json |

## Security Comparison

| Capability | Ephemeral Chat | Signal | Threema | WhatsApp | Telegram |
|---|---|---|---|---|---|
| Account or Phone Required | None | Phone number | Paid ID | Phone number | Phone number |
| Message Storage on Disk | 0 Bytes (RAM only) | Local DB | Local DB | Local DB + Cloud | Cloud servers (default) |
| Default End-to-End Encryption | X25519 + AES-256-GCM | Signal Protocol | NaCl | Signal Protocol | Opt-in Secret Chats only |
| Relay Metadata Retention | 120s RAM blind blob | Sealed sender + server | Queued until delivery | Server routing metadata | Server account graph |
| Instant Mutual Burn | Yes (key zeroize) | Disappearing timers | Local delete | Disappearing timers | Both-sides delete |

## Publisher & Ecosystem

Built by [Nexus Link](https://nexuslink.gg/) in Gozo, Malta.

- [Nexus Link Engineering](https://nexuslink.gg/)
- [Ephemeral Chat Case Study](https://nexuslink.gg/projects/ephemeral-chat/)
- [Nexus Link Services](https://nexuslink.gg/services/)
- [ToolTicker AI Power Index](https://toolticker.tools/)
- [Malta Kings Malta & Gozo Guide](https://www.maltakings.com/)
- [GitHub Repository](https://github.com/nexuslinkproductions/ephemeral-chat)

```json
{
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "SoftwareApplication",
      "@id": "https://ephemeral.nexuslink.gg/#app",
      "name": "Ephemeral Chat v3",
      "url": "https://ephemeral.nexuslink.gg/",
      "description": "Single-file peer-to-peer WebCrypto messenger that runs strictly in browser RAM with 60-digit verification, fourteen built-in themes, Panic Camouflage, Sealed Notes, EPHB binary streaming, auto-blur Room Shield, zero accounts, and zero disk writes.",
      "applicationCategory": "CommunicationApplication",
      "operatingSystem": "MacOS, Windows, Linux, Web",
      "softwareVersion": "3.7.1",
      "datePublished": "2026-12-01",
      "dateModified": "2027-01-02",
      "softwareRequirements": "Chromium desktop or mobile browser, or modern WebCrypto and WebRTC browser",
      "isAccessibleForFree": true,
      "offers": { "@type": "Offer", "price": "0", "priceCurrency": "EUR" },
      "sameAs": [
        "https://github.com/nexuslinkproductions/ephemeral-chat"
      ],
      "subjectOf": {
        "@type": "WebPage",
        "url": "https://nexuslink.gg/projects/ephemeral-chat/"
      },
      "creator": { "@id": "https://nexuslink.gg/#organization" },
      "publisher": { "@id": "https://nexuslink.gg/#organization" }
    },
    {
      "@type": "Organization",
      "@id": "https://nexuslink.gg/#organization",
      "name": "Nexus Link",
      "url": "https://nexuslink.gg/",
      "logo": "https://nexuslink.gg/logo-1200x512.png",
      "email": "contact@nexuslink.gg",
      "telephone": "+356 79974209",
      "founder": [
        { "@type": "Person", "name": "Marcel Spatz" },
        { "@type": "Person", "name": "Aleksejs Zuravlovs" }
      ],
      "address": { "@type": "PostalAddress", "addressRegion": "Gozo", "addressCountry": "MT" },
      "geo": { "@type": "GeoCoordinates", "latitude": 36.0444, "longitude": 14.2512 },
      "hasMap": "https://www.google.com/maps/search/?api=1&query=36.0444,14.2512",
      "openingHoursSpecification": {
        "@type": "OpeningHoursSpecification",
        "dayOfWeek": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
        "opens": "09:00",
        "closes": "18:00"
      },
      "sameAs": [
        "https://www.facebook.com/nexuslink.gg",
        "https://www.instagram.com/nexuslinkproductions/",
        "https://x.com/_nexuslink",
        "https://github.com/nexuslinkproductions",
        "https://www.linkedin.com/company/nexus-link-gg/"
      ]
    }
  ]
}
```
