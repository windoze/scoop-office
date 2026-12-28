import { officeImageBlob } from "./drop-image.mjs";

async function readImage(file) {
  const blob = await officeImageBlob(file);
  return new Uint8Array(await blob.arrayBuffer());
}

// Query the worker that produced the visible bitmap. A drop is replayed in
// every worker using only the resolved UTF-8 offset and the source selection.
export function createWordDrops({ paper, state, bitmap, session, enabled, commit, notify }) {
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);
  const marker = document.createElement("div");
  marker.className = "drop-caret";
  marker.setAttribute("aria-hidden", "true");
  let press, queued, pending = false, ticket = 0;

  function target(x, y) {
    if (!enabled()) return;
    const sheet = document.elementFromPoint(x, y)?.closest("#paper>.sheet");
    if (!sheet) return;
    const page = Number(sheet.dataset.page), raster = bitmap(page), owner = state();
    if (!raster?.ready || raster.generation !== owner.generation) return;
    const bounds = sheet.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    return { owner, page, sheet, exact: raster.exact,
      x: (x - bounds.left) * owner.width / bounds.width,
      y: (y - bounds.top) * owner.height / bounds.height };
  }

  const locate = at => session.dropPosition(at.page, at.x, at.y, at.owner.generation, at.exact);
  const current = at => enabled() && at.owner === state() && at.sheet.isConnected;
  function allowed(at, result, action) {
    if (!current(at) || !result.caret || result.source === undefined) return false;
    if (action !== "move" && action !== "copy") return true;
    const [anchor, , cursor] = at.owner.position, offset = Number(result.source);
    const left = Math.min(anchor, cursor), right = Math.max(anchor, cursor);
    return offset < left || offset > right || (action === "copy" && (offset === left || offset === right));
  }
  function clear() {
    ticket++;
    queued = null;
    marker.remove();
  }
  // Keep at most one raster hit in flight. A late reply cannot repaint a
  // marker after release, cancellation, or a move out of the document.
  async function preview(at, action) {
    queued = { at, action, id: ++ticket };
    if (pending) return;
    pending = true;
    try {
      while (queued) {
        const { at, action, id } = queued;
        queued = null;
        const result = await locate(at).catch(() => null);
        if (id !== ticket) continue;
        marker.remove();
        if (!result || !allowed(at, result, action)) {
          if (press?.moving) paper.dataset.dragSelection = "invalid";
          continue;
        }
        const box = result.caret;
        marker.style.left = 100 * box.x / at.owner.width + "%";
        marker.style.top = 100 * box.y / at.owner.height + "%";
        marker.style.height = 100 * box.h / at.owner.height + "%";
        paper.querySelector('.sheet[data-page="' + box.page + '"]')?.append(marker);
      }
    } finally { pending = false; }
  }
  async function drop(at, action, data = "") {
    clear();
    if (!at) return false;
    const [result, payload] = await Promise.all([locate(at), action === "image" ? readImage(data) : data]);
    if (!allowed(at, result, action)) return false;
    const [anchor, , cursor] = at.owner.position;
    return commit(action, [Number(result.source), at.owner.generation, anchor, cursor],
      payload, () => current(at));
  }
  const operation = event => (mac ? event.altKey : event.ctrlKey) ? "copy" : "move";
  function cancel() {
    press = null;
    delete paper.dataset.dragSelection;
    clear();
  }
  return {
    hover(x, y) {
      const at = target(x, y);
      if (at) preview(at, "text");
      else clear();
      return !!at;
    },
    clear,
    dropText: (text, x, y) => drop(target(x, y), "text", text),
    dropImage: (file, x, y) => drop(target(x, y), "image", file),
    begin(event) {
      cancel();
      if (event.pointerType === "touch" || event.shiftKey) return false;
      const at = target(event.clientX, event.clientY);
      if (!at || !at.owner.boxes.some(box => box.page === at.page &&
          at.x >= box.x && at.x < box.x + box.w && at.y >= box.y && at.y < box.y + box.h)) return false;
      press = { owner: at.owner, x: event.clientX, y: event.clientY, moving: false };
      return true;
    },
    move(event) {
      if (!press) return false;
      const x = event.clientX, y = event.clientY;
      if (!press.moving && Math.max(Math.abs(x - press.x), Math.abs(y - press.y)) < 4) return true;
      press.moving = true;
      const at = target(x, y);
      if (!at || at.owner !== press.owner) {
        paper.dataset.dragSelection = "invalid";
        clear();
        return true;
      }
      const action = operation(event);
      paper.dataset.dragSelection = action;
      preview(at, action);
      return true;
    },
    release(event, click) {
      const source = press;
      cancel();
      if (!source || state() !== source.owner || !enabled()) return;
      if (!source.moving) return click();
      drop(target(event.clientX, event.clientY), operation(event)).catch(error => notify(error.message));
    },
    cancel
  };
}
