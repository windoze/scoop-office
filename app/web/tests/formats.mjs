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
    if (ext === "wps") {
      run("new");
      run("open","wpt",[],data);
      assert(run("command","全选").selected.includes("文字与表格 2026"));
    }
  }
  run("new");
  run("type","Scoop Office, Aa 2026");
  run("command","全选");
  const face = "DejaVu Serif";
  const before = run("state").family;
  assert.equal(run("family",face).family,face);
  assert.equal(run("command","撤销").family,before);
  assert.equal(run("command","重做").family,face);
  const buffer = run("export","docx").bytes;
  run("new");
  run("open","docx",[],buffer);
  assert.equal(run("command","全选").family,face);
  const version = run("state").generation;
  for(const ext of ["xlsx","xls","ods","et"]) {
    const model = open(save(sheetExample(),ext),ext);
    assert.equal(model.sheets.length,2,ext);
    if (ext === "et") assert.equal(open(save(model,ext),"ett").sheets.length,2);
    const match = (m,row,col) => m.sheets[0].cells.find(c=>c.row===row&&c.col===col);
    const quantity=match(model,2,2);
    assert.equal(Number(quantity.value),12,ext);
    quantity.value="20";
    if(ext==="xlsx"){
      const original=model.styles[quantity.style ?? 0];
      quantity.style=model.styles.push({...original,font:face,size:23,underline:true,strike:true})-1;
    }
    recalculate(model);
    assert.equal(Number(match(model,2,4).value),33600,ext);
    const back=open(save(model,ext),ext);
    assert.equal(Number(match(back,2,2).value),20,ext);
    if(ext==="xlsx"){
      const saved=back.styles[match(back,2,2).style ?? 0];
      assert.deepEqual([saved.font,saved.size,saved.underline,saved.strike],[face,23,true,true]);
    }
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
    if(ext==="pptx")Object.assign(title,{font:face,underline:true,formatted:true});
    const again=open(save(deck,ext),ext);
    if(ext==="pptx"){
      const saved=again.slides[0].shapes.find(s=>s.text.includes("复核"));
      assert.deepEqual([saved.font,saved.underline],[face,true]);
    }
    assert(again.slides[0].shapes.some(s=>s.text.includes("复核")),ext);
  }
  // Separate from the legacy payload above, exercise the full authored deck.
  const { prepareDeck, styles } = await import(new URL("presentation.mjs", base));
  const authored = prepareDeck(slideExample());
  authored.theme = styles[1];
  for (const [i, p] of authored.slides.entries()) {
    p.section = i < 2 ? "{A2859711-4071-4B30-984C-E69284C9037F}" : "{D93F0DC2-13F2-4097-AE57-51108D44D4A1}";
    p.sectionName = i < 2 ? "起始" : "汇总";
    p.layout = "titleOnly";
    p.layoutName = "标题";
    p.transition = {
      effect: ["fade", "push", "wipe"][i],
      duration: 650,
      advance: 4000,
      click: true,
      direction: "l",
    };
    p.animations = ["fade", "wipe", "fly", "zoom", "appear"].map((effect, j) => ({
      target: p.shapes[j].uid,
      trigger: ["click", "with", "after", "click", "click"][j],
      duration: 600,
      delay: 50,
      exit: j === 4,
      effect,
    }));
  }
  const restored = open(save(authored, "pptx"), "pptx");
  assert.deepEqual(restored.theme, authored.theme);
  for (const [i, s] of restored.slides.entries()) {
    const original = authored.slides[i];
    for (const key of ["uid", "section", "sectionName", "layout", "layoutName", "transition", "animations"])
      assert.deepEqual(s[key], original[key], key);
    assert.deepEqual(
      s.shapes.map((r) => r.uid),
      original.shapes.map((r) => r.uid)
    );
  }
  // Media must survive an edit and a save without riding in the JSON snapshot.
  const picture = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const sample = slideExample(true);
  sample.slides[0].shapes.push({ kind:"picture", x:10, y:10, width:40, height:40,
    insertedImage:"data:image/png;base64," + picture });
  let content = save(sample, "dps");
  for (const ext of ["dpt", "dps"]) {
    const result = run("panelOpen", ext, [], content);
    assert(!result.source.includes("base64,"));
    const deck = JSON.parse(result.source);
    const shape = deck.slides[0].shapes[0];
    assert.equal(shape.media, 0);
    assert.equal(result.media.length, 1);
    const blob = result.media[shape.media];
    assert.equal(blob.type, "image/png");
    assert.equal(Buffer.from(await blob.arrayBuffer()).toString("base64"), picture);
    shape.x += 10;
    content = save(deck, "dps");
  }
  assert.equal(run("state").generation,version,"sheets or slides replaced the text session");
  assert.throws(()=>open(new Uint8Array([1,2]),"pptx"));
  console.log("Verified 12 Office formats, 3 template inputs, slide media, text, formula updates, slide edits and workspace isolation");
}
