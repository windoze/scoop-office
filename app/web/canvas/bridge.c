#include <emscripten.h>
#include <stdint.h>

// A port belongs to one mount, even when several editors share a document.
EM_JS(int, read_editor_buffer, (int field, uint8_t *out, int capacity), {
    const port = Module["scoopWindow"].canvas[Symbol.for("scoop.office")];
    const names = ["NotoSansCJKsc-Regular.otf", "DejaVuSans.ttf", "DejaVuSerif.ttf", "DejaVuSansMono.ttf"];
    const data = field >= 2 ? Module["scoopResources"].get(names[field - 2]) : field ? port.text : port.data;
    if (!data) return -1;
    if (out && capacity === data.length) HEAPU8.set(data, out);
    return data.length;
});

EM_JS(void, send_editor_buffer, (int field, uint8_t *src, int length), {
    const port = Module["scoopWindow"].canvas[Symbol.for("scoop.office")];
    port.receive(field, HEAPU8.slice(src, src + length));
});

int editor_read(int field, uint8_t *out, int capacity) {
    return read_editor_buffer(field, out, capacity);
}
void editor_send(int field, uint8_t *src, int length) {
    send_editor_buffer(field, src, length);
}

typedef int (*Dispatch)(void *, int);
typedef int (*Retire)(void *);
EM_JS(void, bind_editor, (Dispatch call, void *ctx, Retire release, void *owner), {
    const events = Module["scoopWindow"];
    const port = events.canvas[Symbol.for("scoop.office")];
    const detach = events.detach;
    const retire = events.retire;
    port.dispatch = kind => events.deliver(() => wasmTable.get(call)(ctx, kind));
    events.detach = () => {
        port.dispatch = null;
        if (detach) detach.call(events);
    };
    events.retire = () => {
        let status = 1;
        try {
            if (retire) status = retire.call(events);
        } finally {
            if (wasmTable.get(release)(owner) !== 1) status = 0;
        }
        return status;
    };
});

void office_bind(int panel, Dispatch call, void *ctx, Retire release, void *owner) {
    bind_editor(call, ctx, release, owner);
}

// Same ABI as platform/civil_time.c. Pass a double to JS so the bridge is
// independent of Emscripten's i64 convention. Time-zone offsets are seconds.
EM_JS(int, civil_offset, (double seconds), {
    return -60 * new Date(seconds * 1000).getTimezoneOffset();
});
int64_t scoop_office_local_offset(int64_t seconds) { return civil_offset((double)seconds); }
