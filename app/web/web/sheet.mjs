import { fontPicker, syncFont, fontCSS } from "./type-controls.mjs";
import { decorate } from "./icons.mjs";
import { recalculate, columnName, parseCell, workbookLocalMillis, workbookProjection } from "./calculate.mjs";
import { panelEdit } from "./panel-engine.mjs";
import { chartKinds, bindChart, chartSvg, key, number, color } from "./charts.mjs";
import { readOfficeImage } from "./drop-image.mjs";

const address = (r, c) => columnName(c) + (r + 1);
const regionLabel = ([r, c, endR, endC]) =>
  address(r, c) + (r === endR && c === endC ? "" : ":" + address(endR, endC));
const inRange = (r, c, [a, b, d, e]) => r >= a && c >= b && r <= d && c <= e;
const sameRange = (a, b) => a?.length === b?.length && a?.every((n, i) => n === b[i]);
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
function display(cell, style) {
  if (cell.kind === "boolean") return cell.value === "1" ? "TRUE" : "FALSE";
  if (cell.kind === "number" && cell.value !== "" && Number.isFinite(+cell.value)) {
    if (style.format?.includes("%")) return number.format(+cell.value * 100) + "%";
    if (style.format?.includes("#,##0")) return number.format(+cell.value);
  }
  return cell.value || (cell.formula ? "=" + cell.formula : "");
}
export function sheetExample(blank = false) {
  return panelEdit("sheet", { action: "example", blank });
}

const toolbarHTML = `
  <input type="number" min="1" max="400" step="any" class="edit sheet-size" aria-label="字号（磅）" title="字号（磅）">
  <span class="sep edit"></span>
  <button class="edit" title="加粗" data-property="bold"></button>
  <button class="edit" title="斜体" data-property="italic"></button>
  <button class="edit" title="下划线" data-property="underline"></button>
  <button class="edit" title="删除线" data-property="strike"></button>
  <label class="edit swatch">字色<input type="color" value="#1d343b" aria-label="字体颜色"></label>
  <label class="edit swatch">填充<input type="color" value="#def3ea" aria-label="单元格填充"></label>
  <span class="sep edit"></span>
  <button class="edit" title="居左" data-align="left"></button>
  <button class="edit" title="居中" data-align="center"></button>
  <button class="edit" title="居右" data-align="right"></button>
  <button class="edit" title="百分比" id="percent"></button>
  <button class="edit" id="sum">∑ 求和</button>
  <button class="edit" id="merge">合并</button>`;

const formats = [
  ["常规", "General"],
  ["数值", "0.00"],
  ["千分位", "#,##0.00"],
  ["人民币", "¥#,##0.00"],
  ["会计", "¥#,##0.00;(¥#,##0.00);-"],
  ["百分比", "0.00%"],
  ["日期", "yyyy-mm-dd"],
  ["时间", "hh:mm:ss"],
  ["科学计数", "0.00E+00"],
  ["文本", "@"],
];
const sheetRibbon = `
 <div class="sheet-ribbon edit">
  <div class="sheet-pages" aria-label="表格功能区">
   <button data-group="home" aria-pressed="true">开始</button>
   <button data-group="cell">单元格</button>
   <button data-group="num">数字</button>
   <button data-group="calc">公式</button>
   <button data-group="chart">图表</button><button data-group="design">图表设计</button><button data-group="analysis">数据</button><button data-group="rules">条件格式</button><button data-group="worksheet">工作表</button>
  </div>
  <div class="sheet-tools" data-tools="home">${toolbarHTML}</div>
  <div class="sheet-tools" data-tools="cell" hidden>
   <button data-vertical="top">顶端对齐</button><button data-vertical="center">垂直居中</button><button data-vertical="bottom">底端对齐</button>
   <span class="sep"></span>
   <button data-property="wrap">自动换行</button><button data-property="shrink">缩小适应</button>
   <button data-indent="1">增加缩进</button><button data-indent="-1">减少缩进</button>
   <span class="sep"></span>
   <button data-edge="all">所有框线</button><button data-edge="outline">外框线</button>
   <button data-edge="bottom">下框线</button><button data-edge="none">无框线</button>
   <button id="auto-width">自动列宽</button><button id="reset-style">清除格式</button>
  </div>
  <div class="sheet-tools" data-tools="num" hidden>
   <select id="number-format" aria-label="数字格式">${formats.map(([n], i) => '<option value="' + i + '">' + n + "</option>").join("")}<option value="-1">自定义</option></select>
   <button data-decimals="1" title="增加小数位">.0 → .00</button><button data-decimals="-1" title="减少小数位">.00 → .0</button>
   <span class="sep"></span>
   <label for="pattern">格式代码</label><input id="pattern" maxlength="254" spellcheck="false" aria-label="格式代码">
   <button id="apply-format">应用</button>
   <span class="sep"></span>
   ${[1, 2, 3, 5, 6, 7].map((i) => '<button data-format="' + i + '">' + formats[i][0] + "</button>").join("")}
  </div>
  <div class="sheet-tools" data-tools="worksheet" hidden>
   <input id="sheet-title" aria-label="工作表名称" maxlength="31" style="width:142px">
   <button data-worksheet="rename">重命名</button><button data-worksheet="duplicate">复制工作表</button>
   <button data-worksheet="moveLeft">左移</button><button data-worksheet="moveRight">右移</button>
   <button data-worksheet="remove">删除工作表</button><span class="sep"></span>
   <button data-worksheet="insertRows">插入行</button><button data-worksheet="insertColumns">插入列</button>
   <button data-worksheet="deleteRows">删除行</button><button data-worksheet="deleteColumns">删除列</button>
  </div>
  <div class="sheet-tools" data-tools="calc" hidden>
   ${[
     ["SUM", "自动求和"],
     ["AVERAGE", "平均值"],
     ["COUNT", "计数"],
     ["MAX", "最大值"],
     ["MIN", "最小值"],
     ["PRODUCT", "乘积"],
     ["COUNTA", "非空计数"],
   ]
     .map(([f, n]) => '<button data-fn="' + f + '" title="' + f + '">' + n + "</button>")
     .join("")}
   <span class="sep"></span>
   <select id="insert-function" aria-label="插入函数"><option value="">插入函数</option>
   ${["MEDIAN", "LARGE", "SMALL", "SUMPRODUCT", "IF", "IFERROR", "IFNA", "SUMIF", "COUNTIF", "AVERAGEIF", "COUNTIFS", "SUMIFS", "AVERAGEIFS", "ROUND", "VLOOKUP", "HLOOKUP", "XLOOKUP", "INDEX", "MATCH", "AND", "OR", "NOT", "DATE", "TIME", "YEAR", "MONTH", "DAY", "LEFT", "MID", "RIGHT", "TEXT", "CONCAT", "LEN", "TRIM", "ABS", "SQRT", "POWER", "INT", "MOD", "COUNTBLANK", "MAXIFS", "MINIFS", "IFS", "SWITCH", "LET", "SEQUENCE", "FILTER", "SORT", "SORTBY", "UNIQUE", "TAKE", "DROP", "TRANSPOSE", "VSTACK", "HSTACK", "CHOOSECOLS", "CHOOSEROWS", "TOCOL", "TOROW", "RANDARRAY", "TODAY", "NOW", "EDATE", "EOMONTH", "WEEKDAY", "NETWORKDAYS", "TEXTJOIN", "TEXTSPLIT", "TEXTBEFORE", "TEXTAFTER", "XMATCH", "OFFSET", "INDIRECT", "STDEV.S", "VAR.S", "RANK.EQ", "CORREL", "PMT", "PV", "FV", "NPV", "LAMBDA", "MAP", "SCAN", "REDUCE", "MAKEARRAY", "BYROW", "BYCOL", "IRR", "XIRR", "XNPV", "MIRR", "RATE", "EFFECT", "IPMT", "PPMT", "NORM.DIST", "NORM.S.INV", "BINOM.DIST", "POISSON.DIST", "NETWORKDAYS.INTL", "WORKDAY", "DATEDIF", "YEARFRAC", "ISOWEEKNUM", "TIMEVALUE", "DSUM", "DCOUNT", "DGET", "SUBTOTAL", "DEC2HEX", "BASE", "BITAND", "UNICODE", "UNICHAR", "FIXED"].map((f) => "<option>" + f + "</option>").join("")}</select>
   <span class="sep"></span>
   <button data-fill="down" title="向下填充 (Ctrl+D)">向下填充</button><button data-fill="right" title="向右填充 (Ctrl+R)">向右填充</button>
  </div>
  <div class="sheet-tools" data-tools="rules" hidden>
   <select id="rule-type" aria-label="条件类型">
    <option value="expression">使用公式</option><option value="containsText">包含文字</option><option value="beginsWith">开头为</option><option value="endsWith">结尾为</option>
    <option value="top10">前 N 项</option><option value="bottom10">后 N 项</option><option value="containsErrors">包含错误</option>
    <option value="greaterThan" selected>大于</option><option value="lessThan">小于</option><option value="equal">等于</option>
    <option value="between">介于</option><option value="aboveAverage">高于平均值</option><option value="belowAverage">低于平均值</option>
    <option value="duplicateValues">重复值</option><option value="uniqueValues">唯一值</option>
   </select>
   <input id="threshold" type="number" aria-label="条件值" value="0" style="width:80px">
   <input id="maximum" type="number" aria-label="上限" value="100" hidden style="width:80px">
   <input type="color" id="rule-color" value="#ffc7ce" aria-label="突出显示颜色">
   <button id="apply-rule">突出显示</button><span class="sep"></span><button id="rule-bars">数据条</button>
   <button id="rule-scale">色阶</button><button id="clear-rule" title="移除和所选区域相交的规则">清除规则</button>
  </div>
  <div class="sheet-tools" data-tools="analysis" hidden>
   <button id="ascending">首列升序</button><button id="descending">首列降序</button>
   <span class="sep"></span><strong>透视表</strong>
   <label>行 <select id="pivot-row" aria-label="行字段"></select></label>
   <label>列 <select id="pivot-column" aria-label="列字段"></select></label>
   <label>值 <select id="pivot-value" aria-label="值字段"></select></label>
   <select id="pivot-function" aria-label="汇总方式"><option value="sum">求和</option><option value="average">平均值</option><option value="count">计数</option><option value="min">最小值</option><option value="max">最大值</option><option value="product">乘积</option></select>
   <button id="make-pivot" title="使用选区第一行作为字段名称，在新工作表创建透视表">插入透视表</button><button id="refresh-pivot">刷新</button>
  </div>
  <div class="sheet-tools" data-tools="design" hidden>
   <button id="chart-labels">数据标签</button><button id="chart-stacked">堆叠</button>
   <input id="axis-x" aria-label="横轴标题" placeholder="横轴标题" maxlength="128">
   <input id="axis-y" aria-label="纵轴标题" placeholder="纵轴标题" maxlength="128">
   <span class="chart-hint-label">选中图表后可设置</span>
  </div>
  <div class="sheet-tools" data-tools="chart" hidden>
   ${chartKinds.map(([k, n]) => '<button data-kind="' + k + '">' + n + "</button>").join("")}
   <span class="sep"></span>
   <input id="chart-name" maxlength="256" placeholder="图表标题" aria-label="图表标题">
   <button id="chart-legend">图例</button><button id="delete-chart">删除图表</button>
   <span class="chart-hint">选择数据区域插入图表</span>
  </div>
 </div>`;

function styledCell(el, item, s, width) {
  const px = clamp(((s.size || 11) * 4) / 3, 1, 534);
  const align = ["left", "center", "right"].includes(s.align)
    ? s.align
    : item.kind === "number"
      ? "right"
      : item.kind === "boolean"
        ? "center"
        : "left";
  const inset = 8 + clamp(s.indent || 0, 0, 250) * 10;
  const style = el.style;
  Object.assign(style, {
    fontWeight: s.bold ? "650" : "",
    fontStyle: s.italic ? "italic" : "",
    color: item.kind === "error" ? "#bd3c35" : color(s.color),
    backgroundColor: color(s.background),
    fontSize: px + "px",
    fontFamily: fontCSS(s.font),
    textAlign: align,
    justifyContent: s.vertical === "top" ? "flex-start" : s.vertical === "bottom" ? "flex-end" : "center",
    textDecoration: [s.underline ? "underline" : "", s.strike ? "line-through" : ""].join(" ").trim(),
    [align === "right" ? "paddingRight" : "paddingLeft"]: inset + "px",
  });
  if (s.wrap) Object.assign(style, { whiteSpace: "pre-wrap", overflowWrap: "anywhere" });
  if (s.shrink && !s.wrap) {
    const need = measureCell(el.textContent, s);
    if (need > width - inset - 6) style.fontSize = Math.max(2, (px * (width - inset - 6)) / need) + "px";
  }
  for (const side of ["top", "right", "bottom", "left"]) {
    const line = s[side];
    if (!line || line === "none") continue;
    const size = ["double", "thick"].includes(line) ? 3 : /^medium/.test(line) ? 2 : 1;
    const stroke =
      line === "double" ? "double" : line === "dotted" ? "dotted" : /dash/i.test(line) ? "dashed" : "solid";
    style.setProperty("border-" + side, size + "px " + stroke + " " + (color(s[side + "Color"]) || "#36474b"));
  }
}
let ruler;
function measureCell(text, s) {
  ruler ??= document.createElement("canvas").getContext("2d");
  ruler.font =
    (s.italic ? "italic " : "") + (s.bold ? "bold " : "") + ((s.size || 11) * 4) / 3 + "px " + fontCSS(s.font);
  return ruler.measureText(text).width;
}
function rowAxis(items) {
  let delta = 0;
  const records = [...items]
    .sort((a, b) => a[0] - b[0])
    .map(([row, h, hidden]) => [row, (delta += (hidden ? 0 : h > 0 ? clamp((h * 4) / 3, 15, 560) : 30) - 30)]);
  return (r) => {
    let a = 0,
      b = records.length;
    while (a < b) {
      const m = (a + b) >>> 1;
      if (records[m][0] < r) a = m + 1;
      else b = m;
    }
    return r * 30 + (a ? records[a - 1][1] : 0);
  };
}

export function mountSheet({ host, toolbar, model, reading, change, notify, calculate, sheetStamp = () => ({ localMillis: workbookLocalMillis() }), historical = false }) {
  toolbar.innerHTML = sheetRibbon;
  const family = fontPicker((font) => setStyle({ font }));
  const fontSize = toolbar.querySelector(".sheet-size");
  toolbar.querySelector(".sheet-tools").prepend(family);
  for (const button of toolbar.querySelectorAll('[data-tools="home"] button[title]'))
    decorate(button, button.title);
  fontSize.onchange = () => {
    if (+fontSize.value > 0) setStyle({ size: clamp(+fontSize.value, 1, 400) });
    else position();
  };
  host.innerHTML = `
    <div class="formula-row">
      <input id="address" aria-label="名称框" spellcheck="false"><span class="sep"></span>
      <i>fx</i><input id="cell-input" autocomplete="off" aria-label="单元格内容或公式" spellcheck="false">
    </div>
    <div class="grid-view" role="grid" tabindex="0" aria-label="工作表"><div class="grid-space"></div></div>
    <div class="sheet-status"><div class="book-tabs"></div><span id="sheet-info"></span></div>`;
  const grid = host.querySelector(".grid-view"),
    space = grid.firstElementChild;
  const tabs = host.querySelector(".book-tabs"),
    formula = host.querySelector("#cell-input");
  const ref = host.querySelector("#address"),
    info = host.querySelector("#sheet-info");
  if (historical) for (const input of [ref, formula, info]) input.id = "version-" + input.id;
  const left = 54,
    top = 29;
  let yAt = rowAxis([]),
    activeDrawing,
    drag,
    preview,
    recalcId = 0,
    timer,
    chartCache = new Map();
  let shown = new WeakMap(),
    highlights = new WeakMap();
  let sheet,
    cells,
    merges,
    offsets,
    rows,
    cols,
    row = 0,
    col = 0,
    startRow = 0,
    startCol = 0;
  let picking, reference;
  let frame,
    dragging = false,
    disposed = false;
  const selected = () => cells.get(key(row, col));
  const copyDrag = (event) => (/Mac|iPhone|iPad/.test(navigator.platform) ? event.altKey : event.ctrlKey);
  const styleOf = (cell) => model.styles[cell?.style || 0] || {};
  const range = () => [
    Math.min(row, startRow),
    Math.min(col, startCol),
    Math.max(row, startRow),
    Math.max(col, startCol),
  ];
  const currentText = () => (selected()?.formula ? "=" + selected().formula : selected()?.value || "");
  const summary = (action, area = range()) => action + " · " + sheet.name + "!" + regionLabel(area);
  const box = (r, c) => merges.find(([a, b, d, e]) => r >= a && r <= d && c >= b && c <= e);
  const focus = () => grid.focus({ preventScroll: true });
  formula.readOnly = reading;

  const control = (id) => toolbar.querySelector("#" + id);
  const gridValue = (c) => shown.get(c) ?? display(c, styleOf(c));
  const charts = new Map();
  function lookup(title) {
    if (!title || title === sheet.name) return cells;
    const name = title.toLowerCase();
    if (!charts.has(name)) {
      const s = model.sheets.find((s) => s.name.toLowerCase() === name);
      if (!s) return;
      charts.set(name, new Map(s.cells.map((c) => [key(c.row, c.col), c])));
    }
    return charts.get(name);
  }
  function tab(name) {
    for (const n of toolbar.querySelectorAll("[data-group]"))
      n.setAttribute("aria-pressed", String(n.dataset.group === name));
    for (const n of toolbar.querySelectorAll("[data-tools]")) n.hidden = n.dataset.tools !== name;
    toolbar.closest("nav")?.scrollTo(0, 0);
  }
  for (const n of toolbar.querySelectorAll("[data-group]")) n.onclick = () => tab(n.dataset.group);
  function rowAt(y) {
    let i = 0,
      j = rows;
    while (i < j) {
      const m = (i + j) >>> 1;
      if (yAt(m + 1) <= y) i = m + 1;
      else j = m;
    }
    return Math.min(i, rows - 1);
  }
  function span(r, c, text, cls, width, height) {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = text;
    el.style.left = (c < 0 ? grid.scrollLeft : left + offsets[c]) + "px";
    el.style.top = (r < 0 ? grid.scrollTop : top + yAt(r)) + "px";
    el.style.width = width + "px";
    el.style.height = height + "px";
    return el;
  }
  function columnAt(x) {
    let i = 0,
      j = cols;
    while (i < j) {
      const mid = Math.floor((i + j) / 2);
      if (offsets[mid + 1] <= x) i = mid + 1;
      else j = mid;
    }
    return Math.min(i, cols - 1);
  }
  function outline(bounds, stroke, fill = "transparent") {
    const [r, c, endR, endC] = bounds;
    const el = span(r, c, "", "sheet-range", offsets[endC + 1] - offsets[c], yAt(endR + 1) - yAt(r));
    Object.assign(el.style, {
      position: "absolute",
      pointerEvents: "none",
      zIndex: 1,
      background: fill,
      boxShadow: "inset 0 0 0 2px " + stroke,
    });
    return el;
  }
  function paint() {
    if (disposed) return;
    const fragment = document.createDocumentFragment();
    const x = grid.scrollLeft,
      y = grid.scrollTop;
    const first = rowAt(y),
      last = rowAt(y + grid.clientHeight);
    const from = columnAt(x),
      to = columnAt(x + grid.clientWidth);
    const [a, b, d, e] = range();
    for (let c = from; c <= to; c++) {
      const w = offsets[c + 1] - offsets[c];
      if (!w) continue;
      const h = span(-1, c, columnName(c), "grid-title", w, top);
      h.dataset.column = c;
      if (!reading) {
        const resize = document.createElement("span");
        resize.className = "sheet-resize";
        resize.title = "拖动调整列宽，双击自动调整";
        h.append(resize);
      }
      if (c >= b && c <= e) h.classList.add("marked");
      fragment.append(h);
    }
    const visible = merges.filter(
      ([r, c, endR, endC]) => r <= last && c <= to && endR >= first && endC >= from
    );
    const used = new Set();
    for (let r = first; r <= last; r++) {
      const height = yAt(r + 1) - yAt(r);
      if (!height) {
        r = Math.max(r, rowAt(yAt(r)) - 1);
        continue;
      }
      const header = span(r, -1, String(r + 1), "grid-title", left, height);
      header.dataset.row = r;
      if (!reading) {
        const resize = document.createElement("span");
        resize.className = "sheet-resize row";
        resize.title = "拖动调整行高，双击自动调整";
        header.append(resize);
      }
      if (r >= a && r <= d) header.classList.add("marked");
      fragment.append(header);
      for (let c = from; c <= to; c++) {
        if (offsets[c + 1] === offsets[c]) continue;
        const merge = visible.find(([i, j, k, l]) => i <= r && j <= c && k >= r && l >= c);
        if (merge && used.has(merge)) continue;
        if (merge) used.add(merge);
        const [rr, cc, endR, endC] = merge || [r, c, r, c];
        const item = cells.get(key(rr, cc)),
          style = styleOf(item);
        const el = span(
          rr,
          cc,
          item ? gridValue(item) : "",
          "grid-cell",
          offsets[endC + 1] - offsets[cc],
          yAt(endR + 1) - yAt(rr)
        );
        el.dataset.cell = address(rr, cc);
        el.setAttribute("role", "gridcell");
        if (rr >= a && rr <= d && cc >= b && cc <= e) el.classList.add("chosen");
        if (reference && rr >= reference[0] && rr <= reference[2] && cc >= reference[1] && cc <= reference[3])
          el.classList.add("formula-point");
        if (rr === row && cc === col) el.classList.add("current");
        if (item) {
          styledCell(el, item, style, offsets[endC + 1] - offsets[cc]);
          const rule = highlights.get(item);
          if (rule) {
            if (color(rule.bg)) el.style.backgroundColor = color(rule.bg);
            if (color(rule.font)) el.style.color = color(rule.font);
            const bar = color(rule.bar),
              edge = clamp(rule.fraction * 100, 0, 100) + "%";
            if (bar)
              el.style.backgroundImage =
                "linear-gradient(to right," + bar + " " + edge + ",transparent " + edge + ")";
          }
          if (item.spill) el.title = "数组公式位于 " + item.spill;
        }
        fragment.append(el);
      }
    }
    if (!reading && !activeDrawing && (a !== d || b !== e))
      fragment.append(outline([a, b, d, e], "var(--accent)"));
    if (preview && preview.bounds[3] < cols)
      fragment.append(outline(preview.bounds, preview.copy ? "#286ddd" : "var(--accent)", "#2373b51c"));
    for (const item of sheet.drawings || []) {
      if (item.col >= cols || item.row > last || item.col > to || item.row < 0 || item.col < 0) continue;
      if (
        yAt(item.row) + (((item.offsetY || 0) + item.height) * 4) / 3 < y ||
        offsets[item.col] + (((item.offsetX || 0) + item.width) * 4) / 3 < x
      )
        continue;
      const drawing = span(
        item.row,
        item.col,
        item.label,
        "sheet-art",
        (item.width * 4) / 3,
        (item.height * 4) / 3
      );
      drawing.style.marginLeft = ((item.offsetX || 0) * 4) / 3 + "px";
      drawing.style.marginTop = ((item.offsetY || 0) * 4) / 3 + "px";
      if (item.chart || item.image) {
        drawing.dataset.drawing = sheet.drawings.indexOf(item);
        drawing.classList.toggle("selected", item === activeDrawing);
      }
      if (item.chart) {
        drawing.dataset.chart = sheet.drawings.indexOf(item);
        drawing.classList.add("sheet-chart");
        let preview = chartCache.get(item);
        if (!preview) {
          preview = chartSvg(item.chart, lookup, (item.width * 4) / 3, (item.height * 4) / 3);
          if (chartCache.size >= 24) chartCache.delete(chartCache.keys().next().value);
          chartCache.set(item, preview);
        }
        drawing.replaceChildren(preview);
      } else if (item.image) {
        const img = new Image();
        img.draggable = false;
        img.alt = item.label;
        img.src = item.image;
        drawing.style.pointerEvents = "auto";
        if (!reading) {
          drawing.style.cursor = "move";
          drawing.style.touchAction = "none";
        }
        if (item === activeDrawing) drawing.style.outline = "2px solid var(--accent)";
        drawing.replaceChildren(img);
      }
      fragment.append(drawing);
    }
    const corner = span(-1, -1, "", "grid-title corner", left, top);
    fragment.append(corner);
    space.replaceChildren(fragment);
  }
  function schedule() {
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0;
        paint();
      });
  }
  // Coalesce rapid edits and never let a late worker result overwrite a newer draft.
  async function calculateValues(revision, options = {}) {
    const stamp = sheetStamp();
    if (stamp.sheetRevision > 0) {
      // History has already transferred and calculated this exact snapshot.
      // Only retry with a projection for an unrecorded restore or a cache miss.
      const cached = await calculate(JSON.stringify({ ...stamp, recordedSheet: true, derived: true, ...options }));
      if (disposed || revision !== recalcId || cached != null) return cached;
    }
    return calculate(JSON.stringify({ ...workbookProjection(model), ...stamp, derived: true, ...options }));
  }
  function scheduleCalculation() {
    const revision = ++recalcId;
    clearTimeout(timer);
    if (!calculate) return;
    timer = setTimeout(async () => {
      if (disposed || revision !== recalcId) return;
      try {
        const result = await calculateValues(revision);
        if (disposed || revision !== recalcId) return;
        shown = new WeakMap();
        highlights = new WeakMap();
        result.forEach((entries, i) => {
          const page = model.sheets[i],
            map = lookup(page.name),
            emitted = new Set();
          if (!map) return;
          for (const [r, c, kind, value, render, arrayRef, spill, bg, font, bar, fraction] of entries) {
            const id = key(r, c);
            let cell = map.get(id);
            if (spill) {
              emitted.add(id);
              if (!cell) {
                cell = { row: r, col: c };
                page.cells.push(cell);
                map.set(id, cell);
              }
            }
            if (!cell) continue;
            if (cell.formula || spill) Object.assign(cell, { kind, value, arrayRef, spill });
            if (bg || font || bar) highlights.set(cell, { bg, font, bar, fraction });
            shown.set(cell, render);
          }
          let removed = false;
          for (const cell of page.cells)
            if (cell.spill && !emitted.has(key(cell.row, cell.col))) {
              if (cell.style) {
                Object.assign(cell, { kind: "blank", value: "", spill: "" });
              } else {
                removed = true;
                map.delete(key(cell.row, cell.col));
              }
            }
          if (removed) page.cells = page.cells.filter((c) => map.has(key(c.row, c.col)));
        });
        size(row, col);
        chartCache.clear();
        updateSummary();
        schedule();
      } catch (e) {
        if (!disposed && revision === recalcId) notify("计算失败。" + e.message);
      }
    }, 25);
  }
  function updateSummary() {
    const [a, b, d, e] = range(),
      count = (d - a + 1) * (e - b + 1);
    if (preview) {
      info.textContent = (preview.copy ? "复制到 " : "移动到 ") + regionLabel(preview.bounds);
      return;
    }
    if (activeDrawing) {
      info.textContent = activeDrawing.chart
        ? "图表 · " + (activeDrawing.chart.title || "未命名")
        : activeDrawing.label || "图片";
      return;
    }
    if (count === 1 || count > 50000) {
      info.textContent =
        count === 1 ? sheet.cells.length.toLocaleString("zh-CN") + " 个单元格" : "已选 " + count + " 格";
      return;
    }
    let filled = 0,
      sum = 0,
      n = 0;
    for (let i = a; i <= d; i++)
      for (let j = b; j <= e; j++) {
        const c = cells.get(key(i, j));
        if (!c || c.kind === "blank") continue;
        filled++;
        if (c.kind === "number" && c.value !== "" && Number.isFinite(+c.value)) {
          n++;
          sum += +c.value;
        }
      }
    info.textContent =
      (n ? "平均值 " + number.format(sum / n) + "     " : "") +
      "计数 " +
      filled +
      (n ? "     求和 " + number.format(sum) : "");
  }
  function position() {
    row = clamp(row, 0, rows - 1);
    col = clamp(col, 0, cols - 1);
    const [a, b, d, e] = range();
    ref.value = regionLabel([a, b, d, e]);
    formula.value = currentText();
    const style = styleOf(selected());
    syncFont(family, style.font || "Calibri");
    fontSize.value = style.size || 11;
    toolbar.querySelector('[aria-label="字体颜色"]').value = color(style.color) || "#1d343b";
    toolbar.querySelector('[aria-label="单元格填充"]').value = color(style.background) || "#def3ea";
    for (const button of toolbar.querySelectorAll("[data-align]"))
      button.setAttribute("aria-pressed", style.align === button.dataset.align);
    toolbar.querySelector("#percent").setAttribute("aria-pressed", style.format === "0%");
    for (const button of toolbar.querySelectorAll("[data-property]"))
      button.setAttribute("aria-pressed", !!styleOf(selected())[button.dataset.property]);
    toolbar.querySelector("#merge").textContent = box(row, col) ? "取消合并" : "合并";
    const fmt = style.format || "General";
    control("number-format").value = formats.findIndex(([, pattern]) => pattern === fmt);
    control("pattern").value = fmt;
    for (const button of toolbar.querySelectorAll("[data-vertical]"))
      button.setAttribute("aria-pressed", button.dataset.vertical === style.vertical);
    const chart = activeDrawing?.chart;
    for (const button of toolbar.querySelectorAll("[data-kind]"))
      button.setAttribute("aria-pressed", chart?.kind === button.dataset.kind);
    control("chart-name").value = chart?.title || "";
    control("chart-legend").setAttribute("aria-pressed", !!chart?.legend);
    control("chart-labels").setAttribute("aria-pressed", !!chart?.dataLabels);
    control("chart-stacked").setAttribute("aria-pressed", chart?.grouping === "stacked");
    control("chart-stacked").disabled = reading || !["column", "bar"].includes(chart?.kind);
    for (const axis of ["x", "y"]) control("axis-" + axis).value = chart?.[axis + "Title"] || "";
    toolbar.querySelector(".chart-hint-label").hidden = !!chart;
    pivotFields();
    for (const id of ["chart-name", "chart-legend", "delete-chart", "chart-labels", "axis-x", "axis-y"])
      control(id).disabled = !chart || reading;
    toolbar.querySelector(".chart-hint").hidden = !!chart;
    updateSummary();
    schedule();
  }
  function select(r, c, expand = false, scroll = true) {
    activeDrawing = null;
    r = clamp(r, 0, 1048575);
    c = clamp(c, 0, 16383);
    if (r >= rows || c >= cols) size(r, c);
    const area = box(r, c);
    row = area?.[0] ?? r;
    col = area?.[1] ?? c;
    if (!expand) {
      startRow = row;
      startCol = col;
    }
    if (scroll) {
      if (offsets[col] < grid.scrollLeft) grid.scrollLeft = offsets[col];
      else if (left + offsets[col + 1] > grid.scrollLeft + grid.clientWidth)
        grid.scrollLeft = left + offsets[col + 1] - grid.clientWidth;
      if (yAt(row) < grid.scrollTop) grid.scrollTop = yAt(row);
      else if (top + yAt(row + 1) > grid.scrollTop + grid.clientHeight)
        grid.scrollTop = top + yAt(row + 1) - grid.clientHeight;
    }
    position();
  }
  function size(r, c) {
    let high = r,
      wide = c;
    for (const cell of sheet.cells) {
      high = Math.max(high, cell.row);
      wide = Math.max(wide, cell.col);
    }
    for (const m of merges) {
      high = Math.max(high, m[2]);
      wide = Math.max(wide, m[3]);
    }
    for (const drawing of sheet.drawings || []) {
      high = Math.max(high, drawing.row + Math.ceil(drawing.height / 22));
      wide = Math.max(wide, drawing.col + Math.ceil(drawing.width / 84));
    }
    rows = clamp(high + 32, 100, 1048576);
    cols = clamp(wide + 12, 26, 16384);
    const widths = new Array(cols).fill(112);
    for (const [a, b, width, hidden] of sheet.columns || [])
      if (hidden || width > 0)
        for (let j = Math.max(0, a); j <= Math.min(cols - 1, b); j++)
          widths[j] = hidden ? 0 : clamp(width * 8 + 14, 24, 1024);
    offsets = [0];
    for (const width of widths) offsets.push(offsets.at(-1) + width);
    space.style.width = left + offsets[cols] + "px";
    yAt = rowAxis(sheet.rows || []);
    space.style.height = top + yAt(rows) + "px";
  }
  const cursor = () => [startRow, startCol, row, col];
  function restoreCursor(target, area) {
    if (disposed || !area) return;
    sheet = target;
    [startRow, startCol, row, col] = area;
    activeDrawing = null;
  }
  async function editWorksheet(worksheet, destination) {
    if (reading || !calculate || disposed) return;
    const current = sheet,
      previous = model.sheets,
      before = model.active,
      revision = recalcId,
      selection = range(),
      oldCursor = cursor();
    let title = control("sheet-title").value.trim();
    if (worksheet === "duplicate" && title === current.name) {
      let i = 2;
      do {
        const suffix = " (" + i++ + ")";
        title =
          Array.from(current.name)
            .slice(0, 31 - suffix.length)
            .join("") + suffix;
      } while (previous.some((s) => s.name.toLowerCase() === title.toLowerCase()));
    }
    if (worksheet === "rename" && current.name === title) return;
    const clean = previous.map((s) => ({
      ...s,
      drawings: s.drawings?.map(({ image, label, inserted, ...d }) => d),
    }));
    try {
      const result = await calculate(JSON.stringify({
        ...model, sheets: clean, worksheet, selection, title,
        targetRow: destination?.[0], targetColumn: destination?.[1],
      }));
      if (disposed || reading || revision !== recalcId || sheet !== current || result.unchanged) return;
      if (destination && (!sameRange(cursor(), oldCursor) || document.activeElement === formula)) return;
      const sources = previous.slice();
      if (worksheet === "remove") sources.splice(before, 1);
      if (worksheet === "duplicate") sources.splice(before + 1, 0, current);
      if (worksheet === "moveLeft" || worksheet === "moveRight")
        [sources[before], sources[result.active]] = [sources[result.active], sources[before]];
      // Worker results contain positional indexes. Restore original file IDs,
      // including those of opaque drawings, before handing snapshots to undo.
      for (const [i, s] of result.sheets.entries()) {
        const original = sources[i];
        s.id = original.id;
        for (const [j, d] of s.drawings.entries()) {
          const prior = original.drawings[j];
          d.id = prior.id;
          d.image = prior.image;
          d.label = prior.label;
          d.inserted = prior.inserted;
        }
        let source = original.cells;
        if (original === current && worksheet === "deleteRows")
          source = source.filter((v) => v.row < selection[0] || v.row > selection[2]);
        if (original === current && worksheet === "deleteColumns")
          source = source.filter((v) => v.col < selection[1] || v.col > selection[3]);
        const indices = destination && original === current
          ? new Map(source.map((cell) => [key(cell.row, cell.col), cell]))
          : null;
        for (const [j, c] of s.cells.entries()) {
          // A range transfer can reorder the sparse cells, including across
          // an overlapping destination. Their file IDs belong to the source.
          const moved = indices && inRange(c.row, c.col, destination);
          const prior = indices
            ? indices.get(moved
              ? key(c.row + selection[0] - destination[0], c.col + selection[1] - destination[1])
              : key(c.row, c.col))
            : source.length === s.cells.length ? source[j] : undefined;
          c.id = prior?.id;
          c.changed = !!prior?.changed || c.formula !== prior?.formula;
        }
      }
      const apply = (sheets, active, area) => {
        model.sheets = sheets;
        model.active = active;
        if (destination) restoreCursor(sheets[active], area);
      };
      const label = destination
        ? summary(worksheet === "copyRange" ? "复制单元格" : "移动单元格") + " → " + regionLabel(destination)
        : summary(toolbar.querySelector('[data-worksheet="' + worksheet + '"]')?.textContent || "编辑工作表");
      change(
        () => apply(result.sheets, result.active, destination),
        () => apply(previous, before, oldCursor),
        { structure: true, summary: label }
      );
      if (/Rows$|Columns$|^rename$/.test(worksheet)) select(selection[0], selection[1]);
      focus();
    } catch (error) {
      if (!disposed && revision === recalcId) notify(error.message);
    }
  }
  for (const tool of toolbar.querySelectorAll("[data-worksheet]"))
    tool.onclick = () => editWorksheet(tool.dataset.worksheet);
  control("sheet-title").onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      editWorksheet("rename");
    }
    if (e.key === "Escape") {
      e.target.value = sheet.name;
      focus();
    }
  };
  function switchTo(i) {
    model.active = i;
    refresh();
    focus();
  }
  function refresh() {
    charts.clear();
    chartCache.clear();
    if (!calculate && !historical) recalculate(model, sheetStamp().localMillis);
    scheduleCalculation();
    const available = model.sheets.findIndex((s) => !s.hidden);
    if (!model.sheets[model.active] || model.sheets[model.active].hidden) model.active = Math.max(0, available);
    const next = model.sheets[model.active];
    if (!next) return;
    if (next !== sheet) {
      sheet = next;
      row = col = startRow = startCol = 0;
      grid.scrollLeft = grid.scrollTop = 0;
    }
    if (!sheet.drawings?.includes(activeDrawing)) activeDrawing = null;
    cells = new Map(sheet.cells.map((cell) => [key(cell.row, cell.col), cell]));
    merges = sheet.merges || [];
    size(row, col);
    position();
    control("sheet-title").value = sheet.name;
    const visible = model.sheets.filter((s) => !s.hidden);
    for (const tool of toolbar.querySelectorAll("[data-worksheet]")) {
      const op = tool.dataset.worksheet;
      tool.disabled =
        reading ||
        (op === "moveLeft" && visible[0] === sheet) ||
        (op === "moveRight" && visible.at(-1) === sheet) ||
        (op === "remove" && visible.length < 2);
    }
    tabs.replaceChildren();
    model.sheets.forEach((s, i) => {
      if (s.hidden) return;
      const button = document.createElement("button");
      button.textContent = s.name;
      button.setAttribute("aria-pressed", s === sheet);
      button.onclick = () => {
        if (s !== sheet) switchTo(i);
      };
      if (!reading) {
        button.title = "双击重命名";
        button.ondblclick = () => {
          tab("worksheet");
          control("sheet-title").select();
        };
      }
      tabs.append(button);
    });
    if (!reading) {
      const add = document.createElement("button");
      add.textContent = "＋";
      add.title = "添加工作表";
      add.onclick = () => {
        let n = model.sheets.length + 1;
        while (model.sheets.some((s) => s.name === "工作表 " + n)) n++;
        const fresh = { name: "工作表 " + n, cells: [], merges: [] },
          before = model.active;
        change(
          () => {
            model.active = model.sheets.push(fresh) - 1;
          },
          () => {
            model.sheets.pop();
            model.active = before;
          },
          { structure: true, summary: "添加工作表 · " + fresh.name }
        );
      };
      tabs.append(add);
    }
  }
  function patch(values, styles = model.styles, structure = false, action = "编辑单元格", destination) {
    if (!values.length || reading || disposed) return false;
    if (styles.length > 65536) return notify("单元格格式数量过多");
    const updates = new Map(values.map((cell) => [key(cell.row, cell.col), cell]));
    const target = sheet,
      previous = target.cells.filter((cell) => updates.has(key(cell.row, cell.col)));
    const oldStyles = model.styles,
      oldCursor = cursor(),
      oldCells = target.cells;
    const apply = (items, formats, area) => {
      model.active = model.sheets.indexOf(target);
      model.styles = formats;
      target.cells = target.cells
        .filter((cell) => !updates.has(key(cell.row, cell.col)))
        .concat(items.filter((c) => !c.remove));
      if (destination) restoreCursor(target, area);
    };
    change(
      () => apply(values, styles, destination),
      () => apply(previous, oldStyles, oldCursor),
      {
        structure, styleLimit: oldStyles !== styles ? oldStyles.length : undefined, areas: [{ page: target, ids: new Set(updates.keys()) }],
        summary: summary(action, destination),
      }
    );
    return target.cells !== oldCells;
  }
  function forSelection(fn) {
    const [a, b, d, e] = range();
    if ((d - a + 1) * (e - b + 1) > 50000) return notify("请缩小选区后再试");
    const items = [];
    for (let i = a; i <= d; i++) for (let j = b; j <= e; j++) items.push(fn(cells.get(key(i, j)), i, j));
    return items;
  }
  function setStyle(options) {
    if (reading) return;
    const styles = model.styles.slice(),
      ids = new Map(),
      remap = new Map();
    const styleKey = (s) =>
      JSON.stringify(
        Object.keys(s)
          .sort()
          .map((k) => [k, s[k]])
      );
    styles.forEach((s, i) => ids.set(styleKey(s), i));
    const values = forSelection((cell, r, c) => {
      const id = cell?.style || 0,
        source = styles[id] || {};
      const changes = typeof options === "function" ? options(source, r, c) : options;
      const cacheKey = id + JSON.stringify(changes);
      if (!remap.has(cacheKey)) {
        const next = { ...source, ...changes },
          signature = styleKey(next);
        if (!ids.has(signature)) ids.set(signature, styles.push(next) - 1);
        remap.set(cacheKey, changes === null ? 0 : ids.get(signature));
      }
      return { ...(cell || { row: r, col: c, kind: "blank", value: "" }), style: remap.get(cacheKey) };
    });
    if (values)
      patch(
        values.filter((c) => c.style !== (cells.get(key(c.row, c.col))?.style || 0)),
        styles, false, "设置单元格格式"
      );
  }
  for (const button of toolbar.querySelectorAll("[data-property]"))
    button.onclick = () => {
      const prop = button.dataset.property;
      const extra = prop === "wrap" ? { shrink: false } : prop === "shrink" ? { wrap: false } : {};
      setStyle({ ...extra, [prop]: !styleOf(selected())[prop] });
    };
  toolbar.querySelector('[aria-label="单元格填充"]').onchange = (e) =>
    setStyle({ background: e.target.value.slice(1).toUpperCase() });
  toolbar.querySelector('[aria-label="字体颜色"]').onchange = (e) =>
    setStyle({ color: e.target.value.slice(1).toUpperCase() });
  for (const button of toolbar.querySelectorAll("[data-align]"))
    button.onclick = () => setStyle({ align: button.dataset.align });
  toolbar.querySelector("#percent").onclick = () =>
    setStyle({ format: styleOf(selected()).format === "0%" ? "General" : "0%" });
  toolbar.querySelector("#merge").onclick = () => {
    const previous = merges,
      target = sheet,
      region = box(row, col);
    const [a, b, d, e] = range();
    if (!region) {
      if (a === d && b === e) return notify("先拖选多个单元格");
      if (merges.some(([r, c, s, t]) => a <= s && b <= t && d >= r && e >= c))
        return notify("选区与合并区域重叠");
      if (
        sheet.cells.some(
          (v) =>
            v.row >= a &&
            v.row <= d &&
            v.col >= b &&
            v.col <= e &&
            (v.row !== a || v.col !== b) &&
            (v.value || v.formula)
        )
      )
        return notify("请保留左上角的内容，先移走其余单元格的数据");
    }
    const next = region ? merges.filter((m) => m !== region) : [...merges, [a, b, d, e]];
    row = startRow = a;
    col = startCol = b;
    change(
      () => {
        target.merges = next;
      },
      () => {
        target.merges = previous;
      },
      { structure: true, summary: summary(region ? "取消合并" : "合并单元格", region || [a, b, d, e]) }
    );
  };
  function aggregate(name) {
    const [a, b, d, e] = range();
    if (a !== d || b !== e) {
      if (d >= 1048575) return;
      select(d + 1, b);
      formula.value = "=" + name + "(" + address(a, b) + ":" + address(d, e) + ")";
    } else {
      if (row === 0) return notify("请选择数字区域");
      formula.value = "=" + name + "(" + address(0, col) + ":" + address(row - 1, col) + ")";
    }
    formula.focus();
  }
  control("sum").onclick = () => aggregate("SUM");
  for (const n of toolbar.querySelectorAll("[data-fn]")) n.onclick = () => aggregate(n.dataset.fn);
  control("insert-function").onchange = (e) => {
    if (!e.target.value) return;
    const [a, b, d, f] = range();
    const region = a === d && b === f ? "" : address(a, b) + ":" + address(d, f);
    if (region) select(d + 1, b);
    formula.value = "=" + e.target.value + "(" + region + ")";
    e.target.value = "";
    formula.focus();
    formula.setSelectionRange(formula.value.length - 1, formula.value.length - 1);
  };
  // Send only the sparse cells in the affected rectangle for an interactive
  // edit. Formula shifting, automatic formats and spill checks stay in Wasm.
  function editCells(action, label, options = {}, destination) {
    if (reading || disposed) return false;
    const entries = options.items
      ? options.items.map(([r, c]) => cells.get(key(r, c)))
      : forSelection((cell) => cell);
    if (!entries) return false;
    try {
      const result = panelEdit("sheet", {
        action, ...options, range: range(), date1904: model.date1904,
        styles: model.styles, sheets: [{ name: sheet.name, cells: entries.filter(Boolean), merges }],
      });
      const styles = result.styles
        ? model.styles.concat(result.styles.slice(model.styles.length))
        : model.styles;
      const changes = result.cells.map(cell => ({ ...cell, changed: true }));
      return patch(changes, styles, action === "sort", label, destination);
    } catch (error) {
      notify(error.message);
      return false;
    }
  }
  function commitInput(items, destination) {
    return editCells("input", destination ? "拖入文本" : items.length > 1 ? "粘贴" : "编辑单元格",
      { items }, destination);
  }
  function commit() {
    if (!reading && formula.value !== currentText()) commitInput([[row, col, formula.value]]);
  }
  formula.title = "输入公式时拖选引用区域，F4 切换绝对引用，Esc 取消";
  function clearReference() {
    if (!reference && !picking) return;
    reference = null;
    picking = null;
    schedule();
  }
  formula.onblur = () => {
    clearReference();
    commit();
  };
  formula.oninput = clearReference;
  formula.onkeydown = (event) => {
    if (event.isComposing) return;
    if (event.key === "F4" && !reading && formula.value.startsWith("=")) {
      event.preventDefault();
      const prefix = formula.value.slice(0, formula.selectionEnd);
      if ((prefix.match(/"/g) || []).length % 2) return;
      const m = /(?<![\p{L}\p{N}_.$])(\$?)([A-Z]{1,3})(\$?)([1-9]\d*)$/iu.exec(prefix);
      if (!m || !parseCell(m[0])) return;
      const [, x, c, y, r] = m;
      formula.setRangeText((!x ? "$" : "") + c + (x === y ? "$" : "") + r, m.index, prefix.length, "end");
      return;
    }
    if (event.key === "Escape") {
      formula.value = currentText();
      focus();
    }
    if (event.key === "Enter" || event.key === "Tab") {
      event.preventDefault();
      commit();
      focus();
      const n = event.shiftKey ? -1 : 1;
      select(row + (event.key === "Enter" ? n : 0), col + (event.key === "Tab" ? n : 0));
    }
  };
  function fillSelection(down) {
    editCells("fill", down ? "向下填充" : "向右填充", { down });
  }
  for (const n of toolbar.querySelectorAll("[data-fill]"))
    n.onclick = () => fillSelection(n.dataset.fill === "down");
  for (const n of toolbar.querySelectorAll("[data-indent]"))
    n.onclick = () => setStyle((s) => ({ indent: clamp((s.indent || 0) + Number(n.dataset.indent), 0, 250) }));
  for (const n of toolbar.querySelectorAll("[data-vertical]"))
    n.onclick = () => setStyle({ vertical: n.dataset.vertical });
  for (const n of toolbar.querySelectorAll("[data-edge]"))
    n.onclick = () => {
      const edge = n.dataset.edge,
        [a, b, d, e] = range();
      setStyle((style, r, c) => {
        if (edge === "bottom") return { bottom: "medium" };
        const output = {};
        for (const [side, on] of Object.entries({
          top: r === a,
          bottom: r === d,
          left: c === b,
          right: c === e,
        })) {
          if (edge === "outline" && !on) continue;
          output[side] = edge === "none" ? "" : "thin";
          if (edge === "none") output[side + "Color"] = "";
        }
        return output;
      });
    };
  control("reset-style").onclick = () => setStyle(() => null);
  control("number-format").onchange = (e) => {
    if (e.target.value === "-1") {
      control("pattern").select();
      return;
    }
    setStyle({ format: formats[e.target.value][1] });
  };
  control("apply-format").onclick = () => setStyle({ format: control("pattern").value.trim() || "General" });
  control("pattern").onkeydown = (e) => {
    if (e.key === "Enter") control("apply-format").click();
  };
  for (const n of toolbar.querySelectorAll("[data-format]"))
    n.onclick = () => setStyle({ format: formats[n.dataset.format][1] });
  for (const n of toolbar.querySelectorAll("[data-decimals]"))
    n.onclick = () =>
      setStyle((s) => {
        const fmt = (s.format || "").split(";")[0],
          digits = clamp((fmt.match(/\.([0#]+)/)?.[1].length || 0) + Number(n.dataset.decimals), 0, 12);
        return {
          format:
            (fmt.match(/[¥￥€$£]/)?.[0] || "") +
            (fmt.includes("#,##") ? "#,##0" : "0") +
            (digits ? "." + "0".repeat(digits) : "") +
            (fmt.includes("%") ? "%" : "") +
            (fmt.includes("E+") ? "E+00" : ""),
        };
      });

  function setList(field, next, drawing, label, destination) {
    const target = sheet,
      prior = target[field] || [],
      oldCursor = cursor(),
      before = activeDrawing;
    const apply = (value, active, area) => {
      model.active = model.sheets.indexOf(target);
      target[field] = value;
      if (destination) restoreCursor(target, area);
      activeDrawing = active;
    };
    const action = { rows: "调整行高", columns: "调整列宽", rules: "条件格式", cells: "刷新透视表" };
    change(
      () => apply(next, drawing, destination),
      () => apply(prior, before, oldCursor),
      { structure: field === "merges" || field === "cells", summary: label || summary(action[field]) }
    );
    return target[field] === next;
  }
  function setRule(kind) {
    if (reading) return;
    const [a, b, d, e] = range(),
      saved = sheet.rules || [];
    if (kind === "clear") {
      const keep = saved.filter(({ range: [r, c, y, x] }) => r > d || c > e || y < a || x < b);
      if (keep.length !== saved.length) setList("rules", keep, null);
      return;
    }
    const raw = control("threshold").value.trim();
    const value = kind === "expression" ? raw.replace(/^=/, "") : control("threshold").hidden ? "" : raw;
    const second = kind === "between" ? control("maximum").value : "";
    if (["top10", "bottom10"].includes(kind) && (!Number.isInteger(Number(value)) || value < 1 || value > 1000))
      return notify("请输入 1 至 1000 的整数");
    if (
      !["dataBar", "colorScale"].includes(kind) &&
      !control("threshold").hidden &&
      (!value || (kind === "between" && !second))
    )
      return notify("请填入条件值");
    const color =
      kind === "dataBar"
        ? "85B4F5"
        : kind === "colorScale"
          ? "54BA88"
          : control("rule-color").value.slice(1).toUpperCase();
    setList("rules", [{ range: range(), kind, value, second, color, low: "FFF0B0" }, ...saved], null);
  }
  control("rule-type").onchange = ({ target: { value } }) => {
    const input = control("threshold");
    input.hidden = ![
      "between",
      "equal",
      "greaterThan",
      "lessThan",
      "top10",
      "bottom10",
      "containsText",
      "beginsWith",
      "endsWith",
      "expression",
    ].includes(value);
    input.type = ["top10", "bottom10", "between", "greaterThan", "lessThan"].includes(value)
      ? "number"
      : "text";
    input.placeholder = value === "expression" ? "例如 =A1>0" : "条件值";
    input.value = ["top10", "bottom10"].includes(value)
      ? "10"
      : value === "expression"
        ? "=" + address(...range().slice(0, 2)) + ">0"
        : "";
    control("maximum").hidden = value !== "between";
  };
  control("apply-rule").onclick = () => setRule(control("rule-type").value);
  control("rule-bars").onclick = () => setRule("dataBar");
  control("rule-scale").onclick = () => setRule("colorScale");
  control("clear-rule").onclick = () => setRule("clear");
  control("ascending").onclick = () => editCells("sort", "按首列排序", { descending: false });
  control("descending").onclick = () => editCells("sort", "按首列排序", { descending: true });
  function pivotFields() {
    const [a, b, d, e] = range(),
      count = e - b + 1;
    const id = [sheet.name, a, b, e, recalcId].join("|");
    control("make-pivot").disabled = reading || a === d || b === e || count > 256;
    control("refresh-pivot").disabled = reading || sheet.pivots?.length !== 1;
    if (control("pivot-row").dataset.range === id) return;
    control("pivot-row").dataset.range = id;
    for (const k of ["row", "column", "value"]) {
      const field = control("pivot-" + k);
      field.replaceChildren();
      if (k === "column") field.add(new Option("无", "-1"));
      for (let i = 0; i < Math.min(256, count); i++)
        field.add(new Option(cells.get(key(a, b + i))?.value || columnName(b + i), String(i)));
      if (k === "value") field.value = String(count - 1);
    }
  }
  async function pivot(refresh) {
    if (reading || !calculate) return;
    const current = sheet,
      before = model.active,
      revision = recalcId;
    let n = 1;
    while (
      model.sheets.some((s) => s.name === "透视表" + n || s.pivots?.some((p) => p.name === "PivotTable" + n))
    )
      n++;
    const title = refresh ? sheet.name : "透视表" + n;
    const spec = refresh
      ? sheet.pivots?.[0]
      : {
          name: "PivotTable" + n,
          source: sheet.name,
          range: range(),
          operation: control("pivot-function").value,
          rowField: Number(control("pivot-row").value),
          columnField: Number(control("pivot-column").value),
          valueField: Number(control("pivot-value").value),
        };
    if (!spec || spec.rowField === spec.columnField) return notify("行和列请选择不同字段");
    try {
      const report = await calculateValues(revision, { pivot: spec, title });
      if (disposed || reading || sheet !== current || revision !== recalcId) return;
      delete report.id;
      for (const c of report.cells) delete c.id;
      if (refresh) {
        const row = spec.row || 0,
          col = spec.col || 0,
          top = row + (spec.columnField < 0 ? 0 : 1);
        let lastRow = top + 1,
          lastCol = col + 1;
        while (cells.has(key(lastRow, col)) && cells.get(key(lastRow, col)).value !== "总计") lastRow++;
        while (cells.has(key(top, lastCol + 1))) lastCol++;
        const rest = sheet.cells.filter(
          (c) => c.row < row || c.col < col || c.row > lastRow || c.col > lastCol
        );
        const occupied = new Set(rest.map((c) => key(c.row, c.col)));
        if (report.cells.some((c) => occupied.has(key(c.row, c.col))))
          return notify("透视表扩展会覆盖其他数据");
        setList("cells", rest.concat(report.cells), null);
      } else
        change(
          () => {
            model.active = model.sheets.push(report) - 1;
          },
          () => {
            model.sheets.pop();
            model.active = before;
          },
          { structure: true, summary: "插入透视表 · " + title }
        );
    } catch (err) {
      notify("请检查透视表区域和字段。" + err.message);
    }
  }
  control("make-pivot").onclick = () => pivot(false);
  control("refresh-pivot").onclick = () => pivot(true);
  for (const axis of ["x", "y"])
    control("axis-" + axis).onchange = (e) => updateChart({ [axis + "Title"]: e.target.value });
  control("chart-labels").onclick = () => updateChart({ dataLabels: !activeDrawing.chart.dataLabels });
  control("chart-stacked").onclick = () =>
    updateChart({ grouping: activeDrawing.chart.grouping === "stacked" ? "standard" : "stacked" });
  function editDrawing(next, action = "编辑", append = false, destination) {
    if (reading || disposed) return false;
    const drawings = [...(sheet.drawings || [])];
    const index = append ? -1 : drawings.indexOf(activeDrawing);
    if (index < 0 && next) drawings.push(next);
    else if (index >= 0) drawings.splice(index, 1, ...(next ? [next] : []));
    else return false;
    const item = next || activeDrawing;
    const at = [item.row, item.col, item.row, item.col];
    const label = summary((next ? action : "删除") + (item.chart ? "图表" : "图片"), at);
    if (!setList("drawings", drawings, next, label, destination)) return false;
    if (next) {
      const x = offsets[next.col] + ((next.offsetX || 0) * 4) / 3;
      const y = yAt(next.row) + ((next.offsetY || 0) * 4) / 3;
      grid.scrollLeft = clamp(
        grid.scrollLeft,
        Math.min(x, x + (next.width * 4) / 3 + left - grid.clientWidth + 8),
        x
      );
      grid.scrollTop = clamp(
        grid.scrollTop,
        Math.min(y, y + (next.height * 4) / 3 + top - grid.clientHeight + 8),
        y
      );
    }
    focus();
    return true;
  }
  const updateChart = (patch) =>
    activeDrawing?.chart && editDrawing({ ...activeDrawing, chart: { ...activeDrawing.chart, ...patch } });
  for (const button of toolbar.querySelectorAll("[data-kind]"))
    button.onclick = () => {
      const kind = button.dataset.kind;
      if (activeDrawing?.chart) return updateChart({ kind });
      const [a, b, , e] = range();
      try {
        editDrawing({
          row: a,
          col: e < 16378 ? e + 1 : b,
          width: 342,
          height: 207,
          offsetX: 8,
          offsetY: 5,
          chart: bindChart(sheet, range(), cells, kind),
        }, "插入", true);
      } catch (error) {
        notify(error.message);
      }
    };
  control("chart-name").onchange = (e) => updateChart({ title: e.target.value });
  control("chart-name").onkeydown = (e) => {
    if (e.key === "Enter") focus();
    if (e.key === "Escape") {
      e.target.value = activeDrawing?.chart?.title || "";
      focus();
    }
  };
  control("chart-legend").onclick = () => updateChart({ legend: !activeDrawing.chart.legend });
  control("delete-chart").onclick = () => editDrawing(null);
  function resize(column, index, px) {
    if (reading) return;
    if (column) {
      const out = [];
      for (const [a, b, ...rest] of sheet.columns || []) {
        if (index < a || index > b) out.push([a, b, ...rest]);
        else {
          if (index > a) out.push([a, index - 1, ...rest]);
          if (index < b) out.push([index + 1, b, ...rest]);
        }
      }
      out.push([index, index, (clamp(px, 24, 1024) - 14) / 8, false]);
      setList(
        "columns",
        out.sort((x, y) => x[0] - y[0])
      );
    } else {
      const out = (sheet.rows || []).filter((r) => r[0] !== index);
      out.push([index, clamp(px, 15, 560) * 0.75, false]);
      setList(
        "rows",
        out.sort((x, y) => x[0] - y[0])
      );
    }
  }
  function autoSize(column, index) {
    let px = column ? 46 : 30;
    for (const c of sheet.cells) {
      if ((column ? c.col : c.row) !== index || box(c.row, c.col)) continue;
      const s = styleOf(c),
        width = measureCell(gridValue(c), s) + 20 + (s.indent || 0) * 10;
      const lines = s.wrap
        ? Math.max(1, Math.ceil(width / Math.max(1, offsets[c.col + 1] - offsets[c.col] - 12)))
        : 1;
      px = Math.max(px, column ? width : Math.ceil((s.size || 11) * 1.7 * lines) + 6);
    }
    resize(column, index, px);
  }
  control("auto-width").onclick = () => autoSize(true, col);
  ref.onfocus = () => ref.select();
  ref.title = "跳转到单元格或区域，例如 A1:B5";
  ref.onkeydown = (event) => {
    if (event.key === "Escape") {
      position();
      focus();
      return;
    }
    if (event.key !== "Enter") return;
    const points = ref.value.split(":").map(parseCell);
    if (points.length > 2 || points.some((p) => !p)) return notify("请输入单元格地址或区域，例如 C12 或 A1:B4");
    select(...points[0]);
    if (points[1]) select(...points[1], true);
    focus();
  };
  function point(event, extend) {
    const at = grid.getBoundingClientRect();
    select(
      rowAt(event.clientY - at.top + grid.scrollTop - top),
      columnAt(event.clientX - at.left + grid.scrollLeft - left),
      extend,
      false
    );
  }
  function gridPoint(clientX, clientY) {
    if (reading || disposed || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const rect = grid.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    if (x < left || y < top || x >= grid.clientWidth || y >= grid.clientHeight) return;
    return { x: x + grid.scrollLeft - left, y: y + grid.scrollTop - top };
  }
  function dropCell(x, y) {
    if (picking || (document.activeElement === formula && formula.value !== currentText())) return;
    const p = gridPoint(x, y);
    if (!p) return;
    const r = rowAt(p.y), c = columnAt(p.x);
    return box(r, c)?.slice(0, 2) || [r, c];
  }
  function showTarget(bounds, copy = true) {
    if (!bounds && !preview) return;
    if (bounds && sameRange(bounds, preview?.bounds) && copy === preview.copy) return;
    preview = bounds ? { bounds, copy } : null;
    updateSummary();
    schedule();
  }
  function borderGrip(event) {
    if (!calculate || activeDrawing || event.shiftKey || event.pointerType === "touch") return;
    const p = gridPoint(event.clientX, event.clientY);
    if (!p) return;
    const [a, b, d, e] = range();
    if (a === d && b === e && (!selected() || box(a, b))) return;
    const x = p.x - offsets[b], y = p.y - yAt(a);
    const width = offsets[e + 1] - offsets[b], height = yAt(d + 1) - yAt(a);
    const edge = 3.5;
    if (x < -edge || y < -edge || x > width + edge || y > height + edge) return;
    if (x > edge && x < width - edge && y > edge && y < height - edge) return;
    // Sample just inside the edge so releasing on an exact grid line
    // doesn't shift a row or column perpendicular to the drag.
    const insetX = x <= edge ? 4 : x >= width - edge ? -4 : 0;
    const insetY = y <= edge ? 4 : y >= height - edge ? -4 : 0;
    return {
      insetX, insetY, grabRow: rowAt(p.y + insetY), grabCol: columnAt(p.x + insetX),
      source: [a, b, d, e], sheet, revision: recalcId, x: event.clientX, y: event.clientY,
    };
  }
  function transferTarget(op, event) {
    if (op.sheet !== sheet || op.revision !== recalcId || !sameRange(op.source, range())) return;
    if (Math.hypot(event.clientX - op.x, event.clientY - op.y) < 4) return;
    const p = gridPoint(event.clientX, event.clientY);
    if (!p) return;
    const dr = rowAt(p.y + op.insetY) - op.grabRow, dc = columnAt(p.x + op.insetX) - op.grabCol;
    const [a, b, d, e] = op.source;
    if ((!dr && !dc) || a + dr < 0 || b + dc < 0 || d + dr >= 1048576 || e + dc >= 16384) return;
    return [a + dr, b + dc, d + dr, e + dc];
  }
  function pointFormula(event) {
    const rect = grid.getBoundingClientRect();
    const r = rowAt(event.clientY - rect.top + grid.scrollTop - top);
    const c = columnAt(event.clientX - rect.left + grid.scrollLeft - left);
    const [i, j] = picking.start;
    const a = Math.min(i, r),
      b = Math.min(j, c),
      d = Math.max(i, r),
      e = Math.max(j, c);
    reference = [a, b, d, e];
    const text = address(a, b) + (a === d && b === e ? "" : ":" + address(d, e));
    formula.setRangeText(text, picking.from, picking.to, "end");
    picking.to = picking.from + text.length;
    schedule();
  }
  grid.onpointerdown = (e) => {
    if (e.button !== 0) return;
    if (!reading && document.activeElement === formula && e.target.closest(".grid-cell")) {
      const prefix = formula.value.slice(0, formula.selectionStart).trimEnd();
      if (
        prefix.startsWith("=") &&
        "=+-*/^&<>,;(".includes(prefix.at(-1)) &&
        !((prefix.match(/"/g) || []).length % 2)
      ) {
        e.preventDefault();
        const rect = grid.getBoundingClientRect();
        picking = {
          start: [
            rowAt(e.clientY - rect.top + grid.scrollTop - top),
            columnAt(e.clientX - rect.left + grid.scrollLeft - left),
          ],
          from: formula.selectionStart,
          to: formula.selectionEnd,
        };
        grid.setPointerCapture(e.pointerId);
        pointFormula(e);
        return;
      }
    }
    const picture = e.target.closest("[data-drawing]");
    const header = e.target.closest(".grid-title");
    if (picture) {
      focus();
      activeDrawing = sheet.drawings[+picture.dataset.drawing];
      if (!reading && activeDrawing.chart) tab("chart");
      position();
      if (!reading) {
        drag = { node: picture, x: e.clientX, y: e.clientY, item: activeDrawing, revision: recalcId };
        grid.setPointerCapture(e.pointerId);
      }
      return;
    }
    if (header) {
      focus();
      const column = header.dataset.column != null,
        index = Number(column ? header.dataset.column : header.dataset.row);
      if (e.target.closest(".sheet-resize") && !reading) {
        if (e.detail >= 2) {
          autoSize(column, index);
          return;
        }
        drag = {
          column,
          index,
          x: e.clientX,
          y: e.clientY,
          base: column ? offsets[index + 1] - offsets[index] : yAt(index + 1) - yAt(index),
        };
        grid.setPointerCapture(e.pointerId);
        return;
      }
      let lastRow = 0,
        lastCol = 0;
      for (const c of sheet.cells) {
        lastRow = Math.max(lastRow, c.row);
        lastCol = Math.max(lastCol, c.col);
      }
      if (header.classList.contains("corner")) {
        select(0, 0);
        select(lastRow, lastCol, true, false);
      } else if (column) {
        select(0, index, false, false);
        select(lastRow, index, true, false);
      } else {
        select(index, 0, false, false);
        select(index, lastCol, true, false);
      }
      return;
    }
    if (!e.target.closest(".grid-cell")) return;
    focus();
    const grip = borderGrip(e);
    if (grip) {
      e.preventDefault();
      drag = grip;
      grid.setPointerCapture(e.pointerId);
      return;
    }
    point(e, e.shiftKey);
    if (e.pointerType === "mouse") {
      dragging = true;
      grid.setPointerCapture(e.pointerId);
    }
  };
  grid.onpointermove = (e) => {
    if (picking) {
      pointFormula(e);
      return;
    }
    if (dragging) point(e, true);
    if (!drag) {
      const cell = e.target.closest(".grid-cell");
      if (!dragging && cell) cell.style.cursor = borderGrip(e) ? (copyDrag(e) ? "copy" : "move") : "";
      return;
    }
    if (drag.source) {
      showTarget(transferTarget(drag, e), copyDrag(e));
      return;
    }
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (drag.item) {
      const el = grid.querySelector(".sheet-art.selected") || drag.node;
      el.style.transform = "translate(" + dx + "px," + dy + "px)";
    } else
      info.textContent =
        (drag.column ? "列宽 " : "行高 ") + Math.round(drag.base + (drag.column ? dx : dy)) + " px";
  };
  grid.onpointerup = (e) => {
    if (!drag) return;
    const op = drag;
    drag = null;
    if (op.source) {
      showTarget(null);
      const target = transferTarget(op, e);
      if (!target) return;
      const [r, c, endR, endC] = target;
      if ((endR - r + 1) * (endC - c + 1) > 50000) return notify("请缩小选区后再试");
      void editWorksheet(copyDrag(e) ? "copyRange" : "moveRange", target);
      return;
    }
    const dx = e.clientX - op.x,
      dy = e.clientY - op.y;
    if (Math.abs(dx) + Math.abs(dy) < 3) {
      schedule();
      return;
    }
    if (op.item) {
      if (op.item !== activeDrawing || op.revision !== recalcId || !gridPoint(e.clientX, e.clientY)) {
        schedule();
        return;
      }
      const x = Math.max(0, offsets[op.item.col] + ((op.item.offsetX || 0) * 4) / 3 + dx);
      const y = Math.max(0, yAt(op.item.row) + ((op.item.offsetY || 0) * 4) / 3 + dy);
      const col = columnAt(x),
        row = rowAt(y);
      const copy = copyDrag(e);
      editDrawing(
        { ...op.item, row, col, offsetX: (x - offsets[col]) * 0.75, offsetY: (y - yAt(row)) * 0.75 },
        copy ? "复制" : "移动", copy, [row, col, row, col]
      );
    } else resize(op.column, op.index, op.base + (op.column ? dx : dy));
  };
  grid.onlostpointercapture = () => {
    dragging = false;
    if (drag) {
      showTarget(null);
      schedule();
    }
    drag = null;
    picking = null;
  };
  grid.ondblclick = (e) => {
    const header = e.target.closest(".grid-title");
    if (header && e.target.closest(".sheet-resize")) {
      const column = header.dataset.column != null;
      autoSize(column, Number(column ? header.dataset.column : header.dataset.row));
    } else if (e.target.closest(".sheet-chart") && !reading) control("chart-name").select();
    else if (e.target.closest(".grid-cell")) {
      formula.focus();
      formula.select();
    }
  };
  grid.onscroll = schedule;
  grid.onkeydown = (event) => {
    if (drag && event.key === "Escape") {
      event.preventDefault();
      drag = null;
      showTarget(null);
      position();
      return;
    }
    const ctrl = event.ctrlKey || event.metaKey;
    const name = event.key.toLowerCase();
    if (ctrl && name === "g") {
      event.preventDefault();
      ref.focus();
      return;
    }
    if (ctrl && !reading && ["d", "r", "1", "b", "i", "u"].includes(name)) {
      event.preventDefault();
      if (name === "1") {
        tab("num");
        control("number-format").focus();
      } else if (name === "d" || name === "r") fillSelection(name === "d");
      else {
        const prop = { b: "bold", i: "italic", u: "underline" }[name];
        setStyle({ [prop]: !styleOf(selected())[prop] });
      }
      return;
    }
    if (activeDrawing) {
      if (event.key === "Escape") {
        activeDrawing = null;
        position();
        return;
      }
      if (!reading && (event.key === "Delete" || event.key === "Backspace")) {
        event.preventDefault();
        editDrawing(null);
        return;
      }
      if (!reading && activeDrawing.chart && event.key === "F2") {
        control("chart-name").select();
        return;
      }
    }
    const delta = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      Tab: [0, event.shiftKey ? -1 : 1],
      Enter: [event.shiftKey ? -1 : 1, 0],
    };
    const move = delta[event.key];
    if (move) {
      event.preventDefault();
      const area = box(row, col);
      select(
        (move[0] > 0 && area ? area[2] : row) + move[0],
        (move[1] > 0 && area ? area[3] : col) + move[1],
        event.shiftKey && !["Tab", "Enter"].includes(event.key)
      );
      return;
    }
    if (reading || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      editCells("clear", "清除内容");
    } else if (event.key === "F2" || event.key === "Process" || event.key.length === 1) {
      formula.focus();
      formula.select();
      if (event.key.length === 1 && !event.isComposing) {
        event.preventDefault();
        formula.value = event.key;
      }
    }
  };
  grid.oncopy = (e) => {
    const values = forSelection((cell) => cell?.value || "");
    if (!values) return;
    const lines = [],
      width = Math.abs(col - startCol) + 1;
    for (let i = 0; i < values.length; i += width) lines.push(values.slice(i, i + width).join("\t"));
    e.preventDefault();
    e.clipboardData.setData("text/plain", lines.join("\n"));
  };
  function pasteText(text, firstRow, firstCol, dropped = false) {
    const items = [], str = text.replace(/\r\n?/g, "\n").replace(/\n$/, "");
    let r = firstRow, right = firstCol;
    for (const line of str.split("\n")) {
      let c = firstCol;
      for (const value of line.split("\t")) {
        if (items.length >= 50000 || r >= 1048576 || c >= 16384) {
          notify("粘贴区域过大");
          return false;
        }
        items.push([r, c, value]);
        right = Math.max(right, c);
        c++;
      }
      r++;
    }
    return !!commitInput(items, dropped ? [firstRow, firstCol, r - 1, right] : undefined);
  }
  grid.onpaste = (e) => {
    if (reading) return;
    e.preventDefault();
    pasteText(e.clipboardData.getData("text/plain"), row, col);
  };
  grid.ondragover = (e) => {
    if (reading || drag) return;
    const types = e.dataTransfer.types;
    const supported = types.includes("Files")
      ? [...e.dataTransfer.items].some((item) => ["image/png", "image/jpeg"].includes(item.type))
      : types.includes("text/plain") || types.includes("text/uri-list");
    const at = supported && dropCell(e.clientX, e.clientY);
    showTarget(at && (box(...at) || [...at, ...at]));
  };
  grid.ondragleave = (e) => {
    if (!grid.contains(e.relatedTarget)) showTarget(null);
  };
  grid.ondrop = () => showTarget(null);

  function dropText(text, clientX, clientY) {
    showTarget(null);
    const at = dropCell(clientX, clientY);
    if (!at || !text || text.includes("\0")) return false;
    focus();
    return pasteText(text, ...at, true);
  }
  async function dropImage(file, clientX, clientY) {
    showTarget(null);
    const at = dropCell(clientX, clientY), current = sheet, revision = recalcId;
    if (!at) return false;
    try {
      const { src, width, height } = await readOfficeImage(file);
      if (disposed || current !== sheet || revision !== recalcId || !sameRange(at, dropCell(clientX, clientY)))
        return false;
      const scale = Math.min(0.75, 360 / width, 240 / height);
      return editDrawing({
        row: at[0], col: at[1], label: file.name || "图片", image: src, inserted: true,
        width: width * scale, height: height * scale,
      }, "拖入", true, [...at, ...at]);
    } catch (error) {
      if (!disposed && current === sheet) notify(error.message);
      return false;
    }
  }
  const observer = new ResizeObserver(schedule);
  observer.observe(grid);
  refresh();
  return {
    refresh,
    dropText,
    dropImage,
    canDropAt: (x, y) => !!dropCell(x, y),
    position: () => ({ row, column: col }),
    goTo({ row, column }) {
      if (!disposed && Number.isInteger(row) && Number.isInteger(column)) select(row, column);
    },
    destroy() {
      disposed = true;
      clearTimeout(timer);
      observer.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
