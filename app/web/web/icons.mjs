const shapes = {
  arrow: "M5 12h14m-6-6 6 6-6 6",
  keyboard: "M2 5h20v14H2zM6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8",
  upload: "M4 15v5h16v-5M12 16V3m-6 6 6-6 6 6",
  slide: "M3 4h18v13H3zM12 17v4m-4 0h8M7 8h10M7 12h5",
  folder: "M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8z",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  menu: "M3 6h18M3 12h18M3 18h18",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6",
  plus: "M5 12h14M12 5v14", minus: "M5 12h14",
  close: "M6 6l12 12M6 18 18 6",
  doc: "M5 3h9l5 5v13H5zM14 3v6h5M9 13h6m-6 4h5",
  save: "M4 3h12l4 4v14H4zM8 3v6h7V3m-7 18v-8h8v8",
  image: "M3 4h18v16H3zM3 18l5-6 4 4 4-5 5 6M15 8a1 1 0 1 0 .01 0",
  info: "M21 12a9 9 0 1 1-18 0a9 9 0 1 1 18 0M12 16v-5M12 7.5v.1",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6",
  side: "M3 4h18v16H3zM9 4v16",
  lock: "M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3",
  fit: "M3 4v16M21 4v16M6 12h12m-9-3-3 3 3 3m6 0 3-3-3-3",
  撤销: "M9 5 4 10l5 5M4 10h9q7 0 7 8", 重做: "M15 5l5 5-5 5m5-5h-9q-7 0-7 8",
  居左: "M3 5h18M3 10h12M3 15h18M3 20h12",
  居中: "M3 5h18M6 10h12M3 15h18M6 20h12",
  居右: "M3 5h18M9 10h12M3 15h18M9 20h12",
  两端: "M3 5h18M3 10h18M3 15h18M3 20h18",
  项目符号: "M9 6h12M9 12h12M9 18h12M3 6h1M3 12h1M3 18h1",
  编号: "M9 7h12M9 17h12M3 5l2-1v5M3 15q1-3 3-1t-3 5h4",
  行距: "M11 6h10M11 12h10M11 18h10M5 4v16M2 7l3-3 3 3M2 17l3 3 3-3",
  组件: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6m-3-3h6",
  表格: "M3 4h18v16H3zM3 9h18M3 15h18M9 4v16M15 4v16",
  公式: "M19 6V4H5l8 8-8 8h14v-2",
  批注: "M3 4h18v13H10l-5 4v-4H3zM8 9h8m-8 4h5",
  单栏: "M4 4h16v16H4zM8 9h8m-8 5h8", 双栏: "M3 4h18v16H3zM12 4v16M6 9h3m6 0h3M6 14h3m6 0h3",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(svg.namespaceURI, "path");
  for (const [key, value] of Object.entries({ d: shapes[name], fill: "none", stroke: "currentColor",
    "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" })) path.setAttribute(key, value);
  svg.append(path);
  return svg;
}
export function decorate(button, name = button.dataset.icon) {
  if (shapes[name]) {
    if (!button.textContent.trim()) button.classList.add("icon-only");
    button.prepend(icon(name));
  }
  if (!button.getAttribute("aria-label")) button.setAttribute("aria-label", button.title || button.textContent);
}
