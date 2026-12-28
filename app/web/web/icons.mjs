import shapes from "./glyphs.mjs";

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
  // The visible caption may change with the current file type and format.
  if (!button.hasAttribute("aria-label") && button.title) button.setAttribute("aria-label", button.title);
}
