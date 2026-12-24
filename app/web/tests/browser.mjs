export default async page => {
  const cases = [], errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const check = (condition, label) => { if (!condition) throw new Error(label); };
  const field = id => page.locator("#" + id);
  const until = async predicate => page.waitForFunction(predicate, null, { timeout: 60000 });
  for (const [file, far] of [["table", 300], ["mixed", 120]]) {
    for (const reading of [false, true]) {
      await page.evaluate(() => { window.onbeforeunload = null; });
      await page.reload();
      await until(() => document.querySelector(".sheet[data-raster='1-final'] img")?.naturalWidth);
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
          if (!stats.first && root.firstElementChild?.dataset.raster) {
            stats.first = elapsed();
            stats.blank = document.querySelectorAll(".mini:empty").length;
          }
          for (const image of document.querySelectorAll(".mini img")) {
            if (!image.getAttribute("src") || !image.naturalWidth) stats.broken++;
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
      check(result.blank > 0 && result.broken === 0, "missing or broken blank thumbnails");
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
      cases.push({ file, reading, ...result, seekMs: result.remote - result.jump,
        editMs: reading ? null : result.edited - result.input });
    }
  }
  check(!errors.length, errors.join("\n"));
  return cases;
}
