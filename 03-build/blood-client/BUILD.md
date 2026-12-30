# Native Build Note (`ftlc`)

- Host compiler: `ftlc 0.4.28 (x64-linux)` (no `ftlc-wasm32-wasi` target binary installed on this host).
- Native bridge (`ws_bridge.c`) and EPHB binary-frame benchmark (`frame_bench.c`) compile cleanly with zero warnings under `ftlc -O3 -std=gnu23 -Wall -Wextra` via `./build-native.sh`.
- Browser runtime intentionally uses native hardware-accelerated `SubtleCrypto` AES-256-GCM plus raw `ArrayBuffer` binary WebRTC DataChannel framing (`64-128 KiB`, 6-wide encryption pipeline), which runs faster than software WASM on modern mobile and desktop devices.
