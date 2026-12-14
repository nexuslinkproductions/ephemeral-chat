#!/usr/bin/env bash
# Launch the hardened ephemeral v3 rendezvous relay.
# RAM only, zero payload logging, zero disk. Configure via environment.
#
#   ./launch.sh                 signal only, 127.0.0.1:8787
#   ./launch.sh --serve-app     also serve output/ephemeral-chat-v3.html at /
#   PORT=9000 ./launch.sh       custom port
#   HOST=0.0.0.0 ./launch.sh    listen on all interfaces
#   ALLOWED_ORIGIN=https://chat.example.org ./launch.sh
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVER="$HERE/server.mjs"

if [ ! -f "$SERVER" ]; then
  echo "missing $SERVER" >&2
  exit 1
fi

# Defaults, overridable from the environment.
: "${HOST:=127.0.0.1}"
: "${PORT:=8787}"
: "${TTL_MS:=120000}"
: "${RATE_MAX:=60}"
: "${MAX_ROOMS:=500}"
: "${ALLOWED_ORIGIN:=*}"

export HOST PORT TTL_MS RATE_MAX MAX_ROOMS ALLOWED_ORIGIN

ARGS=()
if [ "${1:-}" = "--serve-app" ]; then
  ARGS+=(--serve-app)
  shift
fi

exec node "$SERVER" "${ARGS[@]}"
