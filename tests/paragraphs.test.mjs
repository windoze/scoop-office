import assert from "node:assert/strict";
import { test } from "node:test";
import { compareParagraphs } from "../app/web/web/collaboration.mjs";

function compare(a, b) {
  const parts = compareParagraphs(a, b);
  for (const part of parts) {
    for (const value of [part.keep, part.del, part.ins]) {
      if (value) assert.equal(value, value.toWellFormed());
    }
  }
  assert.equal(parts.map(x => x.keep || x.del || "").join(""), a);
  assert.equal(parts.map(x => x.keep || x.ins || "").join(""), b);
  return parts.filter(x => !x.keep);
}

test("a deleted blank line and a distant rewrite leave unchanged paragraphs intact", () => {
  const old = "军情\n\n此段未动。\n第三章\n原稿";
  const current = "军情\n此段未动。\n第三章\n收尾\n过桥";
  const edits = compare(old, current);
  assert.deepEqual(edits, [{ del:"\n", ins:"" }, { del:"原稿", ins:"收尾\n过桥" }]);
});

test("revision comparisons preserve both texts, surrogate pairs and large manuscripts", () => {
  assert.deepEqual(compare("三百人", "二百人"), [{ del:"三", ins:"二" }]);
  compare("甲🦋\n乙😀\n", "甲🦅\n乙🦋\n");
  compare("🔒", "🔓");
  compare("甲\n".repeat(9000), "甲\n".repeat(8999) + "乙");
  compare("", "新稿\n");
  compare("旧稿", "");
  compare("长".repeat(50), "短".repeat(60));
  compare("甲\n\n乙\n乙\n丙", "乙\n丙\n甲");
});
