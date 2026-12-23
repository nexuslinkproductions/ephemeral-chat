# Website Visual Provenance

All raster and vector media inside `website/` are self-hosted with zero external requests: two transparent crimson Triquetra SVGs (`website/img/triquetra-icon.svg` and `website/img/hero-triquetra-red.svg`), one poster frame (`website/img/live-proof-poster.webp`, `12.0 KB`), and one silent H.264 720p live-proof recording (`website/media/ephemeral-live-proof.mp4`, `225 KB`). All section diagrams and halftone surfaces render procedurally in browser memory using Bayer 4x4 ordered-dither `<canvas>` matrices.

## Static Media Assets

| File | Dimensions | Size | Provenance & Subject |
|---|---|---|---|
| `website/img/triquetra-icon.svg` | Vector | 11 KB | Adapted from `03-build/output/icon/ephemeral-chat.svg` crimson Triquetra gradient (`#ff4d42` to `#c3121c`) with container box removed. |
| `website/img/hero-triquetra-red.svg` | 744x764 (vector) | ~12 KB | Transparent-alpha crimson obsidian Triquetra SVG built from the 9 canonical `<path>` primitives of `triquetra-icon.svg` with titanium rim and emerald glint. |
| `website/img/live-proof-poster.webp` | 1280x720 | 12.0 KB | Extracted frame (`t=6.5s`) from the verified two-peer live E2EE browser recording. |
| `website/media/ephemeral-live-proof.mp4` | 1280x720 | 225 KB | Live two-tab WebCrypto X25519 + AES-256-GCM session capture encoded at `30 fps` H.264 (`faststart`, silent). |

## Procedural Bayer 4x4 Bitmap Canvases

| Element | Dimensions | Role |
|---|---|---|
| `#lifecycleBitmap` | 640x440 | Scroll-scrubbed and interactive RAM keygen, 60-digit verification, and zeroize laser stages. |
| `#sandboxBitmap` | 1120x240 | Live WebCrypto bench state: keygen, verification shield, MITM interception wedge, AES-GCM packet flow, or burn sweep. |
| `#archBitmap` | 640x300 | Interactive architecture visualizer synced to Handshake, Forward Keying, Blind Relay, and Memory Erase tabs. |
| `#securityBitmap` | 640x340 | Cryptographic gate diagram highlighting AES-GCM, socket rate shield, and memory isolation on card hover/focus. |
| `#barrierCanvas` | 1120x300 | Interactive five-layer shield deflection simulation reacting to the selected barrier row. |
| `.bitmap-card-canvas` | 420x236 (x3) | Bespoke ordered-dither halftone artwork for Source Protection, Legal Counsel, and Incident Response cards. |
| `#relayBitmap` | 1120x220 | Live self-host topology reacting to serve-app, reverse proxy, public interface, and memory TTL settings. |
| `#closeBitmap` | 1180x440 | Ordered-dither zero-trace ring dissolving into halftone particles behind the closing orbital ring. |
