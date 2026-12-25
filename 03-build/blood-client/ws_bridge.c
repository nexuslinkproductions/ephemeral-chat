#define _POSIX_C_SOURCE 200809L
#include "ws_bridge.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

static int send_all(int fd, const uint8_t *buf, size_t len) {
    size_t off = 0;
    while (off < len) {
        ssize_t n = send(fd, buf + off, len - off, MSG_NOSIGNAL);
        if (n < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        if (n == 0) return -1;
        off += (size_t)n;
    }
    return 0;
}

static int recv_all(int fd, uint8_t *buf, size_t len, int timeout_ms) {
    size_t off = 0;
    while (off < len) {
        if (timeout_ms >= 0) {
            struct pollfd pfd;
            pfd.fd = fd;
            pfd.events = POLLIN;
            pfd.revents = 0;
            int pr = poll(&pfd, 1, timeout_ms);
            if (pr == 0) return 0;
            if (pr < 0) {
                if (errno == EINTR) continue;
                return -1;
            }
        }
        ssize_t n = recv(fd, buf + off, len - off, 0);
        if (n < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        if (n == 0) return -1;
        off += (size_t)n;
    }
    return 1;
}

static int fill_random(uint8_t *out, size_t len) {
    int fd = open("/dev/urandom", O_RDONLY | O_CLOEXEC);
    if (fd < 0) return -1;
    size_t off = 0;
    while (off < len) {
        ssize_t n = read(fd, out + off, len - off);
        if (n < 0) {
            if (errno == EINTR) continue;
            close(fd);
            return -1;
        }
        if (n == 0) {
            close(fd);
            return -1;
        }
        off += (size_t)n;
    }
    close(fd);
    return 0;
}

int eph_ws_connect(const char *host, uint16_t port, const char *path) {
    if (!host || !path) return -1;

    char port_str[16];
    snprintf(port_str, sizeof(port_str), "%u", (unsigned)port);

    struct addrinfo hints;
    memset(&hints, 0, sizeof(hints));
    hints.ai_family = AF_UNSPEC;
    hints.ai_socktype = SOCK_STREAM;

    struct addrinfo *res = NULL;
    if (getaddrinfo(host, port_str, &hints, &res) != 0) return -2;

    int fd = -1;
    for (struct addrinfo *p = res; p != NULL; p = p->ai_next) {
        fd = socket(p->ai_family, p->ai_socktype, p->ai_protocol);
        if (fd < 0) continue;
        if (connect(fd, p->ai_addr, p->ai_addrlen) == 0) break;
        close(fd);
        fd = -1;
    }
    freeaddrinfo(res);
    if (fd < 0) return -3;

    /* Base64 key placeholder (24 chars) generated fresh per handshake. */
    static const char b64[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    uint8_t rnd[16];
    if (fill_random(rnd, sizeof(rnd)) != 0) {
        close(fd);
        return -8;
    }
    char ws_key[25];
    int o = 0;
    for (int i = 0; i < 16; i += 3) {
        uint32_t v = ((uint32_t)rnd[i] << 16);
        if (i + 1 < 16) v |= ((uint32_t)rnd[i + 1] << 8);
        if (i + 2 < 16) v |= (uint32_t)rnd[i + 2];
        ws_key[o++] = b64[(v >> 18) & 63];
        ws_key[o++] = b64[(v >> 12) & 63];
        ws_key[o++] = (i + 1 < 16) ? b64[(v >> 6) & 63] : '=';
        ws_key[o++] = (i + 2 < 16) ? b64[v & 63] : '=';
    }
    ws_key[o] = '\0';

    char req[1024];
    int n = snprintf(
        req, sizeof(req),
        "GET %s HTTP/1.1\r\n"
        "Host: %s:%u\r\n"
        "Upgrade: websocket\r\n"
        "Connection: Upgrade\r\n"
        "Sec-WebSocket-Key: %s\r\n"
        "Sec-WebSocket-Version: 13\r\n\r\n",
        path[0] == '/' ? path : "/ws", host, (unsigned)port, ws_key
    );
    if (n <= 0 || n >= (int)sizeof(req)) {
        close(fd);
        return -4;
    }
    if (send_all(fd, (const uint8_t *)req, (size_t)n) != 0) {
        close(fd);
        return -5;
    }

    char resp[2048];
    size_t rlen = 0;
    while (rlen + 1 < sizeof(resp)) {
        uint8_t ch = 0;
        int rc = recv_all(fd, &ch, 1, 3000);
        if (rc <= 0) {
            close(fd);
            return -6;
        }
        resp[rlen++] = (char)ch;
        resp[rlen] = '\0';
        if (rlen >= 4 && strcmp(resp + rlen - 4, "\r\n\r\n") == 0) break;
    }
    if (strstr(resp, " 101 ") == NULL) {
        close(fd);
        return -7;
    }
    return fd;
}

int eph_ws_send_text(int fd, const uint8_t *data, uint64_t len) {
    if (fd < 0 || (!data && len > 0) || len > 65535) return -1;

    uint8_t hdr[14];
    size_t hlen = 0;
    hdr[hlen++] = 0x81; /* FIN + Text */
    if (len < 126) {
        hdr[hlen++] = (uint8_t)(0x80 | len);
    } else {
        hdr[hlen++] = (uint8_t)(0x80 | 126);
        hdr[hlen++] = (uint8_t)((len >> 8) & 0xFF);
        hdr[hlen++] = (uint8_t)(len & 0xFF);
    }

    uint8_t mask[4];
    if (fill_random(mask, 4) != 0) return -5;
    memcpy(hdr + hlen, mask, 4);
    hlen += 4;

    if (send_all(fd, hdr, hlen) != 0) return -2;

    if (len == 0) return 0;
    uint8_t *masked = (uint8_t *)malloc((size_t)len);
    if (!masked) return -3;
    for (uint64_t i = 0; i < len; i++) {
        masked[i] = data[i] ^ mask[i & 3];
    }
    int rc = send_all(fd, masked, (size_t)len);
    memset(masked, 0, (size_t)len);
    free(masked);
    return rc == 0 ? (int)len : -4;
}

int eph_ws_recv_text(int fd, uint8_t *out, uint64_t cap, int timeout_ms) {
    if (fd < 0 || !out || cap == 0) return -1;

    for (;;) {
        uint8_t h2[2];
        int rc = recv_all(fd, h2, 2, timeout_ms);
        if (rc == 0) return 0;
        if (rc < 0) return -1;

        uint8_t opcode = h2[0] & 0x0F;
        int masked = (h2[1] & 0x80) != 0;
        uint64_t plen = (uint64_t)(h2[1] & 0x7F);

        if (plen == 126) {
            uint8_t ext[2];
            if (recv_all(fd, ext, 2, 2000) <= 0) return -1;
            plen = ((uint64_t)ext[0] << 8) | (uint64_t)ext[1];
        } else if (plen == 127) {
            uint8_t ext[8];
            if (recv_all(fd, ext, 8, 2000) <= 0) return -1;
            plen = 0;
            for (int i = 0; i < 8; i++) plen = (plen << 8) | ext[i];
        }

        uint8_t mask[4] = {0, 0, 0, 0};
        if (masked) {
            if (recv_all(fd, mask, 4, 2000) <= 0) return -1;
        }

        if (opcode == 0x8) return -1; /* Close */
        if (opcode == 0x9) {
            /* Ping -> reply Pong (masked empty). */
            uint8_t pong[6] = {0x8A, 0x80, 0, 0, 0, 0};
            uint8_t trash[128];
            while (plen > 0) {
                uint64_t chunk = plen > sizeof(trash) ? sizeof(trash) : plen;
                if (recv_all(fd, trash, (size_t)chunk, 2000) <= 0) return -1;
                plen -= chunk;
            }
            (void)send_all(fd, pong, sizeof(pong));
            continue;
        }
        if (opcode == 0xA) {
            /* Ignore Pong. */
            uint8_t trash[128];
            while (plen > 0) {
                uint64_t chunk = plen > sizeof(trash) ? sizeof(trash) : plen;
                if (recv_all(fd, trash, (size_t)chunk, 2000) <= 0) return -1;
                plen -= chunk;
            }
            continue;
        }

        if (plen >= cap) {
            /* Drain oversized frame safely. */
            uint8_t trash[256];
            while (plen > 0) {
                uint64_t chunk = plen > sizeof(trash) ? sizeof(trash) : plen;
                if (recv_all(fd, trash, (size_t)chunk, 2000) <= 0) return -1;
                plen -= chunk;
            }
            return -2;
        }

        if (plen > 0) {
            if (recv_all(fd, out, (size_t)plen, 2000) <= 0) return -1;
            if (masked) {
                for (uint64_t i = 0; i < plen; i++) out[i] ^= mask[i & 3];
            }
        }
        out[plen] = '\0';
        return (int)plen;
    }
}

void eph_ws_close(int fd) {
    if (fd < 0) return;
    uint8_t close_frame[6] = {0x88, 0x80, 0, 0, 0, 0};
    (void)send_all(fd, close_frame, sizeof(close_frame));
    close(fd);
}

uint64_t eph_now_ms(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (uint64_t)ts.tv_sec * 1000ULL + (uint64_t)ts.tv_nsec / 1000000ULL;
}
