import assert from "node:assert/strict";

// Screen-only deltas are provisional. No exports, hit tests or subsequent
// solves may observe them as the authoritative layout.
export function checkInk(run, paginate) {
  run("new");
  const first = paginate(run("type", "你好 scoop"));
  const screen = (state) => run("render", "", [0, state.generation, 0, 1]);
  let base = screen(first);
  function verify(state) {
    const args = [0, state.generation];
    assert(!run("ink", "", [0, state.generation - 1]).pixels);
    const patch = run("ink", "", args);
    assert(patch.pixels && patch.pixelHeight < base.pixelHeight);
    assert.equal(patch.pageHeight, base.pixelHeight);
    assert.equal(patch.pixelWidth, base.pixelWidth);
    assert(patch.pixelTop >= 0 && patch.pixelTop + patch.pixelHeight <= patch.pageHeight);
    assert(!run("ink", "", args).pixels);
    assert(!screen(state).pixels);
    const full = screen(paginate(state));
    assert(patch.caret);
    assert.deepEqual(patch.caret, full.caret);
    base.pixels.set(patch.pixels, patch.pixelTop * patch.pixelWidth * 4);
    assert(
      Buffer.from(base.pixels).equals(Buffer.from(full.pixels)),
      "Stale or misplaced text in the edit preview"
    );
    base = full;
  }
  verify(run("type", "字", [0]));
  verify(run("erase", "", [0]));
  const structural = run("type", "\nsecond line", [0]);
  assert(!run("ink", "", [0, structural.generation]).pixels);
  assert(screen(paginate(structural)).pixels);
  // Compare identical screen rasters after moving the caret off both errors.
  // Proof marks should occupy two distant rows, never exports or history.
  run("new");
  const text = "Teh road is clear.\nToday we walk.\nTeh river is clear.\n中文";
  const clean = paginate(run("type", text));
  const saved = run("save");
  const before = screen(clean);
  const exported = run("render", "", [0, clean.generation]).bytes;
  const proof = paginate(run("command", "检查文档"));
  const end = new TextEncoder().encode(text).length;
  const middle = text.indexOf("Today");
  run("place", "", [middle, 0, middle, 0]);
  const caret = run("geometry", "", [0, proof.generation]).caret;
  const middleRow = (caret.y + caret.h / 2) * before.pixelHeight / clean.height;
  run("place", "", [end, 0, end, 0]);
  const marked = screen(proof);
  const rows = new Set();
  for (let i = 0; i < before.pixels.length; i++)
    if (before.pixels[i] !== marked.pixels[i]) rows.add(Math.floor(i / (4 * before.pixelWidth)));
  assert(Math.min(...rows) < middleRow && Math.max(...rows) > middleRow,
    "Expected spelling marks above and below the correctly spelled middle line");
  assert.deepEqual(run("render", "", [0, proof.generation]).bytes, exported);
  assert.equal(run("save").source, saved.source);
  assert.equal(proof.historyId, clean.historyId);
  const clear = paginate(run("command", "清除标记"));
  assert(Buffer.from(before.pixels).equals(Buffer.from(screen(clear).pixels)));
  console.log("Verified separate proofing overlays, clean export and unchanged history");
}
