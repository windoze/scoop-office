import { showContextMenu } from "./context-menu.mjs";

// Commands are supplied by the mounted presentation. Resolve the selection
// before opening the menu, then discard actions when the document changes.
export function showSlideContext(event, state, actions) {
  const { kind, reading, slide, index, slides, count, shape, slot, cell, clipboard } = state;
  const menu = [];
  const item = (label, fn, enabled = true, command = label) => {
    menu.push({ label, enabled, command, action: () => {
      if (enabled && actions.current()) fn();
    } });
  };
  const gap = () => menu.push(null);
  const play = () => {
    item("从当前页放映", () => actions.present(true), !!slide && !slide.hidden);
    item("从头开始放映", () => actions.present(true, true), slides.length > 0);
  };
  const notes = () => item(state.notesVisible ? "隐藏备注" : "显示备注", actions.notes);
  const paste = () => item("粘贴", actions.paste, !!clipboard);
  const tab = (name, field) => () => actions.open(name, field);
  const insert = () => item("新建幻灯片", () => actions.insertSlide(false));
  const arrange = mode => () => actions.arrange(mode);
  if (kind === "section") item(state.collapsed ? "展开节" : "折叠节", actions.fold);
  if (reading) {
    item("上一张", () => actions.step(-1), index > 0);
    item("下一张", () => actions.step(1), index + 1 < slides.length);
    notes();
    gap();
    play();
  } else if (kind === "section") {
    item("重命名节", tab("幻灯片", "节名称"));
    item("上移节", () => actions.section("up"), state.range[0] > 0);
    item("下移节", () => actions.section("down"), state.range[1] < slides.length);
    item("移除节", () => actions.section("remove"));
    gap();
    insert();
    item("从当前页放映", () => actions.present(true), !slide.hidden);
  } else if (kind === "thumbnail") {
    insert();
    item("复制幻灯片", () => actions.insertSlide(true));
    item("删除幻灯片", actions.deleteSlide, slides.length > 1);
    item(slide.hidden ? "取消隐藏" : "隐藏幻灯片", actions.hide);
    gap();
    item("前移一页", () => actions.movePage(index-1, false), index > 0);
    item("后移一页", () => actions.movePage(index+1, true), index+1 < slides.length);
    item("新建节", () => { actions.open("幻灯片"); actions.section("new"); });
    item("版式", tab("设计"));
    gap();
    play();
  } else if (kind === "strip") {
    insert();
    item("从头开始放映", () => actions.present(true, true), slides.length > 0);
  } else if (kind === "template") {
    if (slot) {
      if (actions.canText(slot) && slot.kind !== "table") item("编辑文字", tab("母版", "对象文字"));
      item("水平翻转", () => actions.slot("flipX"));
      item("垂直翻转", () => actions.slot("flipY"));
      item("删除模板对象", () => actions.slot("removeShape"));
      gap();
    }
    item("新增文本", () => actions.slot("addText", "母版文字"));
    item("新增占位符", () => actions.slot("addSlot", "内容占位符"));
    item("模板背景", tab("母版", "模板背景"));
    item("关闭母版视图", tab(""));
  } else if (kind === "page") {
    paste();
    item("全选对象", actions.selectAll, !!slide?.shapes.length);
    gap();
    item("插入文本框", () => actions.add("text"));
    item("插入图片", actions.picture);
    item("插入表格", () => actions.add("table"));
    item("插入图表", actions.addChart);
    gap();
    insert();
    item("版式", tab("设计"));
    item("设置背景", actions.background);
    notes();
    item("从当前页放映", () => actions.present(true), !!slide && !slide.hidden);
  } else {
    item("剪切", () => actions.copySelection(true));
    item("复制", () => actions.copySelection());
    paste();
    item("复制对象", actions.duplicate);
    item("删除对象", actions.removeShape);
    gap();
    if (count > 1) {
      item("左对齐", arrange("left"));
      item("顶端对齐", arrange("top"));
      item("等宽", arrange("sameWidth"));
      item("等高", arrange("sameHeight"));
      item("横向分布", arrange("distributeX"), count >= 3);
      item("纵向分布", arrange("distributeY"), count >= 3);
    } else {
      if (shape.kind === "table") {
        item("编辑单元格", tab("表格", "单元格文字"));
        if (cell.merged) item("拆分单元格", () => actions.editCell("split"));
        else item("合并单元格", () => actions.editCell("merge", "", cell.rows, cell.columns), cell.canMerge);
        item("添加行", () => actions.resizeTable(1, 0));
        item("添加列", () => actions.resizeTable(0, 1));
        item("表格格式", tab("表格"));
      } else if (shape.kind === "chart" && shape.chart) {
        item("编辑图表数据", tab("图表", "图表数据"));
        item("编辑图表标题", tab("图表", "图表标题"));
        item("切换图表类型", actions.cycleChart);
      } else if (shape.kind === "group") {
        item("编辑组内对象", tab("图表", "组内对象"));
      } else if (shape.kind === "picture" || shape.kind === "line") {
        item("左转 90°", arrange("rotateLeft"));
        item("右转 90°", arrange("rotateRight"));
        item("水平翻转", arrange("flipX"));
        item("垂直翻转", arrange("flipY"));
      } else if (actions.canText(shape)) {
        item("编辑文字", () => actions.begin(true), true, "editShape");
        item("文字颜色", actions.color);
        item("填充颜色", actions.fill);
      }
      const layer = slide.shapes.indexOf(shape);
      item("置于顶层", () => actions.layer(1,true), layer + 1 < slide.shapes.length);
      item("置于底层", () => actions.layer(-1,true), layer > 0);
    }
    item("排列", tab("排列"));
  }
  if (!reading) {
    gap();
    for (const [name, key] of [["撤销","undo"],["重做","redo"]]) {
      const button = document.getElementById("panel-" + key);
      if (button) item(name, () => button.click(), !button.disabled);
    }
  }
  return showContextMenu(event, menu);
}
