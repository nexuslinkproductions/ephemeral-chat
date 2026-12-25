#ifndef EPH_WS_BRIDGE_H
#define EPH_WS_BRIDGE_H

#include <stdint.h>

/* Connects to ws://host:port/path over POSIX TCP + RFC 6455 HTTP Upgrade.
 * Returns socket fd >= 0 on success, or negative error code on failure.
 */
int eph_ws_connect(const char *host, uint16_t port, const char *path);

/* Sends a masked RFC 6455 text frame. Returns bytes sent >= 0, or < 0 on error. */
int eph_ws_send_text(int fd, const uint8_t *data, uint64_t len);

/* Polls and receives one RFC 6455 text frame with timeout_ms.
 * Returns payload length > 0, 0 on timeout, -1 on close/error.
 */
int eph_ws_recv_text(int fd, uint8_t *out, uint64_t cap, int timeout_ms);

/* Sends RFC 6455 close frame and closes fd. */
void eph_ws_close(int fd);

/* Monotonic milliseconds timestamp. */
uint64_t eph_now_ms(void);

#endif
