// Work only on a draft until the dialog is accepted. The Wasm engine owns
// field validation, calculations, footprint checks and file persistence.
export function pivotDialog(host, spec, source, operationOptions, sliceOnly, save) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet-pivot-dialog";
  dialog.setAttribute("aria-label", sliceOnly ? "切片器" : "透视字段");
  dialog.innerHTML = `<form method="dialog">
    <h2></h2>
    <section data-axis="row"><h3>行</h3><button type="button">添加行字段</button></section>
    <section data-axis="column"><h3>列</h3><button type="button">添加列字段</button></section>
    <section data-axis="value"><h3>值</h3><button type="button">添加值字段</button></section>
    <section data-axis="slicer"><h3>切片器</h3><button type="button">添加切片器</button></section>
    <small role="alert"></small>
    <div><button value="cancel">取消</button><button class="primary" value="ok">应用</button></div>
  </form>`;
  host.append(dialog);
  dialog.querySelector("h2").textContent = (sliceOnly ? "切片器" : "透视字段") + " · " + source.name;
  const [a, b, d, e] = spec.range;
  const columns = Array.from({ length: e - b + 1 }, () => ({ rows: new Map() }));
  for (const c of source.cells) {
    if (c.row < a || c.row > d || c.col < b || c.col > e) continue;
    const col = columns[c.col - b];
    if (c.row === a) col.name = c.value;
    else col.rows.set(c.row, c.value);
  }
  const section = key => dialog.querySelector('[data-axis="' + key + '"]');
  const members = index => {
    const col = columns[index];
    if (!col.values) {
      const values = new Map();
      for (const value of col.rows.values()) {
        const name = value || "(blank)";
        if (!values.has(name.toUpperCase())) values.set(name.toUpperCase(), name);
      }
      if (col.rows.size < d - a) values.set("(BLANK)", "(blank)");
      col.values = Array.from(values.values());
    }
    return col.values;
  };
  const create = (key, entry) => {
    const area = section(key);
    const row = document.createElement("div");
    const select = document.createElement("select");
    select.setAttribute("aria-label", area.querySelector("h3").textContent + "字段");
    columns.forEach(({name}, i) => select.add(new Option(name || "字段 " + (i+1), i)));
    select.value = String(entry.field);
    if (!select.value) select.value = "0";
    row.append(select);
    if (key === "value") {
      const operation = operationOptions.cloneNode(true);
      operation.removeAttribute("id");
      operation.value = entry.operation || "sum";
      row.append(operation);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "移除";
    remove.onclick = () => row.remove();
    row.append(remove);
    if (key === "slicer") {
      const body = document.createElement("section");
      row.append(body);
      const draw = values => {
        const field = members(+select.value);
        const checked = new Set(values);
        const search = document.createElement("input");
        search.type = "search";
        search.placeholder = "搜索项目";
        const all = document.createElement("button");
        all.type = "button";
        all.textContent = "全部";
        const list = document.createElement("div");
        const state = () => {
          all.setAttribute("aria-pressed", !checked.size);
          row.members = [...checked];
        };
        const results = () => {
          const text = search.value.toUpperCase();
          list.replaceChildren();
          let displayed = 0;
          for (const value of field) {
            if (text && !value.toUpperCase().includes(text)) continue;
            if (displayed++ >= 250) {
              list.append("更多项目请搜索");
              break;
            }
            const button = document.createElement("button");
            button.type = "button";
            button.setAttribute("aria-pressed", checked.has(value));
            button.textContent = value;
            button.onclick = () => {
              if (checked.has(value)) checked.delete(value);
              else checked.add(value);
              button.setAttribute("aria-pressed", checked.has(value));
              state();
            };
            list.append(button);
          }
          state();
        };
        search.oninput = results;
        all.onclick = () => { checked.clear(); search.value = ""; results(); };
        body.replaceChildren(search, all, list);
        results();
      };
      select.onchange = () => draw([]);
      draw(entry.selected || []);
    }
    area.insertBefore(row,area.lastElementChild);
  };
  const fields = {
    row: (spec.rowFields || [spec.rowField]).map(field => ({ field })),
    column: (spec.columnFields || (spec.columnField < 0 ? [] : [spec.columnField])).map(field => ({ field })),
    value: spec.values || [{ field: spec.valueField, operation: spec.operation }],
    slicer: spec.slicers || [],
  };
  for (const [key, data] of Object.entries(fields)) {
    const area = section(key);
    if (sliceOnly && key !== "slicer") area.hidden = true;
    for (const entry of data) create(key, entry);
    area.lastElementChild.onclick = () => create(key, { field: Math.min(columns.length-1, area.children.length-2) });
  }
  if (sliceOnly && !fields.slicer.length) create("slicer", {field:spec.rowField});
  const valuesFor = key => [...section(key).querySelectorAll(":scope > div")].map(row => {
    const [input, operation] = row.querySelectorAll("select"), field = Number(input.value);
    if (key === "value") return { field, operation: operation.value };
    if (key === "slicer") return { field, selected: row.members, caption: input.selectedOptions[0].text };
    return field;
  });
  dialog.querySelector("form").onsubmit = async event => {
    if (event.submitter?.value === "cancel") return;
    event.preventDefault();
    const rowFields = valuesFor("row"), columnFields = valuesFor("column");
    const values = valuesFor("value"), slicers = valuesFor("slicer");
    const message = dialog.querySelector("small");
    if (!rowFields.length || !values.length) {
      message.textContent = "至少需要一个行字段和一个值字段";
      return;
    }
    const submit = dialog.querySelector('[value="ok"]');
    submit.disabled = true;
    try {
      await save({ ...spec, rowField:rowFields[0], columnField:columnFields[0] ?? -1,
        valueField:values[0].field, operation:values[0].operation, rowFields, columnFields, values, slicers });
      dialog.close();
    } catch (error) { message.textContent = error.message; }
    finally { submit.disabled = false; }
  };
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
}
