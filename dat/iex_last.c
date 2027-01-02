/* Last regular-hours IEX trade at or before a cutoff, and IEX volume, per symbol, from a TOPS 1.6 pcapng stream on stdin.
 * Usage: curl FILE.pcap.gz | zcat | iex_last CUTOFF_NS MSTR STRC ...      Output: one JSON line per symbol, then a summary line.
 * Exits 1 on a truncated stream, a sequence gap or an unknown layout, so a partial day is never recorded as a close.
 * Formats: pcapng; IEX-TP 1.0 (40-byte header, little endian); TOPS 1.6 trade report 'T' and trade break 'B'. */
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define MAXSYM 64
#define MAXTRADES 2000000
static uint16_t u16(const uint8_t *p) { return (uint16_t)(p[0] | p[1] << 8); }
static uint32_t u32(const uint8_t *p) { return p[0] | p[1] << 8 | p[2] << 16 | (uint32_t)p[3] << 24; }
static uint64_t u64(const uint8_t *p) { return u32(p) | (uint64_t)u32(p + 4) << 32; }

typedef struct { int64_t ns, price, id; uint32_t size; uint8_t flags, broken; } Trade;
typedef struct { char key[9]; Trade *t; size_t n, cap; } Sym;
static Sym sym[MAXSYM];
static int nsym;

static void fail(const char *why) { fprintf(stderr, "iex_last: %s\n", why); exit(1); }

static Sym *find(const uint8_t *name) {
    for (int i = 0; i < nsym; i++) if (!memcmp(sym[i].key, name, 8)) return &sym[i];
    return NULL;
}

static void message(const uint8_t *m, unsigned len) {
    if (len < 38 || (m[0] != 'T' && m[0] != 'B')) return;
    Sym *s = find(m + 10);
    if (!s) return;
    Trade t = {(int64_t)u64(m + 2), (int64_t)u64(m + 22), (int64_t)u64(m + 30), u32(m + 18), m[1], 0};
    if (m[0] == 'B') {
        for (size_t i = s->n; i-- > 0;) if (s->t[i].id == t.id) { s->t[i].broken = 1; return; }
        fail("trade break without its trade");
    }
    if (s->n == s->cap) {
        s->cap = s->cap ? s->cap * 2 : 4096;
        if (s->cap > MAXTRADES || !(s->t = realloc(s->t, s->cap * sizeof *s->t))) fail("too many trades");
    }
    s->t[s->n++] = t;
}

int main(int argc, char **argv) {
    if (argc < 3 || argc - 2 > MAXSYM) fail("give a cutoff in nanoseconds and 1 to 64 symbols");
    char *rest;
    const int64_t cutoff = strtoll(argv[1], &rest, 10);
    if (*rest || cutoff <= 0) fail("bad cutoff");
    for (int i = 2; i < argc; i++) {
        if (strlen(argv[i]) > 8) fail("symbol too long");
        snprintf(sym[nsym++].key, 9, "%-8s", argv[i]);
    }
    static uint8_t buf[1 << 20];
    uint64_t packets = 0, messages = 0, next = 0, first = 0, last = 0;
    for (;;) {
        uint8_t h[8];
        size_t got = fread(h, 1, 8, stdin);
        if (!got) break;
        if (got != 8) fail("truncated block header");
        uint32_t type = u32(h), len = u32(h + 4);
        if (len < 12 || len % 4 || len - 8 > sizeof buf) fail("bad block length");
        if (fread(buf, 1, len - 8, stdin) != len - 8) fail("truncated block");
        if (u32(buf + len - 12) != len) fail("block lengths disagree");
        if (type != 6) continue; /* only enhanced packet blocks carry data */
        uint32_t cap = u32(buf + 12);
        if (cap > len - 32) fail("bad capture length");
        const uint8_t *p = buf + 20, *end = p + cap;
        if (cap < 14) continue;
        unsigned ether = p[12] << 8 | p[13];
        p += 14;
        while (ether == 0x8100 && end - p >= 4) { ether = p[2] << 8 | p[3]; p += 4; }
        if (ether != 0x0800 || end - p < 28 || p[9] != 17) continue;
        p += (p[0] & 15) * 4 + 8;
        if (end - p < 40) continue;
        if (p[0] != 1 || u16(p + 2) != 0x8003) fail("not TOPS over IEX-TP 1.0");
        unsigned payload = u16(p + 12), count = u16(p + 14);
        uint64_t seq = u64(p + 24);
        last = u64(p + 32);
        if (!first) first = last;
        if (count) {
            if (next && seq != next) fail("message sequence gap");
            next = seq + count;
        }
        p += 40;
        if (end - p < (long)payload) fail("truncated payload");
        end = p + payload;
        for (unsigned i = 0; i < count; i++) {
            if (end - p < 2) fail("truncated message");
            unsigned n = u16(p);
            p += 2;
            if (end - p < (long)n) fail("truncated message");
            message(p, n);
            p += n;
        }
        packets++;
        messages += count;
    }
    if (!messages) fail("no messages");
    for (int i = 0; i < nsym; i++) {
        const Trade *best = NULL, *odd = NULL;
        uint64_t volume = 0, trades = 0;
        for (size_t k = 0; k < sym[i].n; k++) {
            const Trade *t = &sym[i].t[k];
            if (t->broken || t->flags & 0x40) continue; /* 0x40: extended hours */
            volume += t->size;
            trades++;
            if (t->ns > cutoff) continue; /* a print after the bell is not the last trade of the session */
            if (t->flags & 0x20) odd = t; else best = t; /* 0x20: odd lot, not last-sale eligible */
        }
        for (char *c = sym[i].key + 7; c >= sym[i].key && *c == ' '; c--) *c = 0;
        printf("{\"symbol\":\"%s\",\"volume\":%" PRIu64 ",\"trades\":%" PRIu64, sym[i].key, volume, trades);
        if (best) printf(",\"last\":%.4f,\"last_ns\":%" PRId64 ",\"last_size\":%u", best->price / 1e4, best->ns, best->size);
        if (odd) printf(",\"odd_last\":%.4f,\"odd_ns\":%" PRId64, odd->price / 1e4, odd->ns);
        puts("}");
    }
    printf("{\"packets\":%" PRIu64 ",\"messages\":%" PRIu64 ",\"first_ns\":%" PRIu64 ",\"last_ns\":%" PRIu64 "}\n", packets, messages, first, last);
    return 0;
}
