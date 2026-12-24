import assert from "node:assert/strict";

export async function checkFormats(run, base) {
  const { sheetExample } = await import(new URL("sheet.mjs",base));
  const { slideExample } = await import(new URL("slides.mjs",base));
  const { recalculate } = await import(new URL("calculate.mjs",base));
  const save = (model,ext) => {
    const {bytes} = run("panelSave",ext,[],JSON.stringify(model));
    const signature = ["xlsx","pptx","ods","odp"].includes(ext) ? [80,75] : [208,207];
    assert.deepEqual([...bytes.slice(0,2)], signature,ext);
    return bytes;
  };
  const open = (data,ext) => JSON.parse(run("panelOpen",ext,[],data).source);

  for(const ext of ["docx","odt","doc","wps"]) {
    run("new");
    run("type","文字与表格 2026");
    const data = run("export",ext).bytes;
    run("new");
    const state = run("open",ext,[],data);
    const pages = run("paginate","",[0,state.generation]);
    assert(pages.complete && pages.count > 0);
    assert(run("command","全选").selected.includes("文字与表格 2026"),ext);
  }
  const version = run("state").generation;
  for(const ext of ["xlsx","xls","ods","et"]) {
    const model = open(save(sheetExample(),ext),ext);
    assert.equal(model.sheets.length,2,ext);
    const match = (m,row,col) => m.sheets[0].cells.find(c=>c.row===row&&c.col===col);
    const quantity=match(model,2,2);
    assert.equal(Number(quantity.value),12,ext);
    quantity.value="20";
    recalculate(model);
    assert.equal(Number(match(model,2,4).value),33600,ext);
    const back=open(save(model,ext),ext);
    assert.equal(Number(match(back,2,2).value),20,ext);
    assert.equal(Number(match(back,2,4).value),33600,ext);
    assert(back.sheets[0].merges.length,ext);
  }
  // Opening or creating a workbook after another one must not leak its date system.
  const dateBook = { ...sheetExample(), date1904: true };
  assert.equal(open(save(dateBook,"xlsx"),"xlsx").date1904,true);
  assert.equal(open(save(sheetExample(true),"xlsx"),"xlsx").date1904,false);
  for(const ext of ["pptx","ppt","odp","dps"]) {
    const deck = open(save(slideExample(),ext),ext);
    assert.equal(deck.slides.length,3,ext);
    const title=deck.slides[0].shapes.find(s=>s.text.includes("沿河而行"));
    assert(title,ext);
    title.text="沿河而行 · 复核";
    const again=open(save(deck,ext),ext);
    assert(again.slides[0].shapes.some(s=>s.text.includes("复核")),ext);
  }
  assert.equal(run("state").generation,version,"sheets or slides replaced the text session");
  assert.throws(()=>open(new Uint8Array([1,2]),"pptx"));
  console.log("Verified 12 Office formats, text, formula updates, slide edits and workspace isolation");
}
