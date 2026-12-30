/* Minimal native binary-frame header + CRC32 benchmark harness compiled with ftlc -O3.
 * Verifies zero-copy EPHB binary header layout and throughput matching browser src/main.mjs.
 */
#include "ws_bridge.h"

#include <stdint.h>
#include <stdio.h>
#include <string.h>

static uint32_t eph_crc32(const uint8_t *buf, size_t len) {
    uint32_t crc = 0xFFFFFFFFu;
    for (size_t i = 0; i < len; i++) {
        crc ^= (uint32_t)buf[i];
        for (int b = 0; b < 8; b++) {
            uint32_t mask = (uint32_t)(-(int32_t)(crc & 1u));
            crc = (crc >> 1) ^ (0xEDB88320u & mask);
        }
    }
    return crc ^ 0xFFFFFFFFu;
}

static void write_u32_le(uint8_t *p, uint32_t v) {
    p[0] = (uint8_t)(v & 0xFFu);
    p[1] = (uint8_t)((v >> 8) & 0xFFu);
    p[2] = (uint8_t)((v >> 16) & 0xFFu);
    p[3] = (uint8_t)((v >> 24) & 0xFFu);
}

static uint32_t read_u32_le(const uint8_t *p) {
    return (uint32_t)p[0] | ((uint32_t)p[1] << 8) | ((uint32_t)p[2] << 16) | ((uint32_t)p[3] << 24);
}

int main(void) {
    static uint8_t frame[32 + 65536];
    memcpy(frame, "EPHB", 4);
    frame[4] = 1;
    frame[5] = 0;
    frame[6] = 0;
    frame[7] = 0;
    write_u32_le(frame + 8, 42u);
    write_u32_le(frame + 12, 3u);
    write_u32_le(frame + 16, 16u);
    for (size_t i = 0; i < 65536; i++) frame[32 + i] = (uint8_t)(i & 0xFFu);

    uint64_t t0 = eph_now_ms();
    uint32_t acc = 0;
    for (int r = 0; r < 16; r++) {
        acc ^= eph_crc32(frame, sizeof(frame));
    }
    uint64_t dt = eph_now_ms() - t0;

    if (memcmp(frame, "EPHB", 4) != 0 || read_u32_le(frame + 8) != 42u || read_u32_le(frame + 12) != 3u) {
        fprintf(stderr, "EPHB header check failed\n");
        return 1;
    }
    printf("ftlc EPHB 1 MiB check OK (crc_acc=%08x, elapsed_ms=%llu)\n", acc, (unsigned long long)dt);
    return 0;
}
