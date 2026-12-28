#include <emscripten.h>
#include <stdint.h>

EM_JS(int, panel_input, (uint8_t *out, int capacity), {
    const input = globalThis["officePanelPort"].input;
    if (out && capacity === input.length) HEAPU8.set(input, out);
    return input.length;
});
EM_JS(void, panel_output, (int error, const uint8_t *p, int length), {
    const port = globalThis["officePanelPort"];
    port.error = error;
    port.output = port.decoder.decode(HEAPU8.subarray(p, p + length));
});

int office_panel_read(uint8_t *out, int capacity) { return panel_input(out, capacity); }
void office_panel_write(int error, const uint8_t *p, int n) { panel_output(error, p, n); }
