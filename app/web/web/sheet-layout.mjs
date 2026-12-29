import { panelEdit } from "./panel-engine.mjs";
import { fontCSS } from "./type-controls.mjs";

const command = (action, items) => panelEdit("sheet", { action, items });
const px = s => Math.max(1, Math.min(534, (s.size || 11) * 4 / 3));

// Browser shaping determines the natural line metrics, including fallback
// fonts. Excel's rotation conventions and row overrides live in scoop.office.xlsx.
// Batch the reads, then apply all wrap/shrink changes before the second read.
function measureBatch(items, layer, layouts, heights) {
  const stacked = items.filter(m => m.style.rotation === 255);
  if (stacked.length) {
    const labels = command("stackedText", stacked.map(m => m.label));
    stacked.forEach((m, i) => { m.label = labels[i] });
  }
  for (const m of items) {
    const s = m.style, node = document.createElement("span");
    m.element = node;
    m.font = px(s);
    Object.assign(node.style, {
      position:"absolute", left:"0", top:"0", display:"block", width:"max-content",
      fontFamily:fontCSS(s.font), fontSize:m.font + "px",
      fontWeight:s.bold ? "650" : "400", fontStyle:s.italic ? "italic" : "normal",
      lineHeight:"1.25", whiteSpace:"pre",
    });
    node.textContent = m.label;
    layer.append(node);
  }
  function bounds(group) {
    const extents = command("cellExtents", group.map(m => {
      const { width, height } = m.element.getBoundingClientRect();
      m.width = width;
      return [m.style.rotation || 0, width, height, m.available];
    }));
    group.forEach((m,i) => { [m.degrees, m.w, m.h, m.wrap] = extents[i] });
  }
  bounds(items);
  const again = [];
  for (const m of items) {
    if (m.style.wrap && m.width > m.wrap) {
      Object.assign(m.element.style, {
        width:m.wrap+"px", whiteSpace:"pre-wrap", overflowWrap:"anywhere",
      });
      again.push(m);
    } else if (m.style.shrink && !m.style.wrap && m.w > m.available) {
      m.font = Math.max(1, m.font*m.available/m.w);
      m.element.style.fontSize = m.font + "px";
      again.push(m);
    }
  }
  if (again.length) bounds(again);
  for (const m of items) {
    if (!m.fixed && m.h + 6 > 30) {
      const row = m.cell.row;
      heights.set(row, Math.max(heights.get(row) || 0, Math.ceil(m.h + 6) * .75));
    }
    if (m.style.rotation || m.style.shrink) layouts.set(m.cell, {
      label:m.label, degrees:m.degrees, w:m.w, h:m.h, width:m.width, font:m.font, icon:m.icon,
    });
  }
  layer.replaceChildren();
}

export function measureSheet(sheet, offsets, styleOf, valueOf, box, highlights) {
  const rows = sheet.rows || [], heights = new Map(), layouts = new WeakMap();
  const fixed = new Set(), hidden = new Set();
  for (const [index,h,hide,,,automatic] of rows) {
    if (hide) hidden.add(index);
    if (h > 0 && !automatic) fixed.add(index);
  }
  let batch = [], layer;
  function flush() {
    if (!batch.length) return;
    if (!layer) {
      layer = document.createElement("div");
      Object.assign(layer.style, { position:"fixed", visibility:"hidden", contain:"strict",
        width:"0", height:"0", overflow:"hidden", pointerEvents:"none" });
      document.body.append(layer);
    }
    measureBatch(batch, layer, layouts, heights);
    batch = [];
  }
  try {
    for (const cell of sheet.cells) {
      const s = styleOf(cell), isFixed = fixed.has(cell.row);
      if (hidden.has(cell.row) || (!cell.value && !cell.formula)) continue;
      if (!s.rotation && !s.shrink && (isFixed || (!s.wrap && (s.size || 11) <= 13 &&
          !/[\r\n]/.test(cell.value) && !/[\r\n]/.test(s.format)))) continue;
      const mark = highlights.get(cell);
      if (mark?.hideValue) continue;
      const merge = box(cell.row,cell.col);
      if (merge && (merge[0] !== cell.row || merge[1] !== cell.col)) continue;
      const width = offsets[(merge?.[3] ?? cell.col) + 1] - offsets[cell.col];
      const icon = mark?.icon ? Math.min(21,width*.4) : 0;
      const label = valueOf(cell);
      if (!label || width <= 0) continue;
      batch.push({ cell,label,style:mark?.bold ? { ...s,bold:true } : s,icon,
        available:Math.max(1,width-14-Math.min(250,s.indent || 0)*10-icon),
        fixed:isFixed || (merge && merge[0] !== merge[2]) });
      if (batch.length >= 1024) flush();
    }
    flush();
  } finally { layer?.remove() }
  return { layouts, rows: heights.size || rows.some(r => r[5])
    ? panelEdit("sheet", {action:"measureRows", rows, heights:[...heights]}) : rows };
}

export function placeCellText(el, layout, s, align, inset, width, height) {
  if (s.wrap) Object.assign(el.style, { whiteSpace:"pre-wrap", overflowWrap:"anywhere" });
  else if (/[\r\n]/.test(el.textContent)) el.style.whiteSpace = "pre";
  if (!layout) return;
  const { label, font, degrees, w, h, icon } = layout;
  el.style.fontSize = font+"px";
  if (!s.rotation) return;
  const inner = document.createElement("span");
  const x = align === "left" ? icon + inset + w / 2 :
    align === "right" ? width - inset - w / 2 : (width + icon) / 2;
  const y = s.vertical === "top" ? 2 + h / 2 :
    s.vertical === "bottom" ? height - 2 - h / 2 : height / 2;
  inner.textContent = label;
  Object.assign(inner.style, {
    position:"absolute",display:"block",left:x+"px",top:y+"px",
    width:layout.width+"px",whiteSpace:s.wrap ? "pre-wrap" : "pre",
    textAlign:s.rotation === 255 ? "center" : align,
    translate:"-50% -50%", transform:"rotate(" + degrees + "deg)",
  });
  el.replaceChildren(inner);
}

export function fitColumn(cells, index, styleOf, valueOf, box) {
  const context = document.createElement("canvas").getContext("2d");
  const values = [];
  let width = 46;
  for (const c of cells) {
    if (c.col !== index || box(c.row, c.col)) continue;
    const s = styleOf(c);
    values.push({s,label:valueOf(c)});
  }
  for (let i = 0; i < values.length; i += 1024) {
    const group = values.slice(i,i+1024);
    const stack = group.filter(({s}) => s.rotation === 255);
    if (stack.length) {
      const labels = command("stackedText",stack.map(x => x.label));
      stack.forEach((m,i) => { m.label = labels[i] });
    }
    const extents = command("cellExtents",group.map(({s,label}) => {
      context.font = (s.italic?"italic ":"")+(s.bold?"650 ":"")+px(s)+"px "+fontCSS(s.font);
      const lines = label.split(/\r?\n/);
      const natural = lines.reduce((w,line) => Math.max(w,context.measureText(line).width),0);
      return [s.rotation || 0,natural,lines.length*px(s)*1.25,0];
    }));
    extents.forEach(([,w],i) => { width = Math.max(width,w + 18 + (group[i].s.indent || 0)*10) });
  }
  return width;
}
