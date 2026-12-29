// The rules and edits stay in the workbook library. This form only collects input.
export function editValidation(host, range, current, reading, save) {
  const dialog = document.createElement("dialog");
  dialog.className = "sheet-validation-dialog";
  dialog.setAttribute("aria-label", "验证条件");
  dialog.innerHTML = `<form method="dialog">
    <h2></h2><p></p>
    <fieldset>
      <label>允许<select name="kind">
        <option value="whole">整数</option><option value="decimal">小数</option>
        <option value="list">列表</option><option value="date">日期</option>
        <option value="time">时间</option><option value="textLength">文本长度</option>
      </select></label>
      <label>条件<select name="operator">
        <option value="between">介于</option><option value="notBetween">不介于</option>
        <option value="equal">等于</option><option value="notEqual">不等于</option>
        <option value="greaterThan">大于</option><option value="greaterThanOrEqual">大于或等于</option>
        <option value="lessThan">小于</option><option value="lessThanOrEqual">小于或等于</option>
      </select></label>
      <label><span></span><input name="formula1" required></label>
      <label>最大值<input name="formula2"></label>
      <label class="check"><input name="allowBlank" type="checkbox">允许空白</label>
      <label>提示标题<input name="promptTitle" maxlength="32"></label>
      <label>提示内容<input name="prompt" maxlength="255"></label>
      <label>错误标题<input name="errorTitle" maxlength="32"></label>
      <label>错误信息<input name="error" maxlength="225"></label>
    </fieldset>
    <small role="alert"></small>
    <div><button value="clear" formnovalidate>清除验证</button>
    <button value="cancel" formnovalidate>取消</button><button value="save" class="primary">确定</button></div>
  </form>`;
  host.append(dialog);
  const form = dialog.querySelector("form"), fields = form.elements;
  dialog.querySelector("h2").textContent = range + " · 验证条件";
  dialog.querySelector("p").textContent = current?.hint || "输入不符合条件时，将阻止整次输入、粘贴或填充。";
  if (current) {
    for (const field of form.querySelectorAll("input, select")) {
      if (field.type === "checkbox") field.checked = !!current[field.name];
      else if (current[field.name] != null) field.value = current[field.name];
    }
  } else fields.allowBlank.checked = true;
  const unsupported = !fields.kind.value;
  dialog.querySelector("fieldset").disabled = reading || unsupported;
  form.querySelector('[value="clear"]').hidden = reading || !current;
  form.querySelector('[value="save"]').hidden = reading || unsupported;
  if (unsupported) form.querySelector("small").textContent = "此规则仅可查看或清除。";
  const update = () => {
    const kind = fields.kind.value, list = kind === "list";
    const both = !list && ["between","notBetween"].includes(fields.operator.value);
    fields.operator.parentElement.hidden = list;
    fields.formula2.parentElement.hidden = !both;
    fields.formula2.required = both;
    fields.formula1.previousElementSibling.textContent = list ? "来源" : both ? "最小值" : "比较值";
    fields.formula1.placeholder = fields.formula2.placeholder =
      ({ list: "逗号分隔或 =$A$1:$A$5", time: "09:00", date: "2026-01-01" })[kind] || "数字";
  };
  fields.kind.onchange = fields.operator.onchange = update;
  update();
  form.onsubmit = event => {
    const action = event.submitter?.value;
    if (action === "cancel" || reading) return;
    event.preventDefault();
    try {
      const data = Object.fromEntries(new FormData(form));
      save(action === "clear" ? null : { ...data, allowBlank: fields.allowBlank.checked,
        showInput: !!(data.prompt || data.promptTitle), showError: true });
      dialog.close();
    } catch (error) {
      form.querySelector("small").textContent = error.message;
    }
  };
  dialog.onclose = () => dialog.remove();
  dialog.showModal();
}
