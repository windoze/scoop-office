// Expose the browser worker messaging contract to the linked module in Node.
// The test can hold the pager after a real closed-page callback. No Wasm
// entry point, measurement, edit or rasterization is replaced by the host.
import { parentPort, workerData } from "node:worker_threads";

const gate = new Int32Array(workerData.gate);
globalThis.self = globalThis;
self.postMessage = (message, transfer) => {
  parentPort.postMessage(message, transfer);
  if (message.progress && Atomics.load(gate, 0) === 0) {
    if (Atomics.wait(gate, 0, 0, 30000) === "timed-out")
      throw new Error("Editor waited for background pagination");
  }
};
await import(workerData.entry);
parentPort.on("message", data => self.onmessage({ data }));
