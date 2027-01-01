// Decode the first MTX stream of an embedded OpenType font. CFF glyphs are
// already in that stream. Rebuild transformed TrueType outlines without the
// separate hinting streams for registration during document rendering.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

enum { WINDOW = 7168, SYMBOLS = 256 + 8 * 8 + 3, FONT_LIMIT = 16 * 1024 * 1024 };
typedef struct {
    const uint8_t *p;
    unsigned bit, limit;
} Bits;

static uint32_t be24(const uint8_t *p) {
    return p[0] * 65536u + p[1] * 256u + p[2];
}
static uint32_t be32(const uint8_t *p) {
    return be24(p) * 256u + p[3];
}
static uint32_t le32(const uint8_t *p) {
    return p[0] + p[1] * 256u + p[2] * 65536u + p[3] * 16777216u;
}

typedef struct {
    int parent, branch;
    unsigned weight;
} Node;

static void bind_child(Node *t, int i, int branch) {
    t[i].branch = branch;
    if (branch > 0) t[branch].parent = t[branch+1].parent = i;
}

// The siblings of an internal node occupy an adjacent pair. Swapping
// subtrees of equal weight leaves all ancestor weights unchanged.
static void update(Node *t, int i) {
    while (i > 1) {
        int first = i;
        while (first > 1 && t[first - 1].weight == t[i].weight) --first;
        if (first != i) {
            int b = t[first].branch;
            bind_child(t, first, t[i].branch);
            bind_child(t, i, b);
            i = first;
        }
        ++t[i].weight;
        i = t[i].parent;
    }
    ++t[1].weight;
}

static void seed(Node *t, int n, int symbol, int times) {
    while (times-- > 0) {
        for (int i = 1; i < 2*n; ++i) {
            if (t[i].branch == -symbol) {
                update(t, i);
                break;
            }
        }
    }
}

static void start_tree(Node *t, int n) {
    for (int i = 2*n - 1; i > 0; --i) {
        t[i].parent = i / 2;
        t[i].branch = i < n ? 2*i : n-i;
        t[i].weight = i < n ? t[2*i].weight + t[2*i+1].weight : 1;
    }
    if (n == 8) {
        for (int i = 0; i < 16; ++i) seed(t, n, i % 8, 1);
    } else {
        seed(t, n, 256, 1);
        seed(t, n, 257, 1);
        seed(t, n, n-3, 12);
        seed(t, n, n-2, 6);
    }
}

static int symbol(Bits *bits, Node *t) {
    int i = 1;
    while (t[i].branch > 0) {
        if (bits->bit == bits->limit) return -1;
        unsigned k = bits->bit++;
        i = t[i].branch + ((bits->p[k/8] >> (7 - k%8)) & 1);
    }
    int v = -t[i].branch;
    update(t, i);
    return v;
}

static int expand(Bits *bits, uint8_t *dst, unsigned size) {
    Node main_tree[2*SYMBOLS], lengths[16], distances[16];
    int dup = 264;
    for (unsigned x = 8; x < size; x *= 8) dup += 8;
    start_tree(main_tree, dup + 3);
    start_tree(lengths, 8);
    start_tree(distances, 8);
    unsigned at = 0;
    for (int a = 0; a < 32; ++a)
        for (int b = 0; b < 96; ++b) {
            dst[at++] = (uint8_t)a;
            dst[at++] = (uint8_t)b;
        }
    for (int i = 0; i < 1024; ++i) dst[at++] = (uint8_t)(i/4);
    unsigned end = size + WINDOW;
    while (at < end) {
        int s = symbol(bits, main_tree);
        if (s < 0) return 0;
        if (s < 256) dst[at++] = (uint8_t)s;
        else if (s >= dup) {
            dst[at] = dst[at-2*(s-dup+1)];
            ++at;
        } else {
            int v = s % 8;
            unsigned n = v % 4;
            for (int i = 0; v >= 4; ++i) {
                v = symbol(bits, lengths);
                if (i >= 12 || v < 0) return 0;
                n = 4*n + v%4;
            }
            unsigned d = 0;
            for (int i = (s-256)/8; i >= 0; --i) {
                int digit = symbol(bits, distances);
                if (digit < 0) return 0;
                d = 8*d + digit;
            }
            n += d >= 511 ? 3 : 2;
            if (n > end-at || d+n > at) return 0;
            memcpy(dst+at, dst+at-d-n, n);
            at += n;
        }
    }
    return 1;
}

static int valid_sfnt(const uint8_t *p, unsigned len, int compressed) {
    if (len < 12) return 0;
    if (memcmp(p, "OTTO", 4) && (compressed || be32(p) != 65536u)) return 0;
    unsigned count = p[4]*256u + p[5];
    if (!count || count > (len-12)/16) return 0;
    int has_outline = 0;
    for (unsigned i = 0; i < count; ++i) {
        const uint8_t *entry = p+12+16*i;
        unsigned addr = be32(entry+8);
        if (addr > len || be32(entry+12) > len-addr) return 0;
        if (!memcmp(entry,"CFF ",4) || (!compressed && !memcmp(entry,"glyf",4))) has_outline = 1;
    }
    return has_outline;
}

// MTX stores contour counts followed by a flag plane and packed deltas.
// Rebuild unhinted outlines for display. The two bytecode streams are
// deliberately ignored. Saving a presentation retains the original EOT.
typedef struct {
    const uint8_t *p;
    unsigned left;
} Cursor;

static unsigned u16(const uint8_t *p) { return p[0]*256u + p[1]; }
static void put16(uint8_t *p, unsigned v) {
    p[0] = (uint8_t)(v>>8);
    p[1] = (uint8_t)v;
}
static void put32(uint8_t *p, unsigned v) {
    put16(p, v>>16);
    put16(p+2, v);
}
static const uint8_t *take(Cursor *s, unsigned n) {
    if (s->left < n) return NULL;
    const uint8_t *at = s->p;
    s->p += n;
    s->left -= n;
    return at;
}
static int count255(Cursor *s) {
    const uint8_t *p = take(s,1);
    if (!p) return -1;
    if (*p < 253) return *p;
    const uint8_t *tail = take(s, *p == 253 ? 2 : 1);
    if (!tail) return -1;
    return *p == 253 ? (int)u16(tail) : *tail + (*p == 254 ? 506 : 253);
}

static int delta(Cursor *s, unsigned f, int *x, int *y) {
    unsigned n = f < 84 ? 1 : f < 120 ? 2 : f < 124 ? 3 : 4;
    const uint8_t *p = take(s,n);
    if (!p) return 0;
    int dx, dy;
    if (f < 20) {
        int d = ((f%10)>>1)*256 + *p;
        if (!(f&1)) d = -d;
        *x = f < 10 ? 0 : d;
        *y = f < 10 ? d : 0;
        return 1;
    }
    if (f < 84) {
        dx = 1 + 16*((f-20)/16) + (p[0]>>4);
        dy = 1 + 16*(((f-20)/4)%4) + (p[0]&15);
    } else if (f < 120) {
        dx = 1 + 256*((f-84)/12) + p[0];
        dy = 1 + 256*(((f-84)/4)%3) + p[1];
    } else if (f < 124) {
        dx = be24(p)>>12;
        dy = be24(p)&4095;
    } else {
        dx = u16(p);
        dy = u16(p+2);
    }
    *x = (int16_t)(f&1 ? dx : -dx);
    *y = (int16_t)(f&2 ? dy : -dy);
    return 1;
}

static int compound(Cursor *s, uint8_t *out, unsigned cap) {
    const uint8_t *bounds = take(s,8);
    if (!bounds || cap < 10) return -1;
    put16(out,65535);
    memcpy(out+2,bounds,8);
    unsigned at = 10, flags;
    do {
        const uint8_t *part = take(s,2);
        if (!part) return -1;
        flags = u16(part);
        unsigned n = 4 + ((flags&1) ? 4 : 2) +
                     ((flags&128) ? 8 : (flags&64) ? 4 : (flags&8) ? 2 : 0);
        if (n > cap-at || !take(s,n-2)) return -1;
        memcpy(out+at,part,n);
        put16(out+at,flags & ~256u);
        at += n;
    } while (flags&32);
    if ((flags&256) && (count255(s)<0 || count255(s)<0)) return -1;
    return (int)at;
}

static int outline(Cursor *s, uint8_t *out, unsigned cap) {
    const uint8_t *first = take(s,2);
    if (!first) return -1;
    unsigned contours = u16(first);
    if (contours == 65535) return compound(s,out,cap);
    const uint8_t *bounds = NULL;
    if (contours == 32767) {
        const uint8_t *meta = take(s,10);
        if (!meta) return -1;
        contours = u16(meta);
        bounds = meta+2;
    }
    if (!contours) return 0;
    unsigned at = 12+2*contours;
    if (contours >= 32767 || at > cap) return -1;
    put16(out,contours);
    unsigned points = 1;
    for (unsigned i = 0; i < contours; ++i) {
        int n = count255(s);
        if (n < 0 || (n == 0 && i) || points+n > 65535) return -1;
        points += n;
        put16(out+10+2*i,points-1);
    }
    const uint8_t *flags = take(s,points);
    if (!flags || points*5 > cap-at) return -1;
    put16(out+at-2,0);
    int x = 0, y = 0, l = 32767, r = -32768, t = 32767, b = -32768;
    for (unsigned i = 0; i < points; ++i) {
        int dx,dy;
        if (!delta(s,flags[i]&127,&dx,&dy)) return -1;
        out[at+i] = (flags[i]&128) ? 0 : 1;
        put16(out+at+points+2*i,dx);
        put16(out+at+3*points+2*i,dy);
        x = (int16_t)(x+dx);
        y = (int16_t)(y+dy);
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
    }
    if (count255(s)<0 || count255(s)<0) return -1;
    if (bounds) memcpy(out+2,bounds,8);
    else {
        put16(out+2,l);
        put16(out+4,t);
        put16(out+6,r);
        put16(out+8,b);
    }
    at += 5*points;
    if (at%2) {
        if (at >= cap) return -1;
        out[at++] = 0;
    }
    return (int)at;
}

// All offsets below refer to distinct, four-byte aligned destination
// regions. Directory lengths are unpadded. Checksums include zero padding.
static uint32_t checksum(const uint8_t *p, unsigned len) {
    uint32_t v = 0;
    for (unsigned i = 0; i < len; i+=4) v += be32(p+i);
    return v;
}
static unsigned aligned(unsigned n) { return (n+3)&~3u; }
static int font_outlines(const uint8_t *src, unsigned len, uint8_t *out, unsigned cap) {
    unsigned tables = u16(src+4);
    if (!tables || tables > 256 || 12+16*tables > len || 12+16*tables > cap) return 0;
    unsigned at = 12+tables*16, count = 0, glyphs = 0;
    uint8_t *head = NULL, *loc = NULL, *glyf = NULL;
    Cursor s = {0};
    for (unsigned i = 0; i < tables; ++i) {
        const uint8_t *e = src+12+16*i;
        unsigned addr = be32(e+8), n = be32(e+12);
        if (addr > len || n > len-addr) return 0;
        if (!memcmp(e,"cvt ",4) || !memcmp(e,"fpgm",4) || !memcmp(e,"prep",4) ||
            !memcmp(e,"hdmx",4) || !memcmp(e,"VDMX",4) || !memcmp(e,"DSIG",4)) continue;
        uint8_t *entry = out+12+16*count++;
        memcpy(entry,e,4);
        if (!memcmp(e,"loca",4)) {
            if (loc) return 0;
            loc = entry;
        } else if (!memcmp(e,"glyf",4)) {
            if (glyf) return 0;
            glyf = entry;
            s.p = src+addr;
            s.left = n;
        } else {
            if (aligned(n) > cap-at) return 0;
            put32(entry+8,at);
            put32(entry+12,n);
            memcpy(out+at,src+addr,n);
            memset(out+at+n,0,aligned(n)-n);
            if (!memcmp(e,"head",4)) {
                if (n < 54 || head) return 0;
                head = out+at;
                put16(head+50,1);
                put32(head+8,0);
            }
            if (!memcmp(e,"maxp",4)) {
                if (n < 6) return 0;
                glyphs = u16(out+at+4);
            }
            at += aligned(n);
        }
    }
    if (!glyphs || !glyf || !loc || !head) return 0;
    unsigned locsize = 4*(glyphs+1);
    if (locsize > cap-at) return 0;
    uint8_t *offsets = out+at;
    put32(loc+8,at);
    put32(loc+12,locsize);
    at += locsize;
    unsigned base = at;
    put32(glyf+8,base);
    for (unsigned i = 0; i < glyphs; ++i) {
        put32(offsets+4*i,at-base);
        int n = outline(&s,out+at,cap-at);
        if (n < 0) return 0;
        at += (unsigned)n;
    }
    put32(offsets+4*glyphs,at-base);
    put32(glyf+12,at-base);
    if (aligned(at)>cap) return 0;
    memset(out+at,0,aligned(at)-at);
    at = aligned(at);
    unsigned order = 0;
    while ((2u<<order) <= count) ++order;
    put32(out,65536);
    put16(out+4,count);
    put16(out+6,16u<<order);
    put16(out+8,order);
    put16(out+10,16*count-(16u<<order));
    memset(out+12+16*count,0,16*(tables-count));
    for (unsigned i = 0; i < count; ++i) {
        uint8_t *e = out+12+16*i;
        put32(e+4,checksum(out+be32(e+8),be32(e+12)));
    }
    put32(head+8,0xb1b0afbaU-checksum(out,at));
    return (int)at;
}

// The query bounds the largest expanded TrueType outline. Use the actual
// returned length, and discard the entire buffer on any failure.
int32_t office_slide_font(const uint8_t *data, int64_t count, uint8_t *out, int64_t capacity) {
    if (!data || count < 82 || count > FONT_LIMIT || le32(data) != count ||
        data[34] != 'L' || data[35] != 'P') return 0;
    unsigned size = le32(data+4), flags = le32(data+12);
    if (size < 14 || size > count-82) return 0;
    const uint8_t *p = data+count-size;
    if (flags == 0) {
        if (!valid_sfnt(p, size, 0)) return 0;
        if (out && capacity >= size) memcpy(out,p,size);
        return (int32_t)size;
    }
    if (flags != 4 || p[0] != 3 || (p[10]&128)) return 0;
    unsigned stop = be24(p+4), len = be32(p+10) >> 7;
    if (stop < 14 || stop > be24(p+7) || be24(p+7) > size || len < 12 || len > FONT_LIMIT) return 0;
    unsigned bound = 3*len + 1024*1024;
    if (!out || capacity < len) return (int32_t)bound;
    if (capacity > bound) capacity = bound;
    Bits bits = { p+10, 25, (stop-10)*8 };
    uint8_t *buffer = malloc(WINDOW+len);
    if (!buffer) return 0;
    int result = 0;
    uint8_t *sfnt = buffer+WINDOW;
    if (expand(&bits,buffer,len)) {
        if (be32(sfnt) == 65536u) result = font_outlines(sfnt,len,out,(unsigned)capacity);
        else if (valid_sfnt(sfnt,len,1)) {
            memcpy(out,sfnt,len);
            result = (int)len;
        }
    }
    free(buffer);
    return result;
}
