import { commandHint } from "./shortcuts.mjs";
import { clipboardAction } from "./clipboard.mjs";
import { showContextMenu } from "./context-menu.mjs";
import { fontPicker, syncFont, fontCSS } from "./type-controls.mjs";
import { decorate } from "./icons.mjs";
import { measureSheet, placeCellText, fitColumn } from "./sheet-layout.mjs";
import { pivotDialog } from "./sheet-pivot.mjs";
import { editValidation } from "./sheet-validation.mjs";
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
  <button title="粘贴" data-clipboard="粘贴"></button><button title="剪切" data-clipboard="剪切"></button>
  <button title="复制" data-clipboard="复制"></button><span class="sep"></span>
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
  <button class="edit" id="merge">合并</button>
  <button id="clear-cells">清除内容</button><button id="select-used">选中数据区</button>`;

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
  ["中文日期", "[$-804]yyyy年m月d日 dddd"],
  ["累计时长", "[h]:mm:ss"],
  ["分数", "# ?/?"],
  ["红色负数", "#,##0.00;[Red](#,##0.00);-"],
  ["欧元", "[$€-407]#,##0.00"],
];
const sheetRibbon = `
 <div class="sheet-ribbon edit">
  <div class="sheet-pages" aria-label="表格功能区">
   <button data-group="home" aria-pressed="true">开始</button>
   <button data-group="cell">单元格</button>
   <button data-group="calc">公式</button>
   <button data-group="num">数字</button>
   <button data-group="chart">插入</button><button data-group="analysis">数据</button><button data-group="rules">条件格式</button><button data-group="design">图表设计</button><button data-group="worksheet">工作表</button>
  </div>
  <div class="sheet-tools" data-tools="home">${toolbarHTML}</div>
  <div class="sheet-tools" data-tools="cell" hidden>
   <button data-vertical="top">顶端对齐</button><button data-vertical="center">垂直居中</button><button data-vertical="bottom">底端对齐</button>
   <span class="sep"></span>
   <button data-property="wrap">自动换行</button><button data-property="shrink">缩小适应</button>
   <label>文字角度 <input id="cell-rotation" type="number" min="-90" max="90" step="1" aria-label="文字角度" title="−90 至 90，0 表示水平文字">°</label><button id="cell-stacked" aria-pressed="false">竖排文字</button>
   <button data-indent="1">增加缩进</button><button data-indent="-1">减少缩进</button>
   <span class="sep"></span>
   <button data-edge="all">所有框线</button><button data-edge="outline">外框线</button>
   <button data-edge="bottom">下框线</button><button data-edge="none">无框线</button>
   <button id="auto-width">自动列宽</button><button id="auto-height" title="恢复选区行的自动行高">自动行高</button><button id="clear-fill">清除填充</button><button id="reset-style">清除格式</button>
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
   <button id="freeze-panes" title="冻结当前单元格上方的行和左侧的列">冻结窗格</button>
   <button id="freeze-row">冻结首行</button><button id="freeze-column">冻结首列</button>
   <button id="unfreeze">取消冻结</button><span class="sep"></span>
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
   ${["MEDIAN", "LARGE", "SMALL", "SUMPRODUCT", "IF", "IFERROR", "IFNA", "SUMIF", "COUNTIF", "AVERAGEIF", "COUNTIFS", "SUMIFS", "AVERAGEIFS", "ROUND", "VLOOKUP", "HLOOKUP", "XLOOKUP", "LOOKUP", "REGEXTEST", "REGEXEXTRACT", "REGEXREPLACE", "INDEX", "MATCH", "AND", "OR", "NOT", "DATE", "TIME", "YEAR", "MONTH", "DAY", "LEFT", "MID", "RIGHT", "TEXT", "CONCAT", "LEN", "TRIM", "ABS", "SQRT", "POWER", "INT", "MOD", "COUNTBLANK", "MAXIFS", "MINIFS", "IFS", "SWITCH", "LET", "SEQUENCE", "FILTER", "SORT", "SORTBY", "UNIQUE", "TAKE", "DROP", "TRANSPOSE", "VSTACK", "HSTACK", "CHOOSECOLS", "CHOOSEROWS", "TOCOL", "TOROW", "RANDARRAY", "TODAY", "NOW", "EDATE", "EOMONTH", "WEEKDAY", "NETWORKDAYS", "TEXTJOIN", "TEXTSPLIT", "TEXTBEFORE", "TEXTAFTER", "XMATCH", "OFFSET", "INDIRECT", "STDEV.S", "VAR.S", "RANK.EQ", "CORREL", "PMT", "PV", "FV", "NPV", "LAMBDA", "MAP", "SCAN", "REDUCE", "MAKEARRAY", "BYROW", "BYCOL", "IRR", "XIRR", "XNPV", "MIRR", "RATE", "EFFECT", "IPMT", "PPMT", "NORM.DIST", "NORM.S.INV", "BINOM.DIST", "POISSON.DIST", "NETWORKDAYS.INTL", "WORKDAY", "DATEDIF", "YEARFRAC", "ISOWEEKNUM", "TIMEVALUE", "DSUM", "DCOUNT", "DGET", "SUBTOTAL", "DEC2HEX", "BASE", "BITAND", "UNICODE", "UNICHAR", "FIXED"].map((f) => "<option>" + f + "</option>").join("")}</select>
   <span class="sep"></span>
   <button data-fill="down" title="向下填充 (Ctrl+D)">向下填充</button><button data-fill="right" title="向右填充 (Ctrl+R)">向右填充</button>
  </div>
  <div class="sheet-tools" data-tools="rules" hidden>
   <select id="rule-type" aria-label="条件类型">
    <option value="expression">使用公式</option><option value="containsText">包含文字</option><option value="notContainsText">不包含文字</option>
    <option value="beginsWith">开头为</option><option value="endsWith">结尾为</option>
    <option value="top10">前 N 项</option><option value="bottom10">后 N 项</option>
    <option value="containsErrors">包含错误</option><option value="notContainsErrors">不含错误</option>
    <option value="greaterThan" selected>大于</option><option value="greaterThanOrEqual">大于或等于</option>
    <option value="lessThan">小于</option><option value="lessThanOrEqual">小于或等于</option>
    <option value="equal">等于</option><option value="notEqual">不等于</option>
    <option value="between">介于</option><option value="notBetween">不介于</option>
    <option value="aboveAverage">高于平均值</option><option value="belowAverage">低于平均值</option>
    <option value="duplicateValues">重复值</option><option value="uniqueValues">唯一值</option>
   </select>
   <input id="threshold" type="number" aria-label="条件值" value="0" style="width:80px">
   <input id="maximum" type="number" aria-label="上限" value="100" hidden style="width:80px">
   <input type="color" id="rule-color" value="#ffc7ce" aria-label="突出显示颜色">
   <button id="apply-rule">突出显示</button><span class="sep"></span><button id="rule-bars">数据条</button>
   <button id="rule-scale">色阶</button><button id="rule-icons">图标集</button><button id="clear-rule" title="移除和所选区域相交的规则">清除规则</button>
  </div>
  <div class="sheet-tools" data-tools="analysis" hidden>
   <button id="ascending">首列升序</button><button id="descending">首列降序</button>
   <span class="sep"></span>
   <select id="filter-column" aria-label="筛选列"></select>
   <select id="filter-kind" aria-label="筛选类型">
    <option value="value">按值筛选</option><option value="values">多个值</option><option value="compare">比较</option>
    <option value="date">日期分组</option><option value="fill">填充色</option>
    <option value="font">字色</option><option value="icon">图标</option>
   </select>
   <input id="filter-value" aria-label="筛选值" placeholder="留空筛选空白" style="width:142px">
   <input id="filter-color" type="color" aria-label="筛选颜色" value="#ffc7ce" hidden>
   <select id="filter-icon" aria-label="筛选图标" hidden><option value="2">↑ 高</option><option value="1">→ 中</option><option value="0">↓ 低</option></select>
   <button id="apply-filter" title="选择带标题的数据，依次对各列设置条件">按列筛选</button>
   <button id="remove-filter">清除本列</button>
   <button id="clear-filter">清除筛选</button>
   <button id="sheet-validation">验证条件</button>
   <span class="sep"></span><strong>透视表</strong>
   <label>行 <select id="pivot-row" aria-label="行字段"></select></label>
   <label>列 <select id="pivot-column" aria-label="列字段"></select></label>
   <label>值 <select id="pivot-value" aria-label="值字段"></select></label>
   <select id="pivot-function" aria-label="汇总方式"><option value="sum">求和</option><option value="average">平均值</option><option value="count">计数</option><option value="countNums">数值计数</option><option value="min">最小值</option><option value="max">最大值</option><option value="product">乘积</option></select>
   <button id="make-pivot" title="使用选区第一行作为字段名称，在新工作表创建透视表">插入透视表</button><button id="design-pivot">透视字段…</button><button id="pivot-slicer">切片器…</button><button id="refresh-pivot">刷新</button>
  </div>
  <div class="sheet-tools" data-tools="design" hidden>
   <input id="chart-name" maxlength="256" placeholder="图表标题" aria-label="图表标题">
   <button id="chart-legend">图例</button><button id="delete-chart">删除图表</button>
   <button id="chart-labels">数据标签</button><button id="chart-stacked">堆叠</button>
   <select id="chart-series" aria-label="图表系列"></select>
   <button id="chart-secondary">次坐标轴</button>
   <select id="chart-trend" aria-label="趋势线"><option value="">无趋势线</option>
    <option value="linear">线性趋势线</option><option value="exp">指数趋势线</option>
    <option value="log">对数趋势线</option><option value="power">幂趋势线</option>
    <option value="poly">多项式趋势线</option><option value="movingAvg">移动平均</option>
   </select>
   <input id="axis-x" aria-label="横轴标题" placeholder="横轴标题" maxlength="128">
   <input id="axis-y" aria-label="纵轴标题" placeholder="纵轴标题" maxlength="128">
   <span class="chart-hint-label">选中图表后可设置</span>
  </div>
  <div class="sheet-tools" data-tools="chart" hidden>
   <button id="sheet-picture">图片</button><button id="delete-picture" hidden>删除图片</button>
   <button id="sheet-link">链接…</button><button id="clear-link">移除链接</button>
   <button id="sheet-note">批注…</button><button id="delete-note">删除批注</button>
   <input type="file" id="sheet-image-file" accept="image/png,image/jpeg,image/webp" hidden>
   <span class="sep"></span>
   ${chartKinds.map(([k, n]) => '<button data-kind="' + k + '">' + n + "</button>").join("")}
   <span class="sep"></span>
   <span class="chart-hint">选择数据区域插入图表</span>
  </div>
 </div>`;

function styledCell(el, item, s, width, height, layout) {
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
  if (item.hyperlink) {
    el.title = item.hyperlink;
    if (!s.color) style.color = "#1759b0";
    if (!s.underline) style.textDecoration = ("underline " + style.textDecoration).trim();
  }
  placeCellText(el,layout,s,align,inset,width,height);
  for (const side of ["top", "right", "bottom", "left"]) {
    const line = s[side];
    if (!line || line === "none") continue;
    const size = ["double", "thick"].includes(line) ? 3 : /^medium/.test(line) ? 2 : 1;
    const stroke =
      line === "double" ? "double" : line === "dotted" ? "dotted" : /dash/i.test(line) ? "dashed" : "solid";
    style.setProperty("border-" + side, size + "px " + stroke + " " + (color(s[side + "Color"]) || "#36474b"));
  }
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

export function mountSheet({ host, toolbar, model, reading, change, notify, ask, calculate, sheetStamp = () => ({ localMillis: workbookLocalMillis() }), historical = false }) {
  toolbar.innerHTML = sheetRibbon;
  const family = fontPicker((font) => setStyle({ font }));
  const fontSize = toolbar.querySelector(".sheet-size");
  toolbar.querySelector(".sheet-tools").prepend(family);
  for (const button of toolbar.querySelectorAll('[data-tools="home"] button[title]')) {
    decorate(button, button.title);
    commandHint(button, button.title);
  }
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
    <dialog class="sheet-note-dialog" aria-label="单元格批注">
      <form method="dialog">
        <h2></h2>
        <textarea rows="5" aria-label="批注内容" maxlength="32767" autofocus required></textarea>
        <small></small>
        <div><button value="cancel" formnovalidate>取消</button><button value="ok" class="primary">确定</button></div>
      </form>
    </dialog>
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
  let yAt = rowAxis([]), layouts = new WeakMap(),
    activeDrawing,
    chartSeries = 0,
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
  let indexedNotes, noteIndex = new Map();
  const currentNote = () => noteIndex.get(key(row, col));
  const noteText = (note) => ["批注", note.author, note.text].filter(Boolean).join(" · ");
  const currentValidation = () => sheet.validations?.find(rule =>
    rule.ranges.some(area => inRange(row, col, area)));
  const validationHint = () => currentValidation()?.hint || "";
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
  // Addressing, scrolling and drag hit tests use the same split as the grid.
  let fixedWidth = 0, fixedHeight = 0;
  function split() {
    const w = offsets[sheet.frozenColumns] || 0, h = yAt(sheet.frozenRows || 0);
    fixedWidth = w < grid.clientWidth - left ? w : 0;
    fixedHeight = h < grid.clientHeight - top ? h : 0;
  }
  const local = (p, split, offset) => p < split ? Math.max(0, p) : Math.max(split, p + offset);
  const localX = x => local(x - left, fixedWidth, grid.scrollLeft);
  const localY = y => local(y - top, fixedHeight, grid.scrollTop);
  function span(r, c, text, cls, width, height) {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = text;
    const pinnedX = c >= 0 && offsets[c] < fixedWidth;
    const pinnedY = r >= 0 && yAt(r) < fixedHeight;
    el.style.left = (c < 0 ? grid.scrollLeft : left + offsets[c] + (pinnedX ? grid.scrollLeft : 0)) + "px";
    el.style.top = (r < 0 ? grid.scrollTop : top + yAt(r) + (pinnedY ? grid.scrollTop : 0)) + "px";
    if (pinnedX || pinnedY) {
      el.classList.add("frozen");
      if (pinnedX && pinnedY) el.classList.add("frozen-corner");
      if (pinnedX && offsets[c] + width === fixedWidth) el.style.borderRightColor = "#738295";
      if (pinnedY && yAt(r) + height === fixedHeight) el.style.borderBottomColor = "#738295";
    }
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
    split();
    // WebKit exposes negative positions during a native boundary bounce.
    // Keep the scrolling portion disjoint from the frozen rows and columns.
    const first = rowAt(Math.max(0, y) + fixedHeight),
      last = rowAt(y + grid.clientHeight);
    const from = columnAt(Math.max(0, x) + fixedWidth),
      to = columnAt(x + grid.clientWidth);
    const columns = [];
    if (fixedWidth) for (let c = 0; c < sheet.frozenColumns; c++) columns.push(c);
    for (let c = from; c <= to; c++) columns.push(c);
    const [a, b, d, e] = range();
    for (const c of columns) {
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
      ([r, c, endR, endC]) => r <= last && c <= to && (endR >= first || yAt(r) < fixedHeight) && (endC >= from || offsets[c] < fixedWidth)
    );
    const used = new Set();
    for (let r = fixedHeight ? 0 : first; r <= last; r++) {
      if (r < first && yAt(r) >= fixedHeight) r = first;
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
      for (const c of columns) {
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
          styledCell(el, item, style, offsets[endC + 1] - offsets[cc], yAt(endR + 1) - yAt(rr),layouts.get(item));
          const rule = highlights.get(item);
          if (rule) {
            if (color(rule.bg)) el.style.backgroundColor = color(rule.bg);
            if (color(rule.font)) el.style.color = color(rule.font);
            if (rule.bold) el.style.fontWeight = "700";
            if (rule.icon) {
              if (rule.hideValue) el.replaceChildren();
              el.dataset.icon = rule.icon;
              el.style.setProperty("--icon-color", color(rule.iconColor));
              el.style.paddingLeft = "24px";
            }
            const bar = color(rule.bar),
              edge = clamp(rule.fraction * 100, 0, 100) + "%";
            if (bar)
              el.style.backgroundImage =
                "linear-gradient(to right," + bar + " " + edge + ",transparent " + edge + ")";
          }
          if (item.spill) el.title = "数组公式位于 " + item.spill;
        }
        const note = noteIndex.get(key(rr, cc));
        if (note) {
          el.classList.add("has-note");
          el.title = [el.title, noteText(note)].filter(Boolean).join("\n");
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
        (yAt(item.row) >= fixedHeight && yAt(item.row) + (((item.offsetY || 0) + item.height) * 4) / 3 < y) ||
        (offsets[item.col] >= fixedWidth && offsets[item.col] + (((item.offsetX || 0) + item.width) * 4) / 3 < x)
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
          for (const [r, c, kind, value, render, arrayRef, spill, bg, font, bar, fraction, bold, icon, iconColor, hideValue] of entries) {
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
            if (bg || font || bar || bold || icon) highlights.set(cell, { bg, font, bar, fraction, bold, icon, iconColor, hideValue });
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
    info.removeAttribute("title");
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
    if (count === 1) {
      const note = currentNote();
      const hint = [note && noteText(note), validationHint()].filter(Boolean).join(" · ");
      if (hint) {
        info.title = hint;
        info.textContent = hint;
        return;
      }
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
    if (indexedNotes !== sheet.notes) {
      indexedNotes = sheet.notes;
      noteIndex = new Map((indexedNotes || []).map(note => [key(note.row, note.col), note]));
    }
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
    control("cell-stacked").setAttribute("aria-pressed", style.rotation === 255);
    control("cell-rotation").value = style.rotation === 255 ? "" :
      style.rotation > 90 ? 90 - style.rotation : style.rotation || 0;
    control("freeze-panes").disabled = reading || (!row && !col);
    control("unfreeze").disabled = reading || !(sheet.frozenRows || sheet.frozenColumns);
    control("apply-filter").disabled = reading || (a === d && !existingFilter());
    control("apply-filter").setAttribute("aria-pressed", !!sheet.filters?.length);
    control("clear-filter").disabled = reading || !sheet.autoFilter;
    control("clear-filter").title = sheet.autoFilter ? "清除 " + sheet.autoFilter + " 的筛选" : "尚未筛选";
    control("clear-link").disabled = reading || !selected()?.hyperlink;
    control("sheet-link").title = selected()?.hyperlink || "为当前单元格添加链接";
    control("sheet-note").setAttribute("aria-pressed", !!currentNote());
    control("sheet-note").disabled = reading;
    control("delete-note").disabled = reading || !currentNote();
    control("sheet-validation").disabled = reading && !validationHint();
    control("sheet-validation").title = validationHint() || "当前单元格没有验证条件";
    const fmt = style.format || "General";
    control("number-format").value = formats.findIndex(([, pattern]) => pattern === fmt);
    control("pattern").value = fmt;
    for (const button of toolbar.querySelectorAll("[data-vertical]"))
      button.setAttribute("aria-pressed", button.dataset.vertical === style.vertical);
    control("delete-picture").hidden = !activeDrawing?.image;
    for (const b of toolbar.querySelectorAll("[data-clipboard],#clear-cells")) b.disabled = !!activeDrawing;
    const chart = activeDrawing?.chart;
    for (const button of toolbar.querySelectorAll("[data-kind]"))
      button.setAttribute("aria-pressed", chart?.kind === button.dataset.kind);
    const hasAxes = chart && !["pie","doughnut","radar"].includes(chart.kind) && chart.series.length;
    if (chart && chartSeries >= chart.series.length) chartSeries = 0;
    const item = chart?.series[chartSeries];
    const options = control("chart-series");
    options.replaceChildren(...(chart?.series || []).map((v,i) => new Option(
      i+1 + " · " + (v.name || "系列 " + (i+1)), String(i))));
    options.value = String(chartSeries);
    options.disabled = reading || !hasAxes;
    control("chart-secondary").disabled = reading || !hasAxes;
    control("chart-secondary").setAttribute("aria-pressed", !!item?.secondary);
    control("chart-trend").value = item?.trendline || "";
    control("chart-trend").disabled = reading || !hasAxes || !!chart.grouping && chart.grouping !== "standard";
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
      split();
      if (offsets[col] >= fixedWidth && offsets[col] < grid.scrollLeft + fixedWidth)
        grid.scrollLeft = offsets[col] - fixedWidth;
      else if (left + offsets[col + 1] > grid.scrollLeft + grid.clientWidth)
        grid.scrollLeft = left + offsets[col + 1] - grid.clientWidth;
      if (yAt(row) >= fixedHeight && yAt(row) < grid.scrollTop + fixedHeight) grid.scrollTop = yAt(row) - fixedHeight;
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
    const measured = measureSheet(sheet,offsets,styleOf,gridValue,box,highlights);
    layouts = measured.layouts;
    yAt = rowAxis(measured.rows);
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
      button.oncontextmenu = event => {
        if (s !== sheet) switchTo(i);
        else focus();
        sheetTabMenu(event);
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
      const snapshot = sheet.validations?.length
        ? { ...workbookProjection(model), localMillis: sheetStamp().localMillis }
        : { date1904: model.date1904, styles: model.styles,
          sheets: [{ name: sheet.name, cells: entries.filter(Boolean), merges }] };
      const result = panelEdit("sheet", { ...snapshot, action, ...options, range: range() });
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
    if (!reading && formula.value !== currentText() && !commitInput([[row, col, formula.value]])) {
      formula.value = currentText();
      return false;
    }
    return true;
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
      if (!commit()) return;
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
  control("cell-stacked").onclick = () => setStyle({ rotation: styleOf(selected()).rotation === 255 ? 0 : 255 });
  control("cell-rotation").onchange = event => {
    const field = event.target;
    if (!field.checkValidity() || field.value === "") {
      notify("请输入 −90 至 90 的整数，0 表示水平文字");
      position();
      return;
    }
    const degrees = field.valueAsNumber;
    setStyle({ rotation:degrees < 0 ? 90 - degrees : degrees });
  };
  function hyperlink(link) {
    if (link == null || reading || disposed) return;
    const before = selected();
    link = link.trim();
    if (link === (before?.hyperlink || "")) return;
    const next = { ...before, row, col, hyperlink:link };
    if (!before || before.kind === "blank") Object.assign(next,{ kind:"text", value:link });
    patch([next], model.styles, false, link ? "设置链接" : "移除链接");
    focus();
  }
  control("sheet-link").onclick = async () => {
    const owner = sheet, at = selected(), r = row, c = col;
    const value = await ask("链接", at?.hyperlink || "");
    if (disposed || owner !== sheet || r !== row || c !== col || at !== selected()) return;
    hyperlink(value);
  };
  control("clear-link").onclick = () => hyperlink("");
  function setNote(text) {
    if (reading || disposed || (text && text === currentNote()?.text)) return;
    try {
      const notes = panelEdit("sheet", {
        action: "note", row, col, text, sheets: [{ name: sheet.name, notes: sheet.notes }],
      });
      setList("notes", notes, null, summary(text ? "编辑批注" : "删除批注"), cursor());
      focus();
    } catch (error) {
      notify(error.message);
    }
  }
  function openNote() {
    if (disposed || (reading && !currentNote())) return;
    const owner = sheet, note = currentNote(), r = row, c = col;
    const dialog = host.querySelector(".sheet-note-dialog");
    const field = dialog.querySelector("textarea");
    dialog.querySelector("h2").textContent = address(r, c) + (reading ? " · 查看批注" : note ? " · 编辑批注" : " · 新建批注");
    field.readOnly = reading;
    dialog.querySelector('[value="ok"]').hidden = reading;
    dialog.querySelector('[value="cancel"]').textContent = reading ? "关闭" : "取消";
    dialog.querySelector("small").textContent = "作者 · " + (note?.author ?? "我");
    field.value = note?.text ?? "";
    dialog.returnValue = "";
    dialog.onclose = () => {
      if (reading || dialog.returnValue !== "ok" || disposed || owner !== sheet || r !== row || c !== col || note !== currentNote()) return;
      if (field.value !== (note?.text ?? "").replace(/\r\n?/g, "\n")) setNote(field.value);
    };
    dialog.showModal();
    field.select();
  }
  control("sheet-note").onclick = openNote;
  control("delete-note").onclick = () => setNote("");
  control("sheet-validation").onclick = () => {
    const owner = sheet, prior = sheet.validations, selection = range();
    editValidation(host, regionLabel(selection), currentValidation(), reading, rule => {
      if (reading || disposed || sheet !== owner || sheet.validations !== prior) return;
      const next = panelEdit("sheet", { action: "validation", date1904: model.date1904,
        sheets: [{ name: sheet.name, validations: prior }], range: selection, clear: !rule, rule });
      setList("validations", next, null, summary(rule ? "设置验证" : "清除验证", selection), cursor());
    });
  };
  function freeze(frozenRows, frozenColumns) {
    const target = sheet;
    const oldRows = target.frozenRows || 0, oldCols = target.frozenColumns || 0;
    if (reading || disposed || (oldRows === frozenRows && oldCols === frozenColumns)) return;
    const apply = (r,c) => {
      model.active = model.sheets.indexOf(target);
      target.frozenRows = r;
      target.frozenColumns = c;
    };
    change(() => apply(frozenRows, frozenColumns), () => apply(oldRows, oldCols),
      { summary:frozenRows || frozenColumns ? "冻结窗格" : "取消冻结" });
    focus();
  }
  control("freeze-panes").onclick = () => freeze(row,col);
  control("freeze-row").onclick = () => freeze(1,0);
  control("freeze-column").onclick = () => freeze(0,1);
  control("unfreeze").onclick = () => freeze(0,0);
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
    n.onclick = () => {
      const adjusted = new Map();
      setStyle((s) => {
        const format = s.format || "General";
        if (!adjusted.has(format)) adjusted.set(format, panelEdit("sheet", {
          action: "decimals", format, add: n.dataset.decimals === "1",
        }));
        return { format: adjusted.get(format) };
      });
    };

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
  const twoBounds = (kind) => kind === "between" || kind === "notBetween";
  const ranked = (kind) => kind === "top10" || kind === "bottom10";
  const numericRule = (kind) =>
    twoBounds(kind) || ranked(kind) ||
    ["greaterThan", "greaterThanOrEqual", "lessThan", "lessThanOrEqual"].includes(kind);
  const textRule = (kind) =>
    ["equal", "notEqual", "containsText", "notContainsText", "beginsWith", "endsWith", "expression"].includes(kind);
  function setRule(kind) {
    if (reading) return;
    const [a, b, d, e] = range(),
      saved = sheet.rules || [];
    if (kind === "clear") {
      const keep = saved.filter(({ range: [r, c, y, x] }) => r > d || c > e || y < a || x < b);
      if (keep.length !== saved.length) setList("rules", keep, null);
      return;
    }
    const needsValue = numericRule(kind) || textRule(kind);
    const raw = needsValue ? control("threshold").value.trim() : "";
    let value = kind === "expression" ? raw.replace(/^=/, "").trim() : raw;
    const second = twoBounds(kind) ? control("maximum").value : "";
    if (ranked(kind) && (!Number.isInteger(Number(value)) || value < 1 || value > 1000))
      return notify("请输入 1 至 1000 的整数");
    if (needsValue && (!value || (twoBounds(kind) && !second))) return notify("请填入条件值");
    if (twoBounds(kind) && Number(value) > Number(second)) return notify("下限不能高于上限");
    if ((kind === "equal" || kind === "notEqual") && !Number.isFinite(Number(value)))
      value = '"' + value.replaceAll('"', '""') + '"';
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
    input.hidden = !numericRule(value) && !textRule(value);
    input.type = numericRule(value) ? "number" : "text";
    input.placeholder = value === "expression" ? "例如 =A1>0" : "条件值";
    input.value = ranked(value)
      ? "10"
      : value === "expression"
        ? "=" + address(...range().slice(0, 2)) + ">0"
        : "";
    control("maximum").hidden = !twoBounds(value);
  };
  control("apply-rule").onclick = () => setRule(control("rule-type").value);
  control("rule-bars").onclick = () => setRule("dataBar");
  control("rule-scale").onclick = () => setRule("colorScale");
  control("rule-icons").onclick = () => setRule("iconSet");
  control("clear-rule").onclick = () => setRule("clear");
  control("ascending").onclick = () => editCells("sort", "按首列排序", { descending: false });
  control("descending").onclick = () => editCells("sort", "按首列排序", { descending: true });
  function existingFilter() {
    if (!sheet.autoFilter) return;
    const [first,last] = sheet.autoFilter.split(":").map(parseCell);
    if (!first || !last) return;
    const box = [...first,...last];
    return inRange(row,col,box) ? box : null;
  }
  function setFilterControls(load = false) {
    const col = Number(control("filter-column").value);
    const prior = sheet.filters?.find(f => f.col === col);
    const select = control("filter-kind"), input = control("filter-value");
    const picker = control("filter-color"), icon = control("filter-icon");
    if (load) {
      select.value = prior?.dates ? "date" : prior?.color ? prior.font ? "font" : "fill" :
        prior?.iconSet ? "icon" : prior?.operator ? "compare" : prior?.values.length > 1 ? "values" : "value";
      const sign = { greaterThan: ">", greaterThanOrEqual: ">=", lessThan: "<", lessThanOrEqual: "<=", equal: "=", notEqual: "<>" };
      input.value = prior?.dates?.join(",") ?? prior?.values.map((v,i) =>
        (sign[i ? prior.second : prior.operator] || "") + v).join(",") ?? "";
      if (prior?.color) picker.value = "#" + prior.color;
    }
    const kind = select.value;
    icon.hidden = kind !== "icon";
    picker.hidden = !["fill","font"].includes(kind);
    input.hidden = !icon.hidden || !picker.hidden;
    input.placeholder = ({ date:"2026,2025-04", compare:">=10, <50", values:"项目用逗号分隔" })[kind] || "留空筛选空白";
    if (!icon.hidden) {
      const rule = sheet.rules?.find(r => r.kind === "iconSet" && r.range[1] <= col && r.range[3] >= col);
      const set = prior?.iconSet || rule?.iconSet || "3Arrows";
      const count = Number(set[0]) || 3;
      icon.replaceChildren();
      for (let i = count - 1; i >= 0; i--) icon.add(new Option(count === 3 ? ["↓ 低","→ 中","↑ 高"][i] : set + " · " + i, set + ":" + i));
      if (prior?.iconSet) icon.value = set + ":" + prior.icon;
    }
    control("remove-filter").disabled = reading || !prior || !existingFilter();
  }
  control("filter-column").onchange = () => setFilterControls(true);
  control("filter-kind").onchange = () => setFilterControls();
  control("remove-filter").onclick = () => filterRows(false,true);
  async function filterRows(clear, remove = false, targetColumn) {
    if (reading || !calculate || disposed) return;
    const target = sheet, revision = recalcId;
    const kind = remove ? "remove" : targetColumn != null ? "value" : control("filter-kind").value;
    const source = kind === "icon" ? "icon" : ["font","fill"].includes(kind) ? "color" : "value";
    const selection = range();
    const box = selection[0] === selection[2] ? existingFilter() : null;
    const filter = { index: model.active, range: box || selection, clear, kind, col: targetColumn ?? Number(control("filter-column").value),
      value: targetColumn == null ? control("filter-" + source).value : selected()?.value || "" };
    if (clear ? !target.autoFilter : filter.range[0] === filter.range[2]) return;
    const before = { rows: target.rows, filters: target.filters, autoFilter: target.autoFilter };
    const apply = ({ rows, filters, autoFilter }) => {
      model.active = model.sheets.indexOf(target);
      Object.assign(target, { rows, filters, autoFilter });
    };
    try {
      const next = await calculateValues(revision, { filter });
      if (disposed || reading || sheet !== target || revision !== recalcId) return;
      change(
        () => apply(next),
        () => apply(before),
        { summary: clear ? "清除筛选 · " + target.name + "!" + before.autoFilter : summary("按列筛选", filter.range) }
      );
    } catch (err) {
      notify(err.message);
    }
  }
  control("apply-filter").onclick = () => filterRows(false);
  control("clear-filter").onclick = () => filterRows(true);
  control("filter-value").onkeydown = (e) => {
    if (e.key === "Enter" && !e.isComposing) filterRows(false);
  };
  function pivotFields() {
    const [a, b, d, e] = range(),
      count = e - b + 1;
    const id = [sheet.name, a, b, e, recalcId].join("|");
    control("make-pivot").disabled = reading || a === d || b === e || count > 256;
    const report = sheet.pivots?.length === 1;
    control("refresh-pivot").disabled = reading || !report;
    control("design-pivot").disabled = reading || (!report && control("make-pivot").disabled);
    control("pivot-slicer").disabled = reading || !report;
    control("pivot-slicer").setAttribute("aria-pressed", !!sheet.pivots?.[0]?.slicers?.length);
    if (control("pivot-row").dataset.range === id) return;
    const choices = control("filter-column"), selected = choices.value;
    choices.replaceChildren();
    for (let i = b; i <= e; i++) {
      const active = sheet.filters?.some(f => f.col === i);
      const title = cells.get(key(a,i))?.value || columnName(i);
      choices.add(new Option((active ? "✓ " : "") + title,String(i)));
    }
    if (selected && Number(selected) >= b && Number(selected) <= e) choices.value = selected;
    setFilterControls(true);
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
  async function pivot(refresh, design = false, sliceOnly = false) {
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
    if (!spec) return;
    const save = async draft => {
      if (disposed || reading || sheet !== current || revision !== recalcId) return;
      const report = await calculateValues(revision, { pivot: draft, title, refresh: refresh ? before : -1 });
      if (disposed || reading || sheet !== current || revision !== recalcId) return;
      delete report.id;
      for (const c of report.cells) delete c.id;
      if (refresh) {
        const previous = {cells: current.cells, pivots:current.pivots};
        const apply = ({ cells, pivots }) => {
          model.active = before;
          current.cells = cells;
          current.pivots = pivots;
        };
        change(() => apply(report), () => apply(previous), { structure:true,
          summary: (sliceOnly ? "切片器" : "刷新透视表") + " · " + title });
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
    };
    if (design) {
      const source = model.sheets.find(s => s.name === spec.source);
      if (!source) return notify("未找到透视表数据源");
      return pivotDialog(host,spec,source,control("pivot-function"),sliceOnly,save);
    }
    try { await save(spec); }
    catch (err) {
      notify("请检查透视表区域和字段。" + err.message);
    }
  }
  control("make-pivot").onclick = () => pivot(false);
  control("design-pivot").onclick = () => pivot(sheet.pivots?.length === 1,true);
  control("pivot-slicer").onclick = () => pivot(true,true,true);
  control("refresh-pivot").onclick = () => pivot(true);
  for (const axis of ["x", "y"])
    control("axis-" + axis).onchange = (e) => updateChart({ [axis + "Title"]: e.target.value });
  function changeSeries(option) {
    const chart = activeDrawing?.chart;
    if (!chart || reading) return;
    updateChart({series:chart.series.map((s,i) => i === chartSeries ? {...s, ...option(s)} : s)});
  }
  control("chart-series").onchange = event => { chartSeries = Number(event.target.value); position(); };
  control("chart-secondary").onclick = () => changeSeries(s => ({secondary:!s.secondary}));
  control("chart-trend").onchange = event => changeSeries(() => ({trendline:event.target.value}));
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
      out.push([index, clamp(px, 15, 546) * 0.75, false]);
      setList(
        "rows",
        out.sort((x, y) => x[0] - y[0])
      );
    }
  }
  function autoHeight(first,last) {
    const rows = sheet.rows || [];
    if (reading || !rows.some(([index,h]) => index >= first && index <= last && h > 0)) return;
    setList("rows", panelEdit("sheet",{action:"autoHeight",rows,first,last}));
  }
  function autoSize(column,index) {
    if (!column) return autoHeight(index,index);
    resize(true,index,fitColumn(sheet.cells,index,styleOf,gridValue,box));
  }
  control("auto-height").onclick = () => autoHeight(range()[0],range()[2]);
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
      rowAt(localY(event.clientY - at.top)),
      columnAt(localX(event.clientX - at.left)),
      extend,
      false
    );
  }
  function gridPoint(clientX, clientY) {
    if (reading || disposed || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const rect = grid.getBoundingClientRect();
    const x = clientX - rect.left, y = clientY - rect.top;
    if (x < left || y < top || x >= grid.clientWidth || y >= grid.clientHeight) return;
    return { x: localX(x), y: localY(y) };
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
    const r = rowAt(localY(event.clientY - rect.top));
    const c = columnAt(localX(event.clientX - rect.left));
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
  function selectHeader(header, preserve = false) {
    let lastRow = 0, lastCol = 0;
    for (const cell of sheet.cells) {
      lastRow = Math.max(lastRow, cell.row);
      lastCol = Math.max(lastCol, cell.col);
    }
    const [a,b,d,e] = range();
    if (header.classList.contains("corner")) {
      select(0, 0);
      select(lastRow, lastCol, true, false);
    } else if (header.dataset.column != null) {
      const index = Number(header.dataset.column);
      const keep = preserve && a === 0 && d >= lastRow && index >= b && index <= e;
      select(0, keep ? b : index, false, false);
      select(lastRow, keep ? e : index, true, false);
    } else {
      const index = Number(header.dataset.row);
      const keep = preserve && b === 0 && e >= lastCol && index >= a && index <= d;
      select(keep ? a : index, 0, false, false);
      select(keep ? d : index, lastCol, true, false);
    }
  }
  grid.onpointerdown = (e) => {
    if (e.button !== 0 || (e.ctrlKey && /Mac|iPhone|iPad/.test(navigator.platform))) return;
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
            rowAt(localY(e.clientY - rect.top)),
            columnAt(localX(e.clientX - rect.left)),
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
      selectHeader(header);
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
    if (ctrl && name === "a") {
      event.preventDefault();
      selectUsed();
      return;
    }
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
  function selectUsed() {
    let firstRow = Infinity, firstCol = Infinity, lastRow = 0, lastCol = 0;
    for (const cell of cells.values()) {
      firstRow = Math.min(firstRow, cell.row);
      firstCol = Math.min(firstCol, cell.col);
      lastRow = Math.max(lastRow, cell.row);
      lastCol = Math.max(lastCol, cell.col);
    }
    if (Number.isFinite(firstRow)) {
      select(lastRow, lastCol, false, false);
      select(firstRow, firstCol, true);
    } else select(0, 0);
    focus();
  }
  control("select-used").onclick = selectUsed;
  control("clear-cells").onclick = () => { editCells("clear", "清除内容"); focus(); };
  control("clear-fill").onclick = () => { setStyle({ background: "" }); focus(); };
  function copyText() {
    const values = forSelection((cell) => cell?.value || "");
    if (!values) return;
    const lines = [],
      width = Math.abs(col - startCol) + 1;
    for (let i = 0; i < values.length; i += width) lines.push(values.slice(i, i + width).join("\t"));
    return lines.join("\n");
  }
  grid.oncopy = grid.oncut = (e) => {
    if (activeDrawing || (reading && e.type === "cut")) return;
    const text = copyText();
    if (text == null || !e.clipboardData) return;
    e.preventDefault();
    e.clipboardData.setData("text/plain", text);
    if (e.type === "cut") editCells("clear", "剪切");
  };
  async function clipboard(action, read = copyText) {
    if (disposed || (reading && action !== "复制")) return;
    const owner = sheet, version = recalcId, at = cursor();
    await clipboardAction(action, {
      read, notify,
      valid: () => !reading && !disposed && !activeDrawing && owner === sheet &&
        version === recalcId && sameRange(at, cursor()),
      cut: () => editCells("clear", "剪切"),
      paste: text => pasteText(text, row, col),
    });
    if (!disposed) focus();
  }
  for (const button of toolbar.querySelectorAll("[data-clipboard]"))
    button.onclick = () => clipboard(button.dataset.clipboard);

  // Keep the menu bound to the cells or drawing that opened it, even if a
  // workbook edit arrives from another source while the menu is visible.
  function menu(event, entries) {
    const owner = sheet, version = recalcId, at = cursor(), drawing = activeDrawing;
    if (!reading) {
      entries.push(null);
      for (const [label, id] of [["撤销", "panel-undo"], ["重做", "panel-redo"]]) {
        const button = document.getElementById(id);
        if (button) entries.push(item(label, () => button.click(), !button.disabled));
      }
    }
    showContextMenu(event, entries.map(entry => entry && {
      ...entry,
      action: () => {
        if (disposed || owner !== sheet || version !== recalcId ||
            !sameRange(at, cursor()) || activeDrawing !== drawing) return;
        return entry.action();
      },
    }));
  }
  const item = (label, action, enabled = true) => ({ label, action, enabled });
  const tool = (label, id, enabled = true) =>
    item(label, () => control(id).click(), enabled && !control(id).disabled);
  const worksheetItem = (label, operation) => item(label, () => editWorksheet(operation),
    !!calculate && !toolbar.querySelector('[data-worksheet="' + operation + '"]').disabled);
  const used = () => item("选中数据区", selectUsed);
  function sheetTabMenu(event) {
    const entries = [used(), item("复制工作表名称", () => clipboard("复制", () => sheet.name))];
    if (!reading) entries.push(null,
      item("新建工作表", () => tabs.querySelector('[title="添加工作表"]').click()),
      item("重命名…", () => { tab("worksheet"); control("sheet-title").select(); }),
      worksheetItem("复制工作表", "duplicate"),
      worksheetItem("左移", "moveLeft"), worksheetItem("右移", "moveRight"),
      null, worksheetItem("删除工作表", "remove"));
    menu(event, entries);
  }
  function drawingMenu(event, drawing) {
    activeDrawing = drawing;
    position();
    const chart = drawing.chart, name = chart ? "图表" : "图片";
    const entries = [item("定位所在单元格", () => select(drawing.row, drawing.col))];
    if (chart?.title || (!chart && drawing.label))
      entries.push(item(chart ? "复制图表标题" : "复制图片名称",
        () => clipboard("复制", () => chart?.title || drawing.label)));
    if (!reading) {
      if (chart) {
        tab("design");
        entries.push(null,
          item("编辑图表标题…", () => control("chart-name").select()),
          tool(chart.legend ? "隐藏图例" : "显示图例", "chart-legend"),
          tool(chart.dataLabels ? "隐藏数据标签" : "显示数据标签", "chart-labels"));
      }
      entries.push(null, item("创建" + name + "副本", () => {
        const r = drawing.row + (drawing.row < 1048575 ? 1 : -1);
        const c = drawing.col + (drawing.col < 16383 ? 1 : -1);
        editDrawing({ ...drawing, row: r, col: c, offsetX: 0, offsetY: 0 }, "复制", true, [r,c,r,c]);
      }), tool("删除" + name, chart ? "delete-chart" : "delete-picture"));
    }
    menu(event, entries);
  }
  grid.oncontextmenu = event => {
    if (disposed || drag || dragging || picking) return;
    const art = event.target.closest("[data-drawing]");
    const header = event.target.closest(".grid-title");
    const cell = event.target.closest("[data-cell]");
    if (!art && !header && !cell) return;
    focus();
    if (art) return drawingMenu(event, sheet.drawings[Number(art.dataset.drawing)]);
    if (header) selectHeader(header, true);
    else {
      const [r,c] = parseCell(cell.dataset.cell);
      if (!inRange(r, c, range())) select(r, c, false, false);
      else if (activeDrawing) {
        activeDrawing = null;
        position();
      }
    }
    const [a,b,d,e] = range(), count = (d - a + 1) * (e - b + 1), small = count <= 50000;
    const entries = [];
    if (!reading) entries.push(item("剪切", () => clipboard("剪切"), small));
    entries.push(item("复制", () => clipboard("复制"), small));
    if (!reading) entries.push(item("粘贴", () => clipboard("粘贴")));
    entries.push(null, used());
    if (!reading) {
      entries.push(tool("清除内容", "clear-cells", small));
      if (header?.dataset.row != null) entries.push(null,
        worksheetItem("插入行", "insertRows"), worksheetItem("删除行", "deleteRows"),
        tool("自动行高", "auto-height"));
      else if (header?.dataset.column != null) entries.push(null,
        worksheetItem("插入列", "insertColumns"), worksheetItem("删除列", "deleteColumns"),
        tool("自动列宽", "auto-width"));
    }
    if (header) return menu(event, entries);
    if (!reading) {
      entries.push(null, item("设置数字格式…", () => { tab("num"); control("pattern").select(); }, small),
        tool("清除格式", "reset-style", small));
      const merged = !!box(row, col);
      if (merged || count > 1) entries.push(tool(merged ? "取消合并" : "合并单元格", "merge"));
    }
    if (count === 1) {
      const note = currentNote(), link = selected()?.hyperlink;
      if (!reading || note || link) entries.push(null);
      if (!reading || note) entries.push(item(reading ? "查看批注" : note ? "编辑批注…" : "新建批注…", openNote));
      if (note && !reading) entries.push(tool("删除批注", "delete-note"));
      if (!reading) entries.push(tool(link ? "编辑链接…" : "添加链接…", "sheet-link"));
      if (link) {
        entries.push(item("复制链接", () => clipboard("复制", () => link)));
        if (!reading) entries.push(tool("移除链接", "clear-link"));
      }
    }
    if (currentValidation()) entries.push(tool("验证条件…", "sheet-validation"));
    if (!reading && calculate) {
      const filter = existingFilter();
      if (a !== d || filter || sheet.autoFilter) entries.push(null);
      if (a !== d) entries.push(tool("首列升序", "ascending", small), tool("首列降序", "descending", small),
        item("按值筛选…", () => {
          tab("analysis");
          control("filter-column").value = String(b);
          setFilterControls(true);
          control("filter-kind").value = "value";
          setFilterControls();
          control("filter-value").select();
        }));
      if (filter && count === 1) {
        if (row > filter[0]) entries.push(item("按此值筛选", () => filterRows(false, false, col)));
        if (sheet.filters?.some(f => f.col === col))
          entries.push(item("清除本列筛选", () => filterRows(false, true, col)));
      }
      if (sheet.autoFilter) entries.push(tool("清除筛选", "clear-filter"));
      if (sheet.pivots?.length === 1) entries.push(null,
        tool("透视字段…", "design-pivot"), tool("切片器…", "pivot-slicer"), tool("刷新透视表", "refresh-pivot"));
    }
    menu(event, entries);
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
  control("sheet-picture").onclick = () => {
    const chooser = control("sheet-image-file");
    const owner = sheet, at = [row, col], revision = recalcId;
    chooser.value = "";
    chooser.onchange = () => {
      if (chooser.files[0] && owner === sheet && revision === recalcId)
        insertImage(chooser.files[0], at, () => [row, col], "插入");
    };
    chooser.click();
  };
  control("delete-picture").onclick = () => { if (activeDrawing?.image) editDrawing(null); };
  function dropImage(file, clientX, clientY) {
    showTarget(null);
    const target = () => dropCell(clientX, clientY);
    return insertImage(file, target(), target, "拖入");
  }
  async function insertImage(file, at, target, action) {
    const current = sheet, revision = recalcId;
    if (!at || reading || disposed) return false;
    try {
      const { src, width, height } = await readOfficeImage(file);
      if (disposed || current !== sheet || revision !== recalcId || !sameRange(at, target()))
        return false;
      const scale = Math.min(0.75, 360 / width, 240 / height);
      return editDrawing({
        row: at[0], col: at[1], label: file.name || "图片", image: src, inserted: true,
        width: width * scale, height: height * scale,
      }, action, true, [...at, ...at]);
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
    assistantSelection: () => ({
      range: regionLabel(range()),
      drawing: activeDrawing ? sheet.drawings.indexOf(activeDrawing) + 1 : 0,
    }),
    get drafting() { return formula.value !== currentText() && document.activeElement === formula || !!picking; },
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
