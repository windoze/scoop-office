// Switch through the home page as a user would, keeping each unsaved draft.
export async function switchDocument(page, kind) {
  if (!await page.isVisible("#home")) {
    if (await page.locator("body").getAttribute("data-family") === kind) return;
    await page.click("#go-home");
  }
  const target = page.locator('[data-resume="' + kind + '"]');
  if (!await target.isVisible()) await page.click('[data-filter="all"]');
  await target.click();
  await page.locator("#home").waitFor({state: "hidden"});
  await page.locator('body[data-family="' + kind + '"]').waitFor({state: "attached"});
}
