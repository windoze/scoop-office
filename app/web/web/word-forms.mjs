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
  selector.setAttribute("aria-label", title === "管理样式" ? "样式列表" : title === "编号模板" ? "编号级别" : title);
  const fields = element("section"), error = element("output"), footer = element("footer");
  error.setAttribute("role", "alert");
  form.append(heading, selector, hint, fields, error, footer);
  dialog.append(form);
  let model, serial = 0, saving = false, paragraph;
  function paragraphControls() {
    dialog.classList.add("paragraph");
    const tabs = element("div"), preview = element("div");
    tabs.className = "paragraph-tabs";
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "段落选项");
    preview.className = "paragraph-preview";
    preview.setAttribute("aria-label", "段落预览");
    const sample = element("div", model.sample);
    preview.append(element("p", "上一段正文。可在这里预览段落之间的距离。"), sample, element("p","下一段正文。"));
    selector.replaceWith(tabs);
    fields.after(preview);
    const controls = new Map();
    const groups = [
      ["align","heading","collapsed","left","right","special","by","mirror","adjust","before","after","lineRule","line","contextual","snap"],
      ["widows","keepNext","keepLines","page"], ["overflow","latin","digits"],
      ["tabs","tabAlign","leader","clearTabs"],
    ];
    const switchTab = index => {
      for (const [i, button] of Array.from(tabs.children).entries()) {
        button.setAttribute("aria-selected", String(index === i));
        button.tabIndex = index === i ? 0 : -1;
      }
      for (const label of fields.children) label.hidden = +label.dataset.panel !== index;
      fields.scrollTop = 0;
    };
    model.tabs.forEach((tab, i) => {
      const button = element("button", tab);
      button.type = "button";
      button.setAttribute("role","tab");
      button.onclick = () => switchTab(i);
      button.onkeydown = event => {
        if (!["ArrowLeft","ArrowRight"].includes(event.key)) return;
        event.preventDefault();
        const next = (i + (event.key === "ArrowLeft" ? -1 : 1) + groups.length) % groups.length;
        switchTab(next);
        tabs.children[next].focus();
      };
      tabs.append(button);
    });
    const get = name => controls.get(name);
    const value = c => c.type === "checkbox" ? c.indeterminate ? "" : c.checked ? "1" : "0" : c.value;
    const read = key => value(get(key));
    for (const field of model.fields) {
      const key = field.key, panel = groups.findIndex(keys => keys.includes(key));
      if (["left","before","tabs"].includes(key)) {
        const title = element("strong", key === "left" ? "缩进" : key === "before" ? "间距" : "按从小到大的顺序输入制表位，用逗号分隔。");
        title.dataset.panel = panel;
        if (key === "left") title.append(element("small","输入字符数，或在数值后加“磅”"));
        fields.append(title);
      }
      const flag = field.choices.some(([id]) => id === "1") && field.choices.every(([id]) => ["","0","1"].includes(id));
      const label = element("label");
      label.dataset.panel = panel;
      const control = element(!flag && field.choices.length ? "select" : "input");
      control.name = key;
      controls.set(key,control);
      if (flag) {
        label.className = "toggle";
        control.type = "checkbox";
        control.indeterminate = field.value === "";
        control.checked = field.value === "1";
        label.append(control, field.label);
      } else {
        if (field.choices.length) populate(control, field.choices, field.value);
        else {
          control.value = field.value;
          control.placeholder = key === "tabs" ? "例如 36, 72, 144" : "保持原值";
          if (["before","after","line"].includes(key)) {
            control.type = "number";
            control.step = "any";
          }
        }
        if (key === "tabs") label.className = "wide";
        label.append(element("span",field.label),control);
      }
      fields.append(label);
    }
    const pt = key => Math.min(1584, Math.max(0, Number(read(key)) || 0));
    const length = key => {
      const text = read(key).trim();
      const n = Math.min(1584,Math.max(-1584,parseFloat(text) || 0));
      return n * (/(pt|磅)$/.test(text) ? 1 : 13);
    };
    let previous = read("lineRule");
    function refresh() {
      const rule = read("lineRule"), points = ["exact","atLeast"].includes(rule);
      if (previous !== rule) {
        const preset = {single:1,oneHalf:1.5,double:2};
        if (preset[rule]) get("line").value = preset[rule];
        if (points && !["exact","atLeast"].includes(previous)) get("line").value = 18;
        if (rule === "multiple" && ["exact","atLeast",""].includes(previous)) get("line").value = 1.5;
        previous = rule;
      }
      get("line").disabled = !points && rule !== "multiple";
      get("line").previousElementSibling.textContent = points ? "设置值（磅）" : "设置值（倍）";
      get("by").disabled = !["first","hanging"].includes(read("special"));
      get("collapsed").disabled = !(+read("heading") > 0);
      get("tabs").disabled = read("clearTabs") === "1";
      const align = read("align"), gap = read("contextual") === "1";
      Object.assign(sample.style, {
        textAlign:align === "both" || align === "distribute" ? "justify" : align || "left",
        textAlignLast:align === "distribute" ? "justify" : "auto",
        marginLeft:length("left") + "px", marginRight:length("right") + "px",
        marginTop:(gap ? 0 : pt("before")) + "px", marginBottom:(gap ? 0 : pt("after")) + "px",
        textIndent:(get("by").disabled ? 0 : length("by") * (read("special") === "hanging" ? -1 : 1)) + "px",
        lineHeight:points ? Math.max(rule === "atLeast" ? 16 : 1,pt("line")) + "px" : String(pt("line") || 1),
      });
    }
    fields.oninput = refresh;
    switchTab(0);
    refresh();
    return () => Object.fromEntries([...controls].map(([key,c]) => [key, value(c)]));
  }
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
    if (saving) return;
    const ticket = ++serial;
    footer.inert = true;
    try {
      const next = await load(id);
      if (serial === ticket) render(next);
    } catch (cause) {
      if (serial !== ticket) return;
      if (!model) throw cause;
      selector.value = model.selected;
      error.textContent = cause?.message || "加载选项失败，请重试";
    } finally {
      if (serial === ticket) footer.inert = false;
    }
  }
  function render(next) {
    const art = model && title === "艺术字" ? new FormData(form) : null;
    model = next;
    error.textContent = "";
    hint.textContent = model.hint;
    selector.hidden = !model.choices.length;
    form.classList.toggle("single-target", selector.hidden);
    populate(selector, model.choices, model.selected);
    fields.replaceChildren();
    if (model.presets) {
      const gallery = element("div");
      gallery.className = "effect-presets";
      for (const [id, name, color, edge, flags] of model.presets) {
        const button = element("button", "A");
        button.type = "button";
        button.title = name;
        button.setAttribute("aria-label", name);
        button.setAttribute("aria-pressed", model.selected === id);
        button.style.color = "#" + color;
        if (flags & 1) button.style.webkitTextStroke = "1px #" + edge;
        if (flags & 2) button.style.textShadow = "1px 2px 2px #0005";
        if (flags & 4) button.classList.add("reflected");
        if (flags & 8) button.style.textShadow = "0 0 4px #" + edge;
        button.onclick = () => display(id);
        gallery.append(button);
      }
      fields.append(gallery);
    }
    if (title === "段落设置") paragraph = paragraphControls();
    else for (const field of model.fields) {
      const label = element("label", field.label);
      const control = element(field.choices.length ? "select" : "input");
      control.name = field.key;
      if (field.choices.length) populate(control, field.choices, field.value);
      else {
        control.value = art?.get(field.key) ?? field.value;
        if (title === "管理样式" && field.key !== "name") control.placeholder = "继承";
        if (field.key === "name") control.maxLength = 255;
        if (field.key === "color") control.placeholder = "225599";
      }
      label.append(control);
      fields.append(label);
    }
    fields.scrollTop = 0;
    footer.replaceChildren();
    if (paragraph) {
      action("default","设为默认值");
      action("cancel","取消");
      action("both","确定",true);
    } else if (title === "管理样式") {
      if (model.removable) action("delete", "删除样式");
      action("cancel", "取消");
      if (model.selected !== "+p" && model.selected !== "+c") action("apply", "应用");
      action("save", "保存");
      action("both", "保存并应用", true);
    } else {
      action("cancel", "取消");
      action("both", title === "编号模板" ? "应用到所选段落" : "确定", true);
    }
  }
  selector.onchange = () => display(selector.value);
  async function submit(operation) {
    if (saving || footer.inert) return;
    if (operation === "default" && !window.confirm("要更新当前文档的默认段落样式吗？使用此样式的段落也会更新。")) return;
    saving = true;
    error.textContent = "";
    selector.disabled = true;
    fields.inert = footer.inert = true;
    try {
      await commit({ operation, id:model.selected, values:paragraph ? paragraph() : Object.fromEntries(new FormData(form)) });
      dialog.close();
    } catch (e) { error.textContent = e?.message || "应用设置失败，请重试"; }
    finally { selector.disabled = fields.inert = footer.inert = saving = false; }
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

// A single frame from the surface explicitly selected by the user.
// No sound is requested. Release the track before passing PNG bytes to Wasm.
export async function captureFrame() {
  if (!navigator.mediaDevices?.getDisplayMedia)
    throw Error("当前浏览器无法截屏，请使用系统截图工具后插入图片");
  const stream = await navigator.mediaDevices.getDisplayMedia({video:true, audio:false});
  const video = document.createElement("video");
  let canvas;
  try {
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    const w = video.videoWidth, h = video.videoHeight;
    if (!w || !h || w*h > 32*1024*1024) throw Error("请选择较小的窗口");
    canvas = document.createElement("canvas");
    const ratio = Math.min(1, 4096 / Math.max(w,h));
    canvas.width = Math.max(1, Math.round(w*ratio));
    canvas.height = Math.max(1, Math.round(h*ratio));
    canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
  } finally {
    for (const track of stream.getTracks()) track.stop();
    video.srcObject = null;
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve,"image/png"));
  if (!blob || blob.size > 16*1024*1024) throw Error("截图过大，请选择较小的窗口");
  return new File([blob], "Screenshot.png", {type:"image/png"});
}
