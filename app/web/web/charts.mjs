import { columnName, parseCell } from "./calculate.mjs";
export const chartKinds = [
  ["column", "柱形图"],
  ["bar", "条形图"],
  ["line", "折线图"],
  ["area", "面积图"],
  ["pie", "饼图"],
  ["doughnut", "圆环图"],
];
export const key = (r, c) => r * 16384 + c;
export const number = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 6 });
export const color = (value) => (/^[0-9a-f]{6}$/i.test(value || "") ? "#" + value : "");

export function bindChart(sheet, range, cells, kind) {
  const [a, b, d, e] = range;
  const first = b < e && cells.get(key(d, b))?.kind !== "number" ? b + 1 : b;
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
  const top = chart.title ? 44 : 16,
    bottom = h - (chart.legend ? 56 : 32),
    left = bar ? 84 : 62,
    right = w - 18;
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
  const rough = (max - min || 1) / 4,
    unit = 10 ** Math.floor(Math.log10(rough)),
    step = Math.ceil(rough / unit) * unit;
  if (!Number.isFinite(step) || step <= 0) return svg;
  const lo = Math.floor(min / step) * step,
    hi = Math.ceil((max === min ? 1 : max) / step) * step;
  const ratio = (bar ? right - left : bottom - top) / (hi - lo),
    zero = bar ? left - lo * ratio : top + hi * ratio;
  const dx = (bar ? bottom - top : right - left) / count,
    widthPerSeries = (dx * 0.68) / data.length;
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
  for (let i = 0; i < count; i += stride) {
    const u = (i + 0.5) * dx;
    label(
      bar ? left - 8 : left + u,
      bar ? top + u + 4 : bottom + 18,
      clip(category(i), bar ? 6 : Math.floor((stride * dx) / 11)),
      { "text-anchor": bar ? "end" : "middle" }
    );
  }
  data.forEach((s, j) => {
    const fill = s.color || tone(j),
      area = kind === "area",
      curve = area || kind === "line";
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
        offset = (i + 0.16) * dx + widthPerSeries * j;
      let node;
      if (curve) {
        const x = left + (i + 0.5) * dx,
          y = zero - amount;
        points.push([x, y]);
        if (count <= 60) node = add("circle", { cx: x, cy: y, r: 3, fill });
      } else {
        const side = Math.max(1, widthPerSeries - 1);
        node = add("rect", {
          ...(bar
            ? { x: zero + Math.min(0, amount), y: top + offset, width: Math.abs(amount), height: side }
            : { x: left + offset, y: zero - Math.max(0, amount), width: side, height: Math.abs(amount) }),
          fill,
          rx: 1,
        });
      }
      node?.append(element("title", {}, [s.name, category(i), number.format(v)].join(" · ")));
    }
    flush();
  });
  return svg;
}
