#include <emscripten.h>
#include <stdint.h>

// The model worker has at most one tool outstanding. Only copy completed
// UTF-8 messages across the Wasm boundary. Never expose a live heap view.
EM_JS(int, read_inbox, (uint8_t *out, int n), {
    const data = globalThis.officeInbox;
    if (!data) return 0;
    if (out && n === data.length) {
        HEAPU8.set(data, out);
        globalThis.officeInbox = null;
    }
    return data.length;
});
EM_JS(void, send_message, (int kind, const uint8_t *p, int n), {
    const value = new TextDecoder().decode(HEAPU8.subarray(p, p + n));
    globalThis.postMessage({kind, value});
});

int office_inbox(uint8_t *out, int n) { return read_inbox(out, n); }
void office_emit(int kind, const uint8_t *p, int n) { send_message(kind, p, n); }
