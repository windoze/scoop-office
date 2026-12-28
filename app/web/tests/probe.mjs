import assert from "node:assert/strict";

// Observe both possible outcomes. A provider error must fail a success
// case immediately, with the UI's diagnostic.
export async function testConnection(page, expected = "success") {
  await page.locator("#ai-test").click();
  const status = page.locator("#ai-test-status");
  await page.waitForFunction(() => ["success", "error"].includes(
    document.querySelector("#ai-test-status")?.dataset.state
  ));
  assert.equal(await status.getAttribute("data-state"), expected, await status.innerText());
}
