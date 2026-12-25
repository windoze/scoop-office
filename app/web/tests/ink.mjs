import assert from "node:assert/strict";

// Screen-only deltas are provisional. No exports, hit tests or subsequent
// solves may observe them as the authoritative layout.
export function checkInk(run, paginate) {
  run("new");
  const first = paginate(run("type", "你好 scoop"));
  const screen = state => run("render", "", [0, state.generation, 0, 1]);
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
    assert(Buffer.from(base.pixels).equals(Buffer.from(full.pixels)),
      "Stale or misplaced text in the edit preview");
    base = full;
  }
  verify(run("type", "字", [0]));
  verify(run("erase", "", [0]));
  const structural = run("type", "\nsecond line", [0]);
  assert(!run("ink", "", [0, structural.generation]).pixels);
  assert(screen(paginate(structural)).pixels);
}
