#include <emscripten.h>

typedef int (*Dispatch)(void *, int);
typedef int (*Retire)(void *);

EM_JS(void, bind_office, (int panel, Dispatch call, void *ctx, Retire release, void *owner), {
    const events = Module["scoopWindow"];
    const port = panel ? globalThis["officePanelPort"] : globalThis["wordLitePort"];
    port.dispatch = kind => events.deliver(() => wasmTable.get(call)(ctx, kind));
    events.detach = () => { port.dispatch = null; };
    events.retire = () => wasmTable.get(release)(owner);
});

void office_bind(int panel, Dispatch call, void *ctx, Retire release, void *owner) {
    bind_office(panel, call, ctx, release, owner);
}
