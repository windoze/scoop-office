import { panelEdit } from "./panel-engine.mjs";

// Presentation state belongs to the view. Replaying and leaving do not dirty a deck.
export function timeline(page) {
  const cues = panelEdit("presentation", {
    action: "timeline", model: { slides: [{ animations: page.animations, shapes: [] }] }
  });
  return cues.map((cue, i) => ({ ...page.animations[i], ...cue }));
}

export function player(frame, canvas, current, advance) {
  let timer,
    animations = [],
    previous,
    group = 0,
    last = 0,
    deadline = 0,
    remaining = 0,
    paused = false;
  function cancel() {
    clearTimeout(timer);
    deadline = remaining = 0;
    paused = false;
    for (const anim of animations) anim.cancel();
    animations = [];
    previous?.remove();
    previous = undefined;
  }
  function animate(node, keyframes, duration, delay = 0) {
    const anim = node.animate(keyframes, {
      duration: Math.min(600000, Math.max(1, duration)),
      delay,
      fill: "both",
      easing: "ease-out",
    });
    animations.push(anim);
    return anim;
  }
  function draw(old, settled = false) {
    cancel();
    const page = current(),
      t = page.transition;
    const plan = timeline(page);
    last = plan.at(-1)?.group ?? 0;
    group = Math.min(group, last);
    const duration = group === 0 && !settled && !["none", "cut"].includes(t.effect) ? t.duration : 0;
    if (duration > 0) {
      const dir = t.direction;
      const x = dir === "l" ? 100 : dir === "r" ? -100 : 0,
        y = dir === "u" ? 100 : dir === "d" ? -100 : 0;
      if (old) {
        previous = old;
        frame.prepend(old);
        Object.assign(old.style, { position: "absolute", inset: 0, pointerEvents: "none" });
        if (t.effect === "push")
          animate(old, [{ translate: "0 0" }, { translate: -x + "% " + -y + "%" }], duration);
      }
      const from =
        t.effect === "wipe"
          ? {
              clipPath: {
                l: "inset(0 0 0 100%)",
                r: "inset(0 100% 0 0)",
                u: "inset(100% 0 0 0)",
                d: "inset(0 0 100% 0)",
              }[dir],
            }
          : ["cover", "push"].includes(t.effect)
            ? { translate: x + "% " + y + "%" }
            : { opacity: 0 };
      const a = animate(canvas, [from, { opacity: 1, clipPath: "inset(0)", translate: "0 0" }], duration);
      a.onfinish = () => old?.remove();
    }
    let wait = duration;
    for (const [i, item] of page.shapes.entries()) {
      const node = canvas.children[i];
      if (!node) continue;
      const effects = plan.filter((f) => f.target === item.uid);
      let visible = !effects.length || effects[0].exit;
      for (const f of effects) {
        if (f.group < group || (settled && f.group === group)) {
          visible = !f.exit;
          continue;
        }
        if (f.group !== group) continue;
        const delay = duration + f.start;
        wait = Math.max(wait, duration + f.end);
        const hide = {
          appear: { opacity: 0 },
          fade: { opacity: 0 },
          zoom: { scale: "0" },
          fly: { translate: -item.x - item.width + "px 0" },
          wipe: { clipPath: "inset(0 100% 0 0)" },
        }[f.effect] ?? { opacity: 0 };
        const normal = { opacity: 1, scale: "1", translate: "0px 0", clipPath: "inset(0)" };
        const hidden = { ...normal, ...hide };
        const first = f.exit ? normal : hidden,
          second = f.exit ? hidden : normal;
        const a = animate(
          node,
          [
            { ...first, visibility: "visible" },
            { ...second, visibility: f.exit ? "hidden" : "visible" },
          ],
          f.effect === "appear" ? 1 : f.duration,
          delay
        );
        a.effect.updateTiming({ fill: "forwards" });
      }
      node.style.visibility = visible ? "visible" : "hidden";
    }
    if (group === last && t.advance >= 0) {
      const ms = wait + Math.max(1, t.advance);
      deadline = performance.now() + ms;
      timer = setTimeout(advance, ms);
    }
  }
  return {
    pause(enabled) {
      if (enabled === paused) return;
      paused = enabled;
      for (const item of animations) if (item.playState !== "finished") enabled ? item.pause() : item.play();
      if (enabled) {
        clearTimeout(timer);
        if (deadline) remaining = Math.max(1, deadline - performance.now());
      } else if (remaining) {
        deadline = performance.now() + remaining;
        timer = setTimeout(advance, remaining);
      }
    },
    cancel,
    enter(old) {
      group = 0;
      draw(old);
    },
    update() {
      const resumePaused = paused;
      draw(null, true);
      if (resumePaused) this.pause(true);
    },
    get clickable() {
      return group < last || current().transition.click;
    },
    step(dir) {
      if (group + dir < 0 || group + dir > last) return false;
      group += dir;
      draw(null, dir < 0);
      return true;
    },
  };
}
