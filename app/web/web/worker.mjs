import { startEngine } from "./engine.mjs";

// The compiler loader uses fetch for its binaries and font pack. Scope this
// adapter to the private worker and to module initialization only. Node tests
// use the same compiler loader directly from the staged file tree.
async function boot() {
  const onPage = progress => self.postMessage({ progress });
  if (import.meta.url.startsWith("file:")) return startEngine(onPage);
  const { assets } = await new Promise(resolve => {
    self.onmessage = event => resolve(event.data);
  });
  const request = self.fetch;
  self.fetch = (input, options) => {
    const url = input instanceof Request ? input.url : new URL(input, import.meta.url).href;
    const file = assets.get(url);
    return file ? Promise.resolve(new Response(file)) : request.call(self, input, options);
  };
  try { return await startEngine(onPage); }
  finally { self.fetch = request; }
}

try {
  const engine = await boot();
  self.onmessage = ({ data: { id, expected, ...input } }) => {
    try {
      const value = engine.run(input);
      if (expected !== undefined) {
        // Replicas must stay at exactly the editor's document and selection.
        if (value.generation !== expected.generation ||
            value.position.some((v, i) => v !== expected.position[i]))
          throw new Error("排版副本与当前文档不同步");
        return;
      }
      const bytes = value.pixels ?? value.bytes;
      self.postMessage({ id, value }, bytes ? [bytes.buffer] : []);
    } catch (error) {
      if (expected !== undefined) self.postMessage({ fatal: error.message });
      else self.postMessage({ id, error: error.message });
    }
  };
  self.postMessage({ ready: true });
} catch (error) {
  self.postMessage({ fatal: String(error) });
}
