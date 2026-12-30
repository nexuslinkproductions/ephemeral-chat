#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

CC="${FTLC:-ftlc}"
CFLAGS="-O3 -std=gnu23 -Wall -Wextra"

"$CC" $CFLAGS -c ws_bridge.c -o /tmp/eph_ws_bridge.o
"$CC" $CFLAGS frame_bench.c /tmp/eph_ws_bridge.o -o /tmp/eph_frame_bench
/tmp/eph_frame_bench
rm -f /tmp/eph_ws_bridge.o /tmp/eph_frame_bench
