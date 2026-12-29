import assert from "node:assert/strict";

// Use built-in spelling and grammar rules so no system dictionary is required.
export async function wordProof(page, url) {
  await page.goto(url);
  await page.click('[data-new="text"]');
  await page.waitForFunction(() => document.querySelector("#name").value === "未命名文档" &&
    document.querySelector("#paper .sheet canvas")?.width);
  await page.locator("#ime").focus();
  await page.keyboard.insertText("teh teh  测试，，结束。");
  await page.waitForFunction(() => !document.querySelector("#panel-undo").disabled);
  await page.locator("#tabs").getByText("校对", { exact:true }).click();
  const reader = await page.evaluateHandle(async () => {
    const { connectText } = await import(document.querySelector('script[src$="/editor.mjs"]').src);
    return connectText({ actor:"proof-observer" }, { document:true });
  });
  const read = () => reader.evaluate(async port => (await port.read()).text);
  async function check(label, expected) {
    const button = page.locator(`#ribbon [data-command="${label}"]`);
    assert.equal(await button.count(), 1, "Missing command " + label);
    assert(await button.isEnabled(), "Disabled command " + label);
    const before = await page.textContent("#toast");
    await button.click();
    await page.waitForFunction(previous => document.querySelector("#toast").textContent !== previous, before);
    assert.match(await page.textContent("#toast"), expected, label);
  }
  try {
    await check("检查文档", /检查拼写「teh」.*建议 the/);
    await check("下个问题", /重复单词/);
    await check("上个问题", /检查拼写「teh」/);
    await check("其他建议", /没有其他建议/);
    await check("应用建议", /检查拼写「teh」/);
    assert.equal(await read(), "the teh  测试，，结束。");
    await check("加入词典", /重复逗号/);
    await check("忽略", /没有待处理的校对建议/);
    await check("清除标记", /已清除校对标记/);
    await check("应用建议", /请先检查文档/);
    // A fresh scan forgets the ignored punctuation but keeps the allowed word.
    await check("检查文档", /重复逗号/);
    await check("应用建议", /没有待处理的校对建议/);
    assert.equal(await read(), "the teh  测试，结束。");
  } finally {
    await reader.evaluate(port => port.cancel());
  }
  console.log("Word proofing verified spelling, navigation, dictionary, ignore and correction");
}
