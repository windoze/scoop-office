import assert from "node:assert/strict";
import { recalculate } from "../web/calculate.mjs";

const formula = (row, expr, value = "") => ({ row, col: 0, kind: "number", formula: expr, value });
const cells = [
  formula(0, "A2+1"), formula(1, "SUM(B2:$B$1,2)"),
  formula(2, "AVERAGE(B1:B3)"), formula(3, "MIN(B1:B3) + MAX(B1:B3)"),
  formula(4, "COUNT(B1:B4)"), formula(5, "'分 表'!A1 + (B1 * -B2 / 2)"),
  formula(6, "A8"), formula(7, "SUM(A7:A8)"),
  formula(8, "1 / 0"), formula(9, "UNKNOWN(2)", "117"),
  formula(10, "SUM('分 表'!A1:XFD1048576)"), formula(11, "10-5-2 + 50%"),
  formula(12, "A9 + 1"), formula(13, "B1+2*3^2"), formula(14, "B2 > 0", "1"),
  { row: 0, col: 1, kind: "number", value: "2" },
  { row: 1, col: 1, kind: "number", value: "4" },
  { row: 2, col: 1, kind: "text", value: "9" },
];
const book = { sheets: [
  { name: "主表", cells },
  { name: "分 表", cells: [
    { row: 0, col: 0, kind: "number", value: "6" },
    { row: 1048575, col: 16383, kind: "number", value: "3" },
  ] },
] };
recalculate(book);
assert.deepEqual(cells.slice(0, 15).map(c => c.value),
  ["9", "8", "3", "6", "2", "2", "#CIRC!", "#CIRC!", "#DIV/0!", "117", "9", "3.5", "#DIV/0!", "20", "1"]);
assert.equal(cells[6].kind, "error");
cells[15].value = "6";
cells[7].formula = "B2";
recalculate(book);
assert.equal(cells[0].value, "13");
assert.equal(cells[6].value, "4");
assert.equal(cells[6].kind, "number");
console.log("Verified sparse range and cross-sheet formulas, edit propagation, caches and cycles");
