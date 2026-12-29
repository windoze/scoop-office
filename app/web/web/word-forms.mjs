// Styles use opaque Word IDs. All editable values, available parents and
// numbering levels are supplied by the same model as the desktop dialog.
export async function showWordForm(title, load, commit) {
  const element = (tag, text) => {
    const view = document.createElement(tag);
    if (text != null) view.textContent = text;
    return view;
  };
  const dialog = element("dialog");
  dialog.id = "word-form";
  dialog.setAttribute("aria-labelledby", "word-form-title");
  const heading = element("h2", title);
  heading.id = "word-form-title";
  const form = element("form"), hint = element("p"), selector = element("select");
  selector.setAttribute("aria-label", title === "管理样式" ? "样式列表" : "编号级别");
  const fields = element("section"), error = element("output"), footer = element("footer");
  error.setAttribute("role", "alert");
  form.append(heading, selector, hint, fields, error, footer);
  dialog.append(form);
  let model, serial = 0, saving = false;
  function populate(control, choices, value) {
    control.replaceChildren(...choices.map(([id, label]) => new Option(label, id)));
    if (!choices.some(([id]) => id === value)) control.add(new Option(value, value));
    control.value = value;
  }
  function action(id, label, primary = false) {
    const button = element("button", label);
    // Enter in any field must never invoke a destructive first button.
    button.type = primary ? "submit" : "button";
    button.value = id;
    if (primary) button.classList.add("primary");
    if (id === "cancel") button.onclick = () => dialog.close();
    else if (!primary) button.onclick = () => submit(id);
    footer.append(button);
  }
  async function display(id) {
    const ticket = ++serial;
    footer.inert = true;
    const next = await load(id);
    if (serial !== ticket) return;
    model = next;
    error.textContent = "";
    hint.textContent = model.hint;
    populate(selector, model.choices, model.selected);
    fields.replaceChildren();
    for (const field of model.fields) {
      const label = element("label", field.label);
      const control = element(field.choices.length ? "select" : "input");
      control.name = field.key;
      if (field.choices.length) populate(control, field.choices, field.value);
      else {
        control.value = field.value;
        if (title === "管理样式" && field.key !== "name") control.placeholder = "继承";
        if (field.key === "name") control.maxLength = 255;
        if (field.key === "color") control.placeholder = "225599";
      }
      label.append(control);
      fields.append(label);
    }
    fields.scrollTop = 0;
    footer.replaceChildren();
    if (title === "管理样式") {
      if (model.removable) action("delete", "删除样式");
      action("cancel", "取消");
      if (model.selected !== "+p" && model.selected !== "+c") action("apply", "应用");
      action("save", "保存");
      action("both", "保存并应用", true);
    } else {
      action("cancel", "取消");
      action("both", "应用到所选段落", true);
    }
    footer.inert = false;
  }
  selector.onchange = () => display(selector.value).catch(e => { error.textContent = e.message; });
  async function submit(operation) {
    if (saving || footer.inert) return;
    saving = true;
    error.textContent = "";
    footer.inert = true;
    try {
      await commit({ operation, id:model.selected, values:Object.fromEntries(new FormData(form)) });
      dialog.close();
    } catch (e) { error.textContent = e.message; }
    finally { footer.inert = false; saving = false; }
  }
  form.onsubmit = event => {
    event.preventDefault();
    void submit("both");
  };
  await display("");
  document.body.append(dialog);
  dialog.showModal();
  await new Promise(resolve => { dialog.onclose = resolve; });
  dialog.remove();
}
