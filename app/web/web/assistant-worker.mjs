import run from "./assistant.web/app.mjs";

// A private instance owns the Fetch requests and typed history for one turn.
// The editor sends the initial settings, then one result per complete tool.
const encoder = new TextEncoder();
let started = false;
self.onmessage = async ({ data }) => {
  if (globalThis.officeInbox) return self.postMessage({ kind:4 });
  globalThis.officeInbox = encoder.encode(JSON.stringify(data));
  if (started) return;
  started = true;
  try {
    const app = await run();
    await app.done;
  } catch {
    self.postMessage({ kind:4 });
  }
};
