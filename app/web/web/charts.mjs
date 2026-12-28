import { panelEdit } from "./panel-engine.mjs";
import { columnName, parseCell } from "./calculate.mjs";
export const chartKinds = [
  ["column", "柱形图"],
  ["bar", "条形图"],
  ["line", "折线图"],
  ["area", "面积图"],
  ["pie", "饼图"],
  ["doughnut", "圆环图"],
  ["scatter", "散点图"],
  ["radar", "雷达图"],
  ["combo", "组合图"],
];
export const key = (r, c) => r * 16384 + c;
export const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 6 });
export const color = (value) => (/^[0-9a-f]{6}$/i.test(value || "") ? "#" + value : "");

export function bindChart(sheet, range, cells, kind) {
  const [a, b, d, e] = range;
  const first = b < e && (kind === "scatter" || cells.get(key(d, b))?.kind !== "number") ? b + 1 : b;
  if (kind === "combo" && e - first < 1) throw Error("组合图至少需要两列数值");
  if (kind === "scatter" && e === b) throw Error("散点图需选择 X 和 Y 两列数值");
  const start = a < d && cells.get(key(a, first))?.kind !== "number" ? a + 1 : a;
  const width = e - first + 1;
  if ((d - start + 1) * width > 50000 || width > 255)
    throw Error("请缩小选区，最多支持 50,000 个数据点和 255 个系列");
  if (
    !sheet.cells.some(
      (c) => c.row >= start && c.row <= d && c.col >= first && c.col <= e && c.kind === "number"
    )
  )
    throw Error("请先选择含数值的区域");
  const prefix = "'" + sheet.name.replaceAll("'", "''") + "'!";
  const abs = (r, c) => "$" + columnName(c) + "$" + (r + 1);
  const ref = (c) => prefix + abs(start, c) + ":" + abs(d, c);
  const pie = kind === "pie" || kind === "doughnut";
  const series = Array.from({ length: pie ? 1 : width }, (_, i) => ({
    name: "系列 " + (i + 1),
    nameRef: start > a ? prefix + abs(a, i + first) : "",
    valueRef: ref(i + first),
    labelRef: first > b ? ref(b) : "",
  }));
  return {
    kind,
    series,
    title: (width === 1 && start > a && cells.get(key(a, first))?.value) || "图表标题",
    legend: pie || width > 1,
  };
}
function chartValues(lookup, series) {
  function read(reference, previous = [], numeric = false) {
    if (!reference || reference.includes("[")) return previous;
    const split = reference.lastIndexOf("!");
    const title = split < 0 ? "" : reference.slice(0, split).replace(/^'|'$/g, "").replaceAll("''", "'");
    const [a, b = a] = reference
      .slice(split + 1)
      .split(":")
      .map(parseCell);
    if (!a || !b || b[0] < a[0] || b[1] < a[1] || (b[0] > a[0] && b[1] > a[1])) return previous;
    const cells = lookup(title);
    if (!cells) return previous;
    const count = Math.min(100000, 1 + b[0] - a[0] + b[1] - a[1]);
    return Array.from({ length: count }, (_, i) => {
      const v = cells.get(key(a[0] + (a[0] === b[0] ? 0 : i), a[1] + (a[1] === b[1] ? 0 : i)));
      return numeric && v?.kind !== "number" ? "" : v?.value || "";
    });
  }
  return {
    color: color(series.color),
    name: read(series.nameRef, [series.name])[0],
    labels: read(series.labelRef, series.labels),
    values: read(series.valueRef, series.values, true).map((v) =>
      v !== "" && Number.isFinite(+v) ? +v : null
    ),
  };
}

const palette = ["#2373B5", "#F1964F", "#119781", "#8158AC", "#D4556A", "#EBB739", "#346B88", "#90A951"];
export function chartSvg(chart, lookup, width, height) {
  const w = Math.max(220, width),
    h = Math.max(155, height);
  function element(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (text != null) node.textContent = text;
    return node;
  }
  const svg = element("svg", {
    viewBox: [0, 0, w, h].join(" "),
    role: "img",
    "aria-label": chart.title || "图表",
  });
  const add = (...args) => {
    const node = element(...args);
    svg.append(node);
    return node;
  };
  const label = (x, y, value, attrs = {}) =>
    add("text", { x, y, fill: "#526474", "text-anchor": "middle", "font-size": 11, ...attrs }, value);
  const clip = (s, max) =>
    Array.from(s || "").length <= max
      ? s
      : Array.from(s)
          .slice(0, max - 1)
          .join("") + "…";
  const data = chart.series.map((s) => chartValues(lookup, s));
  if (!data.length) return svg;
  const { kind } = chart,
    pie = kind === "pie" || kind === "doughnut",
    bar = kind === "bar";
  const first = data[0],
    category = (i) => first.labels[i] || String(i + 1);
  const tone = (i) => palette[i % palette.length];
  const dual = !pie && kind !== "radar" && chart.series.some(s => s.secondary);
  const top = chart.title ? 44 : dual && bar ? 28 : 16,
    bottom = h - (chart.legend ? 56 : 32) - (chart.xTitle ? 14 : 0),
    left = (bar ? 84 : 62) + (chart.yTitle ? 12 : 0),
    right = w - (dual && !bar ? 60 : 18);
  if (chart.xTitle) label((left + right) / 2, bottom + 30, clip(chart.xTitle, 32), { "font-weight": 600 });
  if (chart.yTitle)
    label(13, (top + bottom) / 2, clip(chart.yTitle, 20), {
      transform: "rotate(-90 13 " + (top + bottom) / 2 + ")",
      "font-weight": 600,
    });
  const count = data.reduce((n, s) => Math.max(n, s.values.length), 0);
  if (chart.title)
    label(w / 2, 25, clip(chart.title, Math.floor(w / 14)), {
      "font-size": 15,
      "font-weight": "600",
      fill: "#233945",
    });
  if (chart.legend) {
    const n = Math.min(Math.max(1, Math.floor(w / 68)), pie ? first.values.length : data.length);
    const step = w / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step,
        text = clip(pie ? category(i) : data[i].name, Math.floor((step - 14) / 11)) || "";
      add("rect", {
        x: x - 10 - [...text].length * 5.5,
        y: h - 21,
        width: 8,
        height: 8,
        rx: 2,
        fill: pie ? tone(i) : data[i].color || tone(i),
      });
      label(x + 6, h - 13, text);
    }
  }
  if (!count) return svg;
  if (pie) {
    const values = first.values.slice(0, 1000).map(Math.abs),
      total = values.reduce((a, b) => a + b, 0);
    const x = w / 2,
      y = (bottom + top + 12) / 2,
      r = Math.min(w - 24, bottom - top + 14) / 2;
    let start = -Math.PI / 2;
    values.forEach((v, i) => {
      if (!v || !total) return;
      const a = start,
        b = (start += Math.min(2 * Math.PI - 0.00001, (v / total) * Math.PI * 2)),
        large = Number(b - a > Math.PI);
      const pt = (t) => [x + r * Math.cos(t), y + r * Math.sin(t)].join(" ");
      const node = add("path", {
        d: "M " + x + " " + y + " L " + pt(a) + " A " + r + " " + r + " 0 " + large + " 1 " + pt(b) + " Z",
        stroke: "white",
        "stroke-width": 1.4,
        fill: tone(i),
      });
      node.append(
        element(
          "title",
          {},
          category(i) + " · " + number.format(v) + " (" + ((v / total) * 100).toFixed(1) + "%)"
        )
      );
    });
    if (kind === "doughnut") add("circle", { cx: x, cy: y, r: r * 0.52, fill: "white" });
    return svg;
  }
  let min = 0,
    max = 0;
  for (const s of data)
    for (const v of s.values) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
  if (kind === "radar" && count) {
    const cx = w / 2,
      cy = (top + bottom) / 2,
      radius = Math.max(2, Math.min(right - left, bottom - top) / 2 - 8);
    const point = (i, t) => [
      cx + radius * t * Math.sin((i * 2 * Math.PI) / count),
      cy - radius * t * Math.cos((i * 2 * Math.PI) / count),
    ];
    const line = (attrs) => add("polygon", attrs);
    const indices = Array.from({ length: Math.min(count, 512) }, (_, i) =>
      Math.floor((i * count) / Math.min(count, 512))
    );
    for (const t of [0.25, 0.5, 0.75, 1])
      line({ points: indices.map((i) => point(i, t).join(",")).join(" "), fill: "none", stroke: "#d6e2ea" });
    for (const i of indices)
      if (i % Math.ceil(count / 12) === 0) {
        const [x, y] = point(i, 1);
        add("line", { x1: cx, y1: cy, x2: x, y2: y, stroke: "#d6e2ea" });
        label(...point(i, 1.2), clip(category(i), 7));
      }
    data.forEach((s, j) => {
      const pts = indices.map((i) => point(i, ((s.values[i] || 0) - min) / (max - min || 1)));
      line({
        points: pts.map((p) => p.join(",")).join(" "),
        fill: s.color || tone(j),
        "fill-opacity": 0.11,
        stroke: s.color || tone(j),
        "stroke-width": 2,
      });
      if (chart.dataLabels && count < 20)
        pts.forEach(([x, y], i) => label(x, y - 5, number.format(s.values[i])));
    });
    return svg;
  }
  const stacked = chart.grouping === "stacked" && (bar || kind === "column");
  const posTotals = new Map(),
    negTotals = new Map();
  const posSecondary = new Map(), negSecondary = new Map();
  const scatter = kind === "scatter";
  const xValue = (s, i) => (Number.isFinite(Number(s.labels[i])) ? Number(s.labels[i]) : i + 1);
  let xMin = Infinity,
    xMax = -Infinity;
  if (scatter)
    for (const s of data)
      for (let i = 0; i < s.values.length; i++) {
        const v = xValue(s, i);
        xMin = Math.min(v, xMin);
        xMax = Math.max(v, xMax);
      }
  const plot = panelEdit("sheet", { action:"chartPlot", kind, grouping:chart.grouping,
    series:data.map((s,i) => ({
      ...chart.series[i], labels:s.labels.map(String), values:s.values.map(v => v === null ? "" : String(v))
    }))
  });
  const [lo,hi,step] = plot.primary;
  const scaleFor = ([low,high]) => {
    const scale = (bar ? right - left : bottom - top) / (high - low);
    return { ratio:scale, zero:bar ? left - low * scale : top + high * scale };
  };
  const main = scaleFor(plot.primary), secondary = scaleFor(plot.secondary);
  const {ratio, zero} = main;
  if (dual) {
    const [low,high,tick] = plot.secondary;
    add("line", {x1:bar ? left : right, x2:right, y1:top, y2:bar ? top : bottom,
      stroke:"#657796","data-axis":"secondary"});
    for (let i=0; i<=6; ++i) {
      const v = low + tick*i;
      if (v > high + tick*.01) break;
      const pos = secondary.zero + (bar ? v : -v)*secondary.ratio;
      label(bar ? pos : right+5, bar ? top-5 : pos+4, number.format(v), {"text-anchor":bar?"middle":"start"});
    }
  }
  const dx = (bar ? bottom - top : right - left) / count,
    widthPerSeries =
      (dx * 0.68) / (stacked ? 1 : kind === "combo" ? Math.max(1, data.length - 1) : data.length);
  for (let i = 0; i <= 6; i++) {
    const v = lo + step * i;
    if (v > hi + 0.01 * step) break;
    const pos = bar ? zero + v * ratio : zero - v * ratio;
    add("line", {
      ...(bar ? { x1: pos, x2: pos, y1: top, y2: bottom } : { x1: left, x2: right, y1: pos, y2: pos }),
      stroke: Math.abs(v) < step * 0.001 ? "#a4b1bf" : "#e6edf0",
    });
    label(
      bar ? pos : left - 8,
      bar ? bottom + 16 : pos + 4,
      Math.abs(v) >= 1000000 ? v.toExponential(1) : number.format(v),
      { "text-anchor": bar ? "middle" : "end" }
    );
  }
  const stride = Math.max(1, Math.ceil((bar ? 18 : 56) / dx));
  if (scatter)
    for (let i = 0; i <= 4; i++)
      label(left + ((right - left) * i) / 4, bottom + 18, number.format(xMin + ((xMax - xMin) * i) / 4));
  for (let i = 0; !scatter && i < count; i += stride) {
    const u = (i + 0.5) * dx;
    label(
      bar ? left - 8 : left + u,
      bar ? top + u + 4 : bottom + 18,
      clip(category(i), bar ? 6 : Math.floor((stride * dx) / 11)),
      { "text-anchor": bar ? "end" : "middle" }
    );
  }
  data.forEach((s, j) => {
    const second = chart.series[j].secondary;
    const {ratio,zero} = second ? secondary : main;
    const fill = s.color || tone(j),
      area = kind === "area",
      curve = area || kind === "line" || scatter || (kind === "combo" && j === data.length - 1);
    let points = [];
    function flush() {
      if (!points.length) return;
      if (area) points = [[points[0][0], zero], ...points, [points.at(-1)[0], zero]];
      add(area ? "polygon" : "polyline", {
        points: points.map((p) => p.join(",")).join(" "),
        fill: area ? fill : "none",
        "fill-opacity": 0.64,
        stroke: fill,
        "stroke-width": 2.2,
      });
      points = [];
    }
    for (let i = 0; i < s.values.length; i += Math.ceil(count / 1500)) {
      const v = s.values[i];
      if (v === null) {
        flush();
        continue;
      }
      const amount = ratio * v,
        offset = (i + 0.16) * dx + widthPerSeries * (stacked ? 0 : j);
      const bucket = second ? (v >= 0 ? posSecondary : negSecondary) : v >= 0 ? posTotals : negTotals;
      const base = stacked ? bucket.get(i) || 0 : 0;
      if (stacked) bucket.set(i, base + amount);
      const axis = zero + (bar ? base : -base);
      let node;
      if (curve) {
        const x = scatter
            ? left + ((right - left) * (xValue(s, i) - xMin)) / (xMax - xMin || 1)
            : left + (i + 0.5) * dx,
          y = zero - amount;
        points.push([x, y]);
        if (chart.dataLabels && count <= 45) label(x, y - 6, number.format(v));
        if (count <= 60 || scatter) node = add("circle", { cx: x, cy: y, r: 3, fill });
      } else {
        const side = Math.max(1, widthPerSeries - 1);
        if (chart.dataLabels && count <= 45)
          label(
            bar ? axis + amount + (v >= 0 ? 12 : -12) : left + offset + side / 2,
            bar ? top + offset + side / 2 + 4 : axis - amount + (v >= 0 ? -4 : 12),
            number.format(v)
          );
        node = add("rect", {
          ...(bar
            ? { x: axis + Math.min(0, amount), y: top + offset, width: Math.abs(amount), height: side }
            : { x: left + offset, y: axis - Math.max(0, amount), width: side, height: Math.abs(amount) }),
          fill,
          rx: 1,
        });
      }
      node?.append(element("title", {}, [s.name, category(i), number.format(v)].join(" · ")));
    }
    flush();
  });
  plot.trends.forEach((points,j) => {
    if (points.length < 2 || stacked) return;
    const {ratio,zero} = chart.series[j].secondary ? secondary : main;
    const coords = points.map(([x,y]) => {
      const u = scatter ? (x-xMin)/(xMax-xMin || 1)*(right-left) : (x-.5)*dx;
      return bar ? [zero+y*ratio,top+u] : [left+u,zero-y*ratio];
    });
    const group = add("svg", {x:left, y:top, width:right-left, height:bottom-top, overflow:"hidden"});
    group.append(element("polyline", { points:coords.map(([x,y]) => (x-left)+","+(y-top)).join(" "),
      fill:"none", stroke:data[j].color || tone(j), "stroke-width":2, "stroke-dasharray":"5 3",
      "data-trend":chart.series[j].trendline }));
  });
  return svg;
}
