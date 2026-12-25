export default async page => {
  const cases = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const check = (condition, label) => { if (!condition) throw new Error(label); };
  const field = id => page.locator("#" + id);
  const until = async predicate => page.waitForFunction(predicate, null, { timeout: 60000 });
  // A page-count reduction can clamp scrollTop before final geometry arrives.
  // Test both active ends and wait for the actual raster, not a timer.
  await page.evaluate(() => { window.onbeforeunload = null; });
  await page.reload();
  await until(() => document.querySelector(".sheet[data-raster='1-final'] canvas")?.width);
  await field("ime").focus();
  const generation = () => field("paper").getAttribute("data-generation");
  async function visibleAfter(action) {
    const before = await generation();
    await action();
    await page.waitForFunction(previous => {
      const paper = document.querySelector("#paper"), caret = paper.querySelector(".caret");
      if (!caret || paper.dataset.generation === previous || paper.dataset.phase !== "complete" ||
          caret.parentElement.dataset.raster !== paper.dataset.generation + "-final") return false;
      const b = caret.getBoundingClientRect(), v = document.querySelector("#viewport");
      const r = v.getBoundingClientRect();
      return b.height > 0 && b.top >= r.top - 1 && b.bottom <= r.top + v.clientHeight + 1 &&
        b.left >= r.left - 1 && b.right <= r.left + v.clientWidth + 1;
    }, before);
  }
  const keys = combo => page.keyboard.press(combo);
  const size = px => visibleAfter(() => field("字号").selectOption(String(px)));
  await keys("Control+a");
  await visibleAfter(() => page.keyboard.insertText("文档视图跟随选区测试".repeat(28)));
  await keys("Control+a");
  await visibleAfter(() => field("字体").selectOption("DejaVu Sans Mono"));
  check(await field("字体").inputValue()==="DejaVu Sans Mono","Word font command");
  await visibleAfter(() => keys("Control+z"));
  check(await field("字体").inputValue()!=="DejaVu Sans Mono","Undo font");
  await size(96);
  check(+await field("paper").getAttribute("data-pages") > 1, "Selection must span pages");
  await size(14);
  await visibleAfter(() => keys("Control+z"));
  await visibleAfter(() => keys("Control+y"));
  await keys("Control+End");
  await keys("Control+Shift+Home");
  await size(96);
  check(await page.locator(".selection").count() > 1, "Must preserve reverse selection");
  await visibleAfter(() => page.keyboard.insertText("替换选区"));
  // Simulate scrolling while an edit is still pending. Its delayed response
  // must not drag the viewport back to the end of the inserted text.
  const prior = await generation();
  await page.evaluate(() => {
    const view = document.querySelector("#viewport"), input = document.querySelector("#ime");
    input.value = "段落文本".repeat(100);
    input.dispatchEvent(new InputEvent("input", {inputType:"insertText"}));
    view.dispatchEvent(new WheelEvent("wheel", {deltaY:-400}));
    view.scrollTop = 0;
  });
  await page.waitForFunction(previous => {
    const p = document.querySelector("#paper");
    return p.dataset.generation !== previous && p.dataset.phase === "complete" &&
      p.firstElementChild.dataset.raster === p.dataset.generation + "-final" && p.querySelector(".caret");
  }, prior);
  check(await field("viewport").evaluate(v => v.scrollTop < 1), "Manual scrolling must win");
  for (const [file, far] of [["table", 300], ["mixed", 120]]) {
    for (const reading of [false, true]) {
      await page.evaluate(() => { window.onbeforeunload = null; });
      await page.reload();
      await until(() => document.querySelector(".sheet[data-raster='1-final'] canvas")?.width);
      if (reading) await field("mode").click();
      await page.evaluate(({ far }) => {
        const root = document.getElementById("paper");
        const page = () => document.querySelector('[data-page="' + (far - 1) + '"]');
        const stats = window.sampleStats = { maxFrameGap: 0, blank: 0, broken: 0 };
        const elapsed = () => Math.round(performance.now() - start);
        let start, previous;
        const tick = time => {
          if (previous) stats.maxFrameGap = Math.max(stats.maxFrameGap, Math.round(time - previous));
          previous = time;
          if (!stats.finished) requestAnimationFrame(tick);
        };
        document.getElementById("source").addEventListener("change", () => {
          start = performance.now();
          requestAnimationFrame(tick);
        }, { once: true });
        new MutationObserver(() => {
          if (!start || root.dataset.generation === "1") return;
          const { generation, phase, closed } = root.dataset;
          if (!stats.open) stats.open = elapsed();
          if (!stats.first && root.firstElementChild?.dataset.raster) stats.first = elapsed();
          // The viewport and the pager run independently. A first frame can
          // precede the first estimate, when the rail still has just one page.
          if (!stats.blank && generation === "2" && phase === "paginating" && root.childElementCount > 1) {
            const blank = document.querySelector("#thumbs .mini:empty");
            if (blank && blank.offsetHeight && getComputedStyle(blank).backgroundColor === "rgb(255, 255, 255)")
              stats.blank = document.querySelectorAll("#thumbs .mini:empty").length;
          }
          for (const image of document.querySelectorAll(".mini canvas, .mini img")) {
            if (!image.width || !image.height || (image.tagName === "IMG" && !image.naturalWidth)) stats.broken++;
          }
          if (!stats.remote && page()?.dataset.raster) {
            stats.remote = elapsed();
            stats.closedAtSeek = Number(closed);
            stats.remotePhase = phase;
          }
          if (generation === "3" && !stats.edited) stats.edited = elapsed();
          if (phase === "complete" && !stats.finished) stats.finished = elapsed();
        }).observe(root, { childList: true, attributes: true, subtree: true });
        window.jumpToTarget = () => {
          const input = document.getElementById("page");
          stats.jump = elapsed();
          input.value = String(far);
          input.dispatchEvent(new Event("change"));
        };
        window.markInput = () => { stats.input = elapsed(); };
      }, { far });
      await field("source").setInputFiles(file + ".wordlite");
      await until(() => window.sampleStats.first);
      await page.evaluate(() => window.jumpToTarget());
      const target = page.locator('[data-page="' + (far - 1) + '"]');
      await until(() => window.sampleStats.remote);
      const before = await field("chars").textContent();
      await target.click({position:{x:178,y:246}});
      await page.evaluate(() => window.markInput());
      await page.keyboard.insertText("复核");
      if (reading) {
        await page.keyboard.press("Backspace");
        await page.keyboard.press("Control+b");
      } else {
        await until(() => window.sampleStats.edited);
        check(await field("chars").textContent() !== before, "edit did not commit");
      }
      await until(() => document.getElementById("paper").dataset.phase === "complete");
      await page.waitForFunction(far => document.querySelector('[data-page="' + (far - 1) + '"]')
        ?.dataset.raster?.endsWith("-final"), far, { timeout: 20000 });
      const result = await page.evaluate(() => {
        const {generation, pages} = document.getElementById("paper").dataset;
        return { ...window.sampleStats, generation, pages: +pages, current: +document.getElementById("page").value };
      });
      check(result.blank > 0 && result.broken === 0,
        `${file} (reading=${reading}): blank=${result.blank}, broken=${result.broken}, pages=${result.pages}`);
      check(result.remotePhase === "paginating" && result.closedAtSeek < far, "seek waited for pagination");
      check(result.current === far, "scroll handoff lost the target page");
      if (reading) {
        check(await field("chars").textContent() === before && result.generation === "2", "read-only edit");
      } else {
        check(result.generation === "3" && result.edited < result.finished, "input waited for pagination");
        await page.keyboard.press("Control+z");
        await until(() => document.getElementById("paper").dataset.generation === "4");
        check(await field("chars").textContent() === before, "undo failed");
      }
      await page.evaluate(async () => {
        const view = document.getElementById("viewport");
        for (const fraction of [0.1, 0.85, 0.2, 0.95, 0.35, 1]) {
          view.scrollTop = fraction * (view.scrollHeight - view.clientHeight);
          await new Promise(requestAnimationFrame);
        }
      });
      await until(() => {
        const paper = document.getElementById("paper");
        return paper.lastElementChild?.dataset.raster === paper.dataset.generation + "-final";
      });
      if (!reading) {
        const last = page.locator(".sheet").last();
        await last.click({position:{x:175,y:216}});
        const initial = await page.evaluate(() => {
          const root = document.getElementById("paper");
          const image = root.lastElementChild.querySelector("canvas");
          const pages = root.dataset.pages;
          window.tabChanges = [];
          new MutationObserver(() => {
            if (!image.width || !image.height) window.tabChanges.push("cleared current page");
            if (root.dataset.pages !== pages) window.tabChanges.push("changed page count");
          }).observe(root, {subtree:true, attributes:true, attributeFilter:["width", "height", "data-pages", "data-raster"]});
          return root.dataset.generation;
        });
        await page.keyboard.press("Tab");
        await page.waitForFunction(previous => {
          const root = document.getElementById("paper");
          return previous !== root.dataset.generation &&
            root.lastElementChild.dataset.raster === root.dataset.generation + "-final";
        }, initial, {timeout:60000});
        const changes = await page.evaluate(() => window.tabChanges);
        check(!changes.length, "Tab at end of " + file + " " + changes[0]);
      }
      cases.push({ file, reading, ...result, seekMs: result.remote - result.jump,
        editMs: reading ? null : result.edited - result.input });
    }
  }
  check(!errors.length, errors.join("\n"));
  return cases;
}
