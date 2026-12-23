# Ephemeral Chat: 10-Point Product Expansion and Sovereign Group Vault Subscription Architecture

Version: 1.0  
Status: Architecture Blueprint  
Target Platform: Ephemeral Chat v3.2+ (Single-File Zero-Disk Client + Dedicated AppHaven RAM Relays)

---

## Executive Summary

Ephemeral Chat v3 proves that zero-account, zero-disk, end-to-end encrypted 1:1 messaging can ship inside a single auditable HTML file with strict `default-src 'none'` CSP, WebCrypto X25519 + HKDF + AES-256-GCM ratcheting, and 60-digit out-of-band SAS verification.

The next phase turns that cryptographic foundation into a sustainable, sovereign product line without compromising the core promise: **the 1:1 single-file app stays free forever**, while teams, advisors, journalists, incident-response squads, and executive groups pay for **invite-only 3-16 peer Sovereign Group Vaults** running over isolated AppHaven RAM-only relays.

```mermaid
flowchart LR
    A["Single-File Client (v3.2+)"] -->|"Direct P2P / Free 1:1"| B["WebRTC DataChannel (X25519 + AES-256-GCM)"]
    A -->|"Paid Sovereign Group Vault (3-16 peers)"| C["Dedicated AppHaven RAM Relay"]
    C -->|"Opaque Ciphertext Slots Only"| D["WebRTC Mesh + TreeKEM / Sender Keys"]
    E["Blind Subscription Voucher"] -->|"Zero Identity Link"| C
    F["Offline Ed25519 Release Key"] -->|"Signed latest.json"| A
```

---

## The 10-Point Engineering and Product Roadmap

### 1. Multi-Party Sovereign Group Vaults (3-16 Peers)

**Problem:** 1:1 ephemeral rooms solve pairwise conversations, but real high-trust operations (M&A diligence, incident response, legal war rooms, board escalations) involve 3 to 16 participants who join, speak, and leave dynamically.

**Architecture:**
- **Transport topology:** Full WebRTC DataChannel mesh for 3-8 peers (lowest latency, direct peer-to-peer media and messages), automatically assisted by a zero-knowledge ciphertext fan-out mode on the dedicated AppHaven RAM relay for 9-16 peers or restrictive corporate NAT environments.
- **Group cryptography (Sender Keys + TreeKEM Epoch Ratchet):**
  - Each peer establishes pairwise X25519 + HKDF channels for key distribution.
  - Group messages are sealed under a per-sender symmetric chain key (Sender Keys) derived inside an MLS-inspired binary ratchet tree (TreeKEM).
  - Every membership event (peer join, voluntary leave, host kick, or 100-message epoch cap) triggers an atomic **Epoch Rekey**, delivering both **Forward Secrecy** (past epochs cannot be decrypted if a device is later seized) and **Post-Compromise Security** (healing after a transient compromise).
- **Group Safety Number:** Deterministic 60-digit Group SAS computed over the sorted list of all active member identity public keys and the current epoch transcript hash. Any roster change visibly rotates the epoch badge and requires quorum acknowledgment.
- **Dedicated AppHaven RAM Relay:** Runs in volatile container memory (`tmpfs` / heap-only `Map` with strict TTL eviction), zero database, zero access logs, and zero access to plaintext or group keys.

---

### 2. Subscription Packaging for Private Invite-Only Groups

**Design Principle:** Monetize infrastructure isolation, multi-party coordination, and enterprise hardware gating. Never monetize user data, never require tracking accounts, and keep the 1:1 single-file client permanently free.

| Tier | Audience | Peer Cap | Infrastructure | Key Capabilities | Suggested Pricing |
|---|---|---|---|---|---|
| **Core Single-File** | Individuals | 2 peers (1:1) | Direct code or self-hosted VPS relay | X25519/AES-256-GCM, 60-digit SAS, 7 Theme Studio presets, Panic Camouflage, cross-platform auto-updater | Free forever |
| **Sovereign Vault Team** | Deal teams, startups, journalists | 3 to 8 peers | Managed AppHaven RAM relay (EU region, zero-log) | Invite-only Group Vaults, TreeKEM epoch rekeys, burn-after-read media, voice huddles, custom relay URL | EUR 29 / month per vault |
| **Sovereign Vault Org** | Law firms, security teams, executives | 9 to 16 peers | Dedicated single-tenant AppHaven RAM container + custom hostname | Dedicated TLS domain, Passkey/FIDO2 room gate, anti-screenshot watermark shield, signed private build channel | EUR 99 / month per vault |

**Privacy-Preserving Billing (Decoupled Identity):**
- Checkout issues a cryptographically blind **Vault Access Token** (RSA-blinded or Chaumian/HMAC voucher redeemed once to provision an AppHaven relay slot).
- Stripe/invoice records stay strictly inside the billing plane; the AppHaven RAM relay only verifies the bearer voucher hash and never stores an email address, customer name, or IP log alongside room slots.
- Unit economics: a hardened Node/Rust RAM-only relay serving a 16-peer vault consumes under 64 MiB RAM and negligible CPU, yielding >85% gross margin on AppHaven dedicated containers.

---

### 3. Passkey and Hardware Key Room Gate

**Problem:** An invite link or 6-character room code intercepted over email or chat can be opened by an unintended recipient before the host notices.

**Architecture:**
- Integrates the browser's native **WebAuthn / FIDO2 API** (`navigator.credentials.get`) supporting YubiKey, Touch ID on MacOS, Windows Hello, and Android/iOS platform passkeys.
- **Two-Layer Hardware Gate:**
  1. **Admission proof:** Before the private relay accepts a peer's SDP offer/answer into a Sovereign Group Vault, the client signs a server-issued volatile nonce using a pre-enrolled FIDO2 credential ID allowlist (no usernames stored, only opaque credential IDs in volatile vault config).
  2. **PRF Key Wrapping:** Uses the WebAuthn `prf` extension output as additional input key material (IKM) into HKDF when unwrapping the invite fragment, binding room decryption to physical possession of the hardware key.

---

### 4. Panic Camouflage and Decoy Burn

**Baseline Shipped (v3.2):** Pressing `Esc` twice or clicking the topbar shield immediately swaps the tab title and overlays a matte technical maintenance changelog while pausing all canvas animations and keeping zero state on disk.

**Next-Phase Expansion:**
- **Selectable Decoy Profiles:** Users choose in-memory between neutral technical notes, a quarterly financial reconciliation sheet, or an API status dashboard.
- **Silent Duress Burn:** Optional configurable keystroke sequence while camouflaged that silently zeroes all WebCrypto key arrays (`rk`, `ckS`, `ckR`), sends a cryptographic `burn` frame to the peer/group, closes the `RTCPeerConnection`, and leaves the benign decoy visible so an observer sees zero disruption or reload flash.

---

### 5. Per-Message Self-Destruct and Burn-After-Read Media

**Architecture:**
- **Envelope-Enforced TTL:** Every encrypted message frame supports an optional `ttl` field (`10s`, `60s`, `5m`, or `burn-on-read`). Both sender and receiver enforce automatic DOM purging and string overwrite upon timer expiry.
- **Zero-Metadata Media Pipeline:**
  - Drag-and-drop images are re-encoded in-memory via an offscreen `<canvas>` before encryption, stripping 100% of EXIF, GPS, ICC profiles, and camera serial headers.
  - Files are chunked into 16 KiB AES-256-GCM frames with per-chunk AAD sequence binding over the WebRTC DataChannel.
  - **View-Once Media:** Decrypted bytes render directly onto a volatile `<canvas>` surface (never exposed as a persistent `<img>` download link) and zero their `Uint8Array` buffer immediately after the viewing timer expires or focus leaves the window.

---

### 6. Encrypted WebRTC Voice and Screen Huddles

**Architecture:**
- Reuses the already-verified peer/group WebRTC connection to negotiate ephemeral audio and screen-share tracks on demand.
- **Double Encryption via Encoded Transform API (Insertable Streams):** Standard WebRTC DTLS-SRTP protects transport hops, while an additional frame-level AES-GCM layer derived from the SAS-verified root key (`hkdf(rk, "eph-v3-media-e2ee")`) ensures even a future SFU/relay bridge in 9-16 peer huddles cannot inspect a single audio or video frame.
- **Operational Ergonomics:** Push-to-talk default (`Space` hold), hardware mute indicator, adaptive Opus bitrate (16 to 48 kbps for clean voice over mobile hotspots), and instant media track teardown (`track.stop()`) when Panic Camouflage or Burn triggers.

---

### 7. Ed25519-Signed Multi-Platform Auto-Updaters

**Current Threat Model Gap:** Today's auto-updater (`update.mjs`, `launch-and-update.sh`, `launch-and-update.ps1`) pins `latest.json` and `ephemeral-chat-v3.html` to the same GitHub commit SHA and validates SHA-256. That stops corruption and mixed versions, but still trusts anyone with push access to `main`.

**Upgrade:**
- Generate an offline Ed25519 release signing key stored on a dedicated hardware security module / air-gapped USB key.
- Every official release publishes `latest.json` plus `latest.json.sig` (detached 64-byte Ed25519 signature over canonical JSON `{version, commit, sha256, releasedAt}`).
- Embed the 32-byte Ed25519 public key directly inside:
  - `03-build/src/update.mjs` (verified natively via WebCrypto `crypto.subtle.verify('Ed25519', ...)`)
  - `scripts/launch-and-update.sh` (verified on MacOS and Linux via `openssl pkeyutl -verify` or bundled pure-POSIX verification)
  - `scripts/launch-and-update.ps1` (verified on Windows PowerShell 5.1 and 7+ via .NET cryptography / CNG)
- Even a full GitHub repository takeover cannot push an unauthorized build to existing users.

---

### 8. Anti-Screenshot Focus Shield

**Architecture:**
- **Automatic Blur Veil:** Listens to `document.visibilitychange` and `window.blur`. The instant the user switches apps, triggers an OS screenshot utility that steals focus, or shares another window, the chat log and 60-digit SAS grid apply an immediate opaque privacy veil until click-to-resume.
- **Dynamic Group Vault Watermark (Org Tier):** Optional subtle diagonal canvas overlay rendering the current session hash and UTC minute across the chat pane to deter out-of-band phone-camera leaks during confidential briefings.
- **Volatile Clipboard Guard:** Any invite code, room link, or SHA-256 stamp copied via the UI triggers an automatic 45-second clipboard overwrite timer (replacing clipboard contents with a blank space when focus returns).

---

### 9. Air-Gapped QR Key Exchange

**Problem:** High-assurance 1:1 sessions between two people in the same room or across an air-gapped workstation should never need to touch any relay server or paste SDP blobs through a third-party messenger.

**Architecture:**
- Compresses WebRTC SDP + X25519 ephemeral/static public keys into compact binary CBOR frames and renders them as either a single high-density QR code or a looping animated fountain-code QR stream (using the existing zero-dependency `ui/qr.mjs` encoder).
- Peer scans with device camera (optional `getUserMedia` camera scanner gated strictly by user click, zero external library) to import the offer and display the reply QR in seconds.
- Result: complete physical-proximity room bootstrap with zero third-party signaling footprint.

---

### 10. Self-Hosted Zero-Supply-Chain Integrity

**Architecture:**
- **Zero-Dependency Deterministic Build:** `node 03-build/build-v3.mjs` compiles all CSS, HTML, and ES modules into a single self-contained HTML artifact with zero `npm` runtime dependencies, zero external fonts, and zero remote assets.
- **Visible Build Stamp:** Every build embeds its deterministic source bundle SHA-256 stamp (`__APP_BUILD_SHA256__`) in the Sovereign Relay drawer alongside version and source commit, allowing instant verification against published release manifests.
- **One-Command Sovereign Relay Deployment:** Organizations on the Self-Hosted or Org tier deploy the audited RAM-only relay container to AppHaven or any hardened Linux VPS via a minimal reproducible container image pinned by digest (`image@sha256:...`), enforcing memory-only state, strict rate limits, and automated 120-second room TTL expiry.

---

## Threat Model Boundary Matrix

| Security Property | Free 1:1 Single-File | Sovereign Vault Team/Org |
|---|---|---|
| Plaintext visible to relay | Never (E2EE X25519 + AES-256-GCM) | Never (TreeKEM + Sender Keys E2EE) |
| Disk persistence on client | 0 bytes (RAM only, no cookies/localStorage) | 0 bytes (RAM only, no cookies/localStorage) |
| Disk persistence on relay | N/A (Direct) or 0 bytes (RAM slot) | 0 bytes (AppHaven tmpfs/RAM-only container) |
| Supply-chain takeover protection | SHA-256 manifest + Ed25519 signature (Phase 2) | Ed25519 offline-signed private release track |
| Over-the-shoulder / sudden inspection | Panic Camouflage (`Esc` x2) + Focus Shield | Panic Camouflage + Duress Burn + Watermark |
| Unauthorized invite replay | 60-digit SAS out-of-band gate | 60-digit Group SAS + WebAuthn Passkey Gate |

---

## Phased Rollout Schedule

1. **Phase 1 (Shipped in v3.2):** 7-preset Animated Multi-Theme Studio, zero-disk Panic Camouflage (`Esc` x2 + topbar shield), Sovereign Custom Relay drawer + deterministic SHA-256 build stamp, hardened MacOS/Linux/Windows launchers with `-CreateShortcut`.
2. **Phase 2 (Weeks 1-3):** Offline Ed25519 signature verification across `update.mjs`, `launch-and-update.sh`, and `launch-and-update.ps1`; Anti-Screenshot Focus Shield; Per-Message TTL & Burn-After-Read canvas media.
3. **Phase 3 (Weeks 4-7):** 3-8 peer WebRTC Mesh + Sender Keys / TreeKEM Epoch Ratchet over dedicated AppHaven RAM relays; blind voucher provisioning; Sovereign Vault Team launch.
4. **Phase 4 (Weeks 8-12):** 9-16 peer hybrid zero-knowledge fan-out; WebAuthn FIDO2/PRF hardware key room gate; E2EE Insertable Streams voice/screen huddles; Air-Gapped QR scanner; Sovereign Vault Org launch.
