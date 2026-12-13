# Ephemeral Chat VPS / Tailscale Blind Rendezvous

Zero-dependency Node.js (18+) RAM-only rendezvous server for 1-step 6-character room pairing.

## Security Properties

- **Blind ciphertext storage**: The browser derives a slot hash `SHA-256("eph-vps-slot|" + code)` and an AES-256-GCM key via HKDF from the 6-character room code before uploading. The server only ever holds `{ v: 1, iv, ct }`.
- **RAM only, 120 s TTL, one-shot pickup**: Nothing touches disk, request bodies are never logged, rooms auto-expire after 120 seconds, and the room is deleted from memory the moment the answer is picked up.
- **Hard caps**: 16 KB max payload, 60 req/min per IP, 500 concurrent rooms.

## Quick Start (60 Seconds)

### Option A: Tailscale / Tailnet (Marcel & Aleksey Shared Tailnet)

Run on your VPS or Tailnet host:

```sh
node server.mjs
```

Expose privately over HTTPS to your Tailnet:

```sh
tailscale serve --bg 8787
```

Open Ephemeral Chat with your Tailnet URL pre-filled:

```text
file:///path/to/ephemeral-chat-v2.html?signal=https://your-node.tailnet.ts.net
```

Or on an internal Tailnet IP without `tailscale serve`:

```sh
HOST=100.x.y.z PORT=8787 node server.mjs
```

### Option B: Public Linux VPS + Caddy HTTPS

1. Run behind Caddy on localhost:

```sh
HOST=127.0.0.1 PORT=8787 node server.mjs
```

2. Add to `/etc/caddy/Caddyfile`:

```caddy
signal.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

3. Connect both peers with `?signal=https://signal.example.com` (and optionally `&relay=turns:...` for cover mode).

## Environment Variables

- `HOST`: Bind address (default `127.0.0.1`).
- `PORT`: Listen port (default `8787`).
- `TTL_MS`: Room lifetime in milliseconds (default `120000`, clamped `15000..300000`).
