// Only arithmetic, A1 operands and these reductions are interpreted. Formula
// text is never executed. Unknown functions retain the imported cached result.
const aggregate = new Set(["SUM", "COUNT", "AVERAGE", "MIN", "MAX"]);
const unsupported = Symbol("unsupported");
const empty = Object.freeze({ kind: "blank", value: "" });
const numeric = n => {
  if (!Number.isFinite(n)) throw "#NUM!";
  return { kind: "number", value: String(n) };
};
function number(cell) {
  if (cell.kind === "error") throw cell.value;
  if (cell.kind === "blank") return 0;
  if (cell.kind !== "number" && cell.kind !== "boolean" && cell.kind !== "text") throw unsupported;
  if (cell.value === "" || !Number.isFinite(Number(cell.value))) throw "#VALUE!";
  return Number(cell.value);
}

function address(s) {
  const match = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i.exec(s);
  if (!match) throw unsupported;
  let col = 0;
  for (const c of match[1].toUpperCase()) col = col * 26 + c.charCodeAt(0) - 64;
  const row = Number(match[2]);
  if (col > 16384 || row > 1048576) throw "#REF!";
  return { row: row - 1, col: col - 1 };
}

const key = p => p.row * 16384 + p.col;

class SheetIndex {
  constructor(sheet) {
    this.lookup = new Map(sheet.cells.map(cell => [key(cell), cell]));
  }
  // Do not materialize empty rectangles. A single-cell range at the last row
  // should cost the same as one at the top of an otherwise empty worksheet.
  *range(a, b) {
    const start = Math.min(a.row, b.row), end = Math.max(a.row, b.row);
    const left = Math.min(a.col, b.col), right = Math.max(a.col, b.col);
    this.sorted ??= [...this.lookup.values()].sort((x, y) => key(x) - key(y));
    let lo = 0, hi = this.sorted.length;
    while (lo < hi) {
      const m = Math.floor((lo + hi) / 2);
      if (this.sorted[m].row < start) lo = m + 1;
      else hi = m;
    }
    for (let i = lo; i < this.sorted.length && this.sorted[i].row <= end; i++) {
      const c = this.sorted[i];
      if (c.col >= left && c.col <= right) yield c;
    }
  }
}

const precedence = new Map([["+", 1], ["-", 1], ["*", 2], ["/", 2], ["^", 3]]);
function parse(formula, here, sheets, resolve) {
  if (formula.length > 8192) throw unsupported;
  const pattern = /\s*(?:'(?:(?:'')|[^'])*'!|[\p{L}_][\p{L}\d_.]*!|\$?[A-Za-z_][A-Za-z_0-9.$]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?|[+\-*/^%:(),;])/uy;
  let token, visits = 0;
  function advance() {
    if (pattern.lastIndex === formula.length) { token = ""; return; }
    const match = pattern.exec(formula);
    if (!match) throw unsupported;
    token = match[0].trim();
  }
  function take(value) {
    if (token !== value) return false;
    advance();
    return true;
  }
  function operand(depth) {
    if (depth > 120) throw unsupported;
    if (take("-")) return numeric(-number(operand(depth + 1)));
    if (take("+")) return numeric(number(operand(depth + 1)));
    if (take("(")) {
      const inner = expression(1, depth + 1);
      if (!take(")")) throw unsupported;
      return inner;
    }
    if (/^[\d.]/.test(token)) {
      const value = numeric(Number(token));
      advance();
      return value;
    }
    const name = token.toUpperCase();
    if (aggregate.has(name)) {
      advance();
      if (!take("(")) throw unsupported;
      let count = 0, sum = 0, min = Infinity, max = -Infinity;
      function include(cell) {
        if (cell.kind === "error" && (name !== "COUNT" || cell.value === "#CIRC!")) throw cell.value;
        if (cell.kind !== "number") return;
        const n = number(cell);
        count++;
        sum += n;
        min = Math.min(min, n);
        max = Math.max(max, n);
      }
      if (!take(")")) {
        do {
          const arg = expression(1, depth + 1);
          if (arg.range) {
            for (const cell of arg.range) {
              if (++visits > 1000000) throw unsupported;
              include(resolve(cell, arg.sheet));
            }
          } else include(arg);
        } while (take(",") || take(";"));
        if (!take(")")) throw unsupported;
      }
      if (name === "COUNT") return numeric(count);
      if (name === "AVERAGE") {
        if (!count) throw "#DIV/0!";
        return numeric(sum / count);
      }
      if (name === "MIN") return numeric(count ? min : 0);
      if (name === "MAX") return numeric(count ? max : 0);
      return numeric(sum);
    }
    let sheet = here;
    if (token.endsWith("!")) {
      const label = token.slice(0, -1);
      const title = label.startsWith("'") ? label.slice(1, -1).replaceAll("''", "'") : label;
      sheet = sheets.get(title.toLowerCase());
      if (!sheet) throw "#REF!";
      advance();
    }
    const a = address(token);
    advance();
    if (take(":")) {
      const b = address(token);
      advance();
      return { range: sheet.range(a, b), sheet };
    }
    return resolve(sheet.lookup.get(key(a)) ?? empty, sheet);
  }
  function expression(level, depth) {
    let value = operand(depth);
    while (take("%")) value = numeric(number(value) / 100);
    while ((precedence.get(token) ?? 0) >= level) {
      const op = token;
      advance();
      const a = number(value), b = number(expression(precedence.get(op) + 1, depth + 1));
      if (op === "/" && !b) throw "#DIV/0!";
      value = numeric(op === "+" ? a + b : op === "-" ? a - b : op === "*" ? a * b : op === "/" ? a / b : a ** b);
    }
    return value;
  }
  advance();
  const result = expression(1, 0);
  if (token || result.range) throw unsupported;
  return result.kind === "blank" ? numeric(0) : result;
}

export function recalculate(book) {
  const sheets = new Map(book.sheets.map(sheet => [sheet.name.toLowerCase(), new SheetIndex(sheet)]));
  const active = new Set(), done = new Set();
  function resolve(cell, sheet) {
    if (!cell.formula || done.has(cell)) return cell;
    if (active.has(cell)) throw "#CIRC!";
    if (active.size >= 128) throw unsupported;
    active.add(cell);
    try {
      const result = parse(cell.formula.trim(), sheet, sheets, resolve);
      cell.kind = result.kind;
      cell.value = result.value;
    } catch (error) {
      if (error !== unsupported) {
        if (typeof error !== "string") throw error;
        cell.kind = "error";
        cell.value = error;
      }
    } finally {
      active.delete(cell);
    }
    done.add(cell);
    return cell;
  }
  for (const sheet of sheets.values()) {
    for (const cell of sheet.lookup.values()) resolve(cell, sheet);
  }
  return book;
}
