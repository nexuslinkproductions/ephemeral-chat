---
title: "Ephemeral Chat | Private Chat That Never Touches Disk"
description: "Browser-RAM encrypted peer-to-peer chat with X25519 and AES-256-GCM, 60-digit verification, seven built-in themes, Panic Camouflage, zero accounts, and instant mutual burn."
url: "https://ephemeral.nexuslink.gg/"
canonical: "https://ephemeral.nexuslink.gg/"
language: "en"
---

# Private Chat That Never Touches Disk

Open an end-to-end encrypted room straight in browser RAM. Verify 60 digits, create zero accounts, and burn every key on exit.

- [Launch Private Room](https://ephemeral.nexuslink.gg/app.html)
- [Download Offline HTML](https://ephemeral.nexuslink.gg/app.html)
- [GitHub Source](https://github.com/nexuslinkproductions/ephemeral-chat)

## How a Private Session Works

1. **Forge Keys in Tab RAM**: Both browsers generate ephemeral X25519 keypairs in volatile memory. Cookies, IndexedDB, localStorage, and service workers stay empty.
2. **Seal Invite via 120s Blind Relay**: Share a sealed `E3.1` invite code directly or through a 120-second RAM-only blind relay that sees only opaque ciphertext.
3. **Verify 60 Digits & Burn on Exit**: Confirm the 60-digit safety code over a separate channel, chat peer-to-peer over WebRTC, and wipe every key instantly when either person exits or triggers Burn Room.

## Seven Themes & Instant Panic Shield

- **Mineral Dusk** (Default): Soft deep slate with frosted surfaces, muted sage-mint, and warm sand accents.
- **Limestone Paper**: Crisp daylight mineral paper with stone borders and deep pine-emerald contrast.
- **Matrix Rain**: Falling green katakana and hex canvas behind frosted translucent glass panels.
- **Kyoto Ember**: Warm volcanic charcoal with drifting vermilion and gold ember sparks.
- **Arctic Glass**: Nordic fjord slate layered over soft teal and ice aurora waves.
- **Tactical Carbon**: Brushed gunmetal with crisp amber and titanium HUD geometry.
- **Stealth Mono**: Ultra-calm low-glare monochrome terminal mode.
- **Panic Camouflage (`Esc x2`)**: Double-tap Escape to instantly mask the chat room as neutral technical release notes until dismissed.

## Platforms & SHA-256 Verified Auto-Update

- **Web Browser (Instant RAM)**: Launch [app.html](https://ephemeral.nexuslink.gg/app.html) immediately in Chromium desktop/mobile or modern WebCrypto/WebRTC browsers.
- **MacOS & Linux**: Run `./scripts/launch-and-update.sh` to verify the `latest.json` SHA-256 against `main` and launch an extension-free Chromium app window.
- **Windows**: Run `.\scripts\launch-and-update.ps1` (or `install-windows.ps1`) to sync the SHA-256 verified single-file app and open an isolated window.
- **Mobile Browser & Offline HTML**: Save `ephemeral-chat-v3.html` once for portable or air-gapped handshakes.
- **Update transparency**: In-app `Check for Updates` is opt-in with zero idle telemetry. Launchers sync at start time with a 2-second timeout and skip network checks when `EPHEMERAL_OFFLINE=1` is set.

## Sovereign Groups on Dedicated EU Relays

Upcoming private subscription tier for invite-only encrypted group rooms (3 to 16 peers) on a dedicated EU AppHaven RAM-only relay with custom domain, zero disk logs, and cryptographic RAM-wipe guarantees.

- [Request Sovereign Group Access](https://nexuslink.gg/contact/)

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

- [Nexus Link](https://nexuslink.gg/)
- [Ephemeral Chat Case Study](https://nexuslink.gg/projects/ephemeral-chat/)
- [Nexus Link Services](https://nexuslink.gg/services/)
- [Malta Kings](https://maltakings.com/)
- [ToolTicker AI Index](https://toolticker.tools/)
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
      "description": "Single-file peer-to-peer WebCrypto messenger that runs strictly in browser RAM with 60-digit verification, seven built-in themes, Panic Camouflage, zero accounts, and zero disk writes.",
      "applicationCategory": "CommunicationApplication",
      "operatingSystem": "MacOS, Windows, Linux, Web",
      "softwareVersion": "3",
      "softwareRequirements": "Chromium desktop or mobile browser, or modern WebCrypto and WebRTC browser",
      "isAccessibleForFree": true,
      "sameAs": "https://github.com/nexuslinkproductions/ephemeral-chat",
      "publisher": { "@id": "https://nexuslink.gg/#organization" }
    },
    {
      "@type": "Organization",
      "@id": "https://nexuslink.gg/#organization",
      "name": "Nexus Link",
      "url": "https://nexuslink.gg/",
      "founder": [
        { "@type": "Person", "name": "Marcel Spatz" },
        { "@type": "Person", "name": "Aleksejs Zuravlovs" }
      ],
      "address": { "@type": "PostalAddress", "addressLocality": "Gozo", "addressCountry": "MT" }
    }
  ]
}
```
