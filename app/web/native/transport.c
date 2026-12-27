// The worker owns one mounted Scoop application. No Wasm pointer leaves a call.
#include <emscripten.h>
#include <stdint.h>
#include <stdlib.h>

typedef int (*Dispatch)(void *, int);
typedef int (*Retire)(void *);

EM_JS(void, bind_word, (Dispatch call, void *ctx, Retire release, void *owner), {
    const events = Module["scoopWindow"];
    const port = globalThis["wordLitePort"];
    port.dispatch = kind => events.deliver(() => wasmTable.get(call)(ctx, kind));
    events.detach = () => { port.dispatch = null; };
    events.retire = () => wasmTable.get(release)(owner);
});

void word_bind(Dispatch call, void *ctx, Retire release, void *owner) {
    bind_word(call, ctx, release, owner);
}

EM_JS(double, read_parameter, (int index), {
    return globalThis["wordLitePort"].input.args[index] || 0;
});

double word_parameter(int index) { return read_parameter(index); }

EM_JS(int, read_buffer, (int text, uint8_t *out, int capacity), {
    const port = globalThis["wordLitePort"];
    const fonts = ["NotoSansCJKsc-Regular.otf", "DejaVuSans.ttf", "DejaVuSerif.ttf", "DejaVuSansMono.ttf"];
    const data = text >= 2 ? Module["scoopResources"].get(fonts[text - 2]) : (text ? port.text : port.input.data);
    if (out && capacity === data.length) HEAPU8.set(data, out);
    return data.length;
});

int word_read(int text, uint8_t *out, int capacity) { return read_buffer(text, out, capacity); }

// Only the worker owns the Wasm heap. Transfer an independent frame so
// the next draw cannot overwrite pixels queued for presentation.
uint8_t *word_pixel_buffer(int size) { return malloc(size); }
void word_pixel_free(uint8_t *data) { free(data); }
EM_JS(void, send_pixels, (const uint8_t *data, int width, int height, int bodyPage, int top, int pageHeight), {
    const out = globalThis["wordLitePort"].output;
    out.pixels = HEAPU8.slice(data, data + width * height * 4);
    out.pixelWidth = width;
    out.pixelHeight = height;
    if (height !== pageHeight) {
        out.pixelTop = top;
        out.pageHeight = pageHeight;
    }
    if (bodyPage >= 0) out.bodyPage = bodyPage;
});
void word_pixels(const uint8_t *data, int width, int height, int bodyPage, int top, int pageHeight) {
    send_pixels(data, width, height, bodyPage, top, pageHeight);
}

// A Blob owns the image after the call, independently of Wasm heap growth.
EM_JS(void, send_slide_image, (const uint8_t *bytes, int length), {
    const out = globalThis["wordLitePort"].output;
    if (!out.media) out.media = [];
    const type = ({137:"image/png", 255:"image/jpeg", 71:"image/gif", 82:"image/webp"})[HEAPU8[bytes]];
    const data = HEAPU8.subarray(bytes, bytes + length);
    out.media.push(type && length >= 4
        ? new Blob([data.buffer instanceof ArrayBuffer ? data : data.slice()], {type})
        : null);
});
void word_slide_image(const uint8_t *p, int length) { send_slide_image(p, length); }

EM_JS(void, send_bytes, (const uint8_t *bytes, int length, int bodyPage), {
    const out = globalThis["wordLitePort"].output;
    out.bytes = HEAPU8.slice(bytes, bytes + length);
    if (bodyPage >= 0) out.bodyPage = bodyPage;
});
void word_bytes(const uint8_t *p, int length, int bodyPage) { send_bytes(p, length, bodyPage); }

EM_JS(void, send_string, (int field, const uint8_t *bytes, int length), {
    const port = globalThis["wordLitePort"];
    const keys = ["message", "selected", "error", "source", "historyId", "family", "revision", "collaborationVersion", "observerName", "anchorVersion", "pageMargin"];
    port.output[keys[field]] = port.decoder.decode(HEAPU8.subarray(bytes, bytes + length));
});
void word_string(int field, const uint8_t *p, int length) { send_string(field, p, length); }

EM_JS(void, send_rect, (int caret, int page, double x, double y, double w, double h), {
    const out = globalThis["wordLitePort"].output;
    const box = { page, x, y, w, h };
    if (caret > 1) {
        const cursor = !!(caret & 1);
        const tone = (caret >> 1) - 1;
        const name = cursor ? out.observerName : "";
        (out.presence || (out.presence = [])).push({ ...box, cursor, tone, name, margin: Number(out.pageMargin) });
    } else if (caret) out.caret = box;
    else out.boxes.push(box);
});
void word_rect(int caret, int page, double x, double y, double w, double h) {
    send_rect(caret, page, x, y, w, h);
}

EM_JS(void, send_state, (int generation, int chars, double width, double height,
                         double size, int bold, int italic, int flags, int tracking), {
    Object.assign(globalThis["wordLitePort"].output,
        { generation, chars, width, height, size, bold, italic, flags, tracking });
});
void word_state(int generation, int chars, double width, double height,
                double size, int bold, int italic, int flags, int tracking) {
    send_state(generation, chars, width, height, size, bold, italic, flags, tracking);
}

EM_JS(void, page_status, (int version, int count, int estimate, int start, int end, int complete, int notify), {
    const port = globalThis["wordLitePort"];
    const progress = { generation: version, count, estimate, start, end, complete: !!complete };
    if (notify) port.progress(progress);
    else Object.assign(port.output, progress);
});
void word_pages(int version, int count, int estimate, int start, int end, int complete, int notify) {
    page_status(version, count, estimate, start, end, complete, notify);
}

EM_JS(void, view_position, (int anchor, int left, int cursor, int right), {
    globalThis["wordLitePort"].output.position = [anchor, left, cursor, right];
});
void word_position(int anchor, int left, int cursor, int right) {
    view_position(anchor, left, cursor, right);
}

EM_JS(void, scroll_anchor, (int offset, double value), {
    const out = globalThis["wordLitePort"].output;
    if (offset >= 0) out.anchor = [offset, value];
    else out.scroll = value;
});
void word_anchor(int offset, double value) { scroll_anchor(offset, value); }
