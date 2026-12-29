import { commandHint } from "./shortcuts.mjs";

let openMenu;

export function closeContextMenu(restore = true) {
  openMenu?.(restore);
}

// Only scrolling the original target or its ancestors moves the menu anchor.
// The hidden input, for example, can scroll as the browser moves its caret.
export function watchMenuScroll(path, dismiss, signal) {
  document.addEventListener("scroll", event => {
    if (path.includes(event.target)) dismiss();
  }, {capture:true, signal});
}

// Item actions belong to the editor that supplied them. A menu never forwards
// an event or an item index to whichever document happens to be active later.
export function showContextMenu(event, entries, path = event.composedPath()) {
  const items = entries.filter(item => item?.label);
  if (!items.length) return false;
  event.preventDefault();
  event.stopPropagation();
  closeContextMenu();
  const previous = document.activeElement;
  const menu = document.createElement("div");
  menu.className = "office-context-menu";
  menu.setAttribute("role","menu");
  menu.setAttribute("aria-label","快捷菜单");
  menu.tabIndex = -1;
  const life = new AbortController();
  const signal = life.signal;
  const choices = [];
  function close(restore = true) {
    if (signal.aborted) return;
    life.abort();
    openMenu = undefined;
    menu.remove();
    if (restore && previous?.isConnected) previous.focus({preventScroll:true});
  }
  let divider = false;
  for (const item of entries) {
    if (!item?.label) { divider = !!menu.childElementCount; continue; }
    if (divider) {
      const line = document.createElement("hr");
      line.setAttribute("role","separator");
      menu.append(line);
      divider = false;
    }
    const button = document.createElement("button");
    button.type = "button";
    button.tabIndex = -1;
    button.setAttribute("role","menuitem");
    button.setAttribute("aria-label",item.label);
    button.textContent = item.label;
    button.disabled = item.enabled === false || typeof item.action !== "function";
    const keys = commandHint(button, item.command || item.label, item.label, document.body.dataset.family);
    if (keys) {
      const hint = document.createElement("kbd");
      hint.setAttribute("aria-hidden","true");
      hint.textContent = keys;
      button.append(hint);
    }
    button.onclick = () => {
      if (!button.disabled && !signal.aborted) {
        close();
        item.action();
      }
    };
    if (!button.disabled) choices.push(button);
    menu.append(button);
  }
  openMenu = close;
  const target = event.target.closest?.("dialog[open]") || document.body;
  if (menu.showPopover) menu.popover = "manual";
  target.append(menu);
  menu.showPopover?.();
  const rect = menu.getBoundingClientRect();
  const x = event.clientX, y = event.clientY;
  menu.style.left = Math.max(5, Math.min(x, innerWidth - rect.width - 5)) + "px";
  menu.style.top = Math.max(5, Math.min(y, innerHeight - rect.height - 5)) + "px";
  const outside = e => { if (!menu.contains(e.target)) close(false); };
  for (const event of ["pointerdown","focusin"])
    document.addEventListener(event, outside, {capture:true, signal});
  watchMenuScroll(path, () => close(false), signal);
  for (const event of ["resize","blur"])
    window.addEventListener(event, () => close(false), {signal});
  menu.oncontextmenu = e => { e.preventDefault(); e.stopPropagation(); };
  window.addEventListener("keydown", e => {
    if (e.isComposing) return;
    const key = e.key;
    if (key === "Tab" || key === "Escape") {
      e.preventDefault(); e.stopPropagation(); close(); return;
    }
    if (!["ArrowUp","ArrowDown","Home","End","Enter"," "].includes(key)) {
      if (e.ctrlKey || e.metaKey || e.altKey) close();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (!choices.length) return;
    const i = choices.indexOf(document.activeElement);
    if (key === "Enter" || key === " ") {
      if (i >= 0) choices[i].click();
      return;
    }
    const next = key === "Home" ? 0 : key === "End" ? choices.length-1 :
      key === "ArrowUp" ? (i <= 0 ? choices.length-1 : i-1) : (i+1) % choices.length;
    choices[next].focus({preventScroll:true});
    choices[next].scrollIntoView({block:"nearest"});
  }, {capture:true, signal});
  menu.focus({preventScroll:true});
  return true;
}
