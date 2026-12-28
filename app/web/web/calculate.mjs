import { panelEdit } from "./panel-engine.mjs";

// Excel evaluates TODAY and NOW in local civil time. Read the offset at
// the sampled instant so a DST transition cannot split a transaction.
export function workbookLocalMillis(date = new Date()) {
  return date.getTime() - date.getTimezoneOffset() * 60000;
}

// A calculation or edit never needs media, drawings or opaque file parts.
export function workbookProjection(book) {
  return {
    date1904: !!book.date1904,
    active: book.active,
    styles: book.styles ?? [{}],
    sheets: book.sheets.map(({ uid, name, cells, merges, rules, rows, autoFilter, filters, pivots, validations }) =>
      ({ uid, name, cells, merges, rules, rows, autoFilter, filters, pivots, validations })),
  };
}

// Synchronous consumers keep their existing cell references. The interactive
// sheet requests derived display values from the background worker instead.
export function recalculate(book, localMillis = workbookLocalMillis()) {
  const result = panelEdit("sheet", { ...workbookProjection(book), action: "calculate", localMillis });
  for (const [i, cells] of result.entries()) {
    const page = book.sheets[i];
    const byKey = new Map(page.cells.map(c => [c.row * 16384 + c.col, c]));
    const updated = cells.map(c => {
      const old = byKey.get(c.row * 16384 + c.col);
      if (!old) return c;
      if (old.formula || old.spill || c.spill)
        Object.assign(old, { kind: c.kind, value: c.value, arrayRef: c.arrayRef ?? "", spill: c.spill ?? "" });
      return old;
    });
    page.cells = updated;
  }
  return book;
}

export function columnName(index) {
  let name = "";
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

export function parseCell(text) {
  const hit = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/i.exec(text.trim());
  if (!hit) return;
  let c = 0;
  for (const x of hit[1].toUpperCase()) c = c * 26 + x.charCodeAt(0) - 64;
  if (c <= 16384 && +hit[2] <= 1048576) return [+hit[2] - 1, c - 1];
}

export function shiftFormula(formula, rows, columns) {
  return panelEdit("sheet", { action: "shift", formula, rows, columns });
}
