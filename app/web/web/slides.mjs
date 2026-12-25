import { player, prepareDeck, allocate, styles, defaultTransition } from "./presentation.mjs";
import { fontPicker, syncFont, fontCSS } from "./type-controls.mjs";
import { icon } from "./icons.mjs";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const color = (value, defaultColor = "transparent") => /^[a-f0-9]{6}$/i.test(value) ? "#" + value : defaultColor;
const safeImage = src => /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(src);
const shape = (kind, x, y, width, height, options = {}) => ({
  kind, x, y, width, height, text:"", size:18, color:"1D343B", font:"Arial", fill:"", stroke:"",
  bold:false, italic:false, rotation:0, align:"left", ...options
});
const page = (name = "", background = "FFFFFF", notes = "", shapes = []) => ({ name, background, notes, hidden:false, shapes });
const positions = new WeakMap();

// The sample uses exactly the same editable objects as an opened file.
export function slideExample(blank = false) {
  const deck = { width:960, height:540, slides:[page()] };
  if (blank) return deck;
  const ink = "1D363B", rust = "C65133", paper = "FAF7EF", teal = "48887C", sand = "DBB171";
  const box = (x, y, w, h, fill) => shape("rect", x, y, w, h, { fill });
  const dot = (x, y, d, fill) => shape("ellipse", x, y, d, d, { fill });
  const label = (text, x, y, w, size, color = ink, bold = false) =>
    shape("text", x, y, w, size * 1.31 + 8, { text, size, color, bold });
  const footer = n => [
    box(54, 470, 852, 1, "BDC2B9"), label("河岸街区研究小组", 48, 482, 280, 13),
    label("0" + n + "   /   03", 838, 482, 100, 13, ink, true)
  ];
  deck.slides = [
    page("沿河而行", paper, "从一条河岸步道出发，看看日常步行中有哪些值得保留的停留点。", [
      label("FIELD NOTES    /    01", 48, 47, 310, 14, rust, true),
      label("沿河而行", 43, 152, 450, 76, ink, true),
      label("一公里河岸的步行观察", 48, 264, 434, 25),
      box(55, 366, 50, 5, rust),
      dot(609, 54, 238, "E86D48"), box(511, 257, 69, 90, sand),
      box(580, 157, 80, 190, "396860"), box(660, 230, 46, 117, ink),
      box(706, 193, 124, 154, "EDCC90"), box(830, 260, 70, 87, "8FBCAF"),
      box(601, 180, 9, 98, paper), box(629, 180, 9, 98, paper), box(511, 347, 389, 17, ink),
      box(544, 376, 306, 8, teal), box(600, 399, 244, 7, "8FBCAF"), box(714, 421, 94, 4, teal),
      ...footer(1)
    ]),
    page("三处停留点", paper, "分别介绍桥下、林荫道和码头的步行体验。", [
      label("WALKING ROUTE    /    02", 48, 44, 345, 14, rust, true),
      label("三处值得停留的地方", 45, 91, 850, 44, ink, true),
      box(78, 246, 774, 3, "BBC8C1"),
      ...[["桥下广场","宽阔的平台，适合等人。",rust], ["林荫步道","树荫下，步速慢了下来。",teal],
        ["老码头","临水的长椅可以看日落。",ink]].flatMap(([heading, body, fill], i) => {
        const x = 54 + i * 296;
        return [dot(x, 221, 52, fill), label("0" + (i+1), x+8, 230, 52, 17, "FFFFFF", true),
          label(heading, x-6, 275, 255, 26, ink, true), label(body, x-6, 323, 270, 17)];
      }),
      ...footer(2)
    ]),
    page("观察记录", paper, "示例记录来自三段步道，在演示前可双击修改。", [
      label("OBSERVATIONS    /    03", 48, 44, 320, 14, rust, true),
      label("哪里更适合坐下来？", 45, 91, 850, 44, ink, true),
      label("有遮阴的座位占比", 48, 178, 372, 19),
      ...[["桥下广场",84,rust],["林荫步道",72,teal],["老码头",35,sand]].flatMap(([name, n, fill], i) => {
        const y = 243 + i * 64;
        return [label(name, 48, y-6, 145, 19), box(204, y, 562, 24, "E6E6DB"),
          box(204, y, n*5.62, 24, fill), label(n+"%", 784, y-6, 120, 19, ink, true)];
      }),
      ...footer(3)
    ])
  ];
  return deck;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderShape(item, index, mediaUrl) {
  const node = el("div", "sl-object");
  node.dataset.shape = index;
  const align = ["left","center","right","justify"].includes(item.align) ? item.align : "left";
  Object.assign(node.style, {
    left:item.x + "px", top:item.y + "px",
    width: Math.max(item.width, 1) + "px", height: Math.max(item.height, 1) + "px",
    transform:(item.rotation?"rotate("+item.rotation+"deg)":"") + (["line","picture"].includes(item.kind)&&(item.flipX||item.flipY)?" scale("+(item.flipX?-1:1)+","+(item.flipY?-1:1)+")":""), backgroundColor:color(item.fill),
    boxShadow:item.stroke ? "inset 0 0 0 1px " + color(item.stroke) : "",
    borderRadius:item.kind === "ellipse" ? "50%" : item.kind === "roundRect" ? "12px" : "",
    color:color(item.color,"#1d343b"), fontFamily:fontCSS(item.font || "Arial"), textDecoration:item.underline?"underline":"none",
    fontSize:clamp(item.size || 18,1,1000) + "px", fontWeight:item.bold ? "700" : "400",
    fontStyle:item.italic ? "italic" : "normal", textAlign:align
  });
  if (item.kind === "picture" || item.kind === "object") {
    const placeholder = el("div", "sl-passive", item.label || item.text || (item.kind === "picture" ? "图片" : "嵌入对象"));
    node.append(placeholder);
    const src = mediaUrl || (item.image && safeImage(item.image) ? item.image : "");
    if (src) {
      const pic = new Image();
      pic.draggable = false;
      pic.alt = item.label || "";
      pic.onload = () => placeholder.replaceWith(pic);
      pic.src = src;
    }
  } else if (item.kind === "table") {
    const table = el("table", "sl-table");
    for (const row of item.text.split("\n")) {
      const tr = table.insertRow();
      for (const cell of row.split("\t")) tr.insertCell().textContent = cell;
    }
    node.append(table);
  } else if (item.kind === "line") {
    const line = el("span", "sl-line");
    const width = Math.max(0, item.width), height = Math.max(0, item.height);
    line.style.backgroundColor = color(item.stroke,"#536a6f");
    line.style.width = Math.hypot(width,height) + "px";
    line.style.transform = "rotate(" + Math.atan2(height,width) + "rad)";
    node.append(line);
  } else if (item.text) node.append(el("div", "sl-label", item.bullet?item.text.split("\n").map(s=>item.bullet+" "+s).join("\n"):item.text));
  return node;
}

export function mountSlides({host, toolbar, model, media = [], reading, change, notify}) {
  const links = new Map();
  function drawShape(item, index) {
    const id = item.media;
    if (Number.isInteger(id) && media[id] instanceof Blob && !links.has(id)) {
      links.set(id, URL.createObjectURL(media[id]));
    }
    return renderShape(item, index, links.get(id));
  }
  const { width, height, slides } = prepareDeck(model);
  const abort = new AbortController();
  const { signal } = abort;
  let index = positions.get(model) || 0, selected, editing, gesture, scale = 1, playing = false;
  let writing = false, thumbs = [];
  const slide = () => slides[index];
  const control = (text, title, fn, symbol, cls = "") => {
    const b = el("button", "sl-btn " + cls, text);
    b.type = "button";
    b.title = title;
    b.setAttribute("aria-label", title);
    if (symbol) b.prepend(icon(symbol));
    if (symbol && !text) b.classList.add('icon-only');
    b.onclick = fn;
    return b;
  };
  const tool = (...args) => {
    const b = control(...args);
    toolbar.append(b);
    return b;
  };
  const divider = () => toolbar.append(el("span","sep"));
  const root = el("div","sl-work");
  const rail = el("div","sl-rail");
  const list = el("div","sl-list");
  const heading = el("div","sl-head","幻灯片");
  const total = el("span","sl-total");
  heading.append(total);
  rail.append(heading, list);
  const pane = el("div","sl-pane");
  const stage = el("div","sl-stage");
  stage.tabIndex = 0;
  stage.setAttribute("aria-label","幻灯片画布");
  const frame = el("div","sl-frame");
  const canvas = el("div","sl-canvas");
  const bottom = el("div","sl-bottom");
  const notes = el("textarea","sl-notes");
  notes.placeholder = "单击添加演讲者备注";
  notes.setAttribute("aria-label","演讲者备注");
  notes.readOnly = reading;
  notes.hidden = reading;
  const count = el("span","sl-position");
  const prev = control("‹","上一张",() => step(-1));
  const next = control("›","下一张",() => step(1));
  const toggle = control("备注","显示或收起备注", () => {
    notes.hidden = !notes.hidden;
    toggle.setAttribute("aria-pressed",!notes.hidden);
  });
  toggle.setAttribute("aria-pressed",!notes.hidden);
  const help = el("span","sl-help",reading ? "只读浏览" : "双击编辑文字，拖动调整位置");
  const exit = control("退出放映","退出放映",() => present(false),"close");
  const play = tool("放映","从当前页放映",() => present(true),null,"sl-play");
  bottom.append(prev, count, next, el("span","space"), help, toggle, exit);
  frame.append(canvas);
  stage.append(frame);
  pane.append(stage,notes,bottom);
  root.append(rail,pane);
  host.replaceChildren(root);
  const readonly = () => reading || playing;
  const canText = item => item && !["object","picture","line"].includes(item.kind);
  const controls = [];
  let removeSlide, copySlide, size, family, bold, italic, underline, ink, fill, background;
  let clipboard;
  const multiple=new Set();
  const selection=()=>selected?(slide()?.shapes||[]).filter(s=>s===selected||multiple.has(s)):[];
  function selectAll(){
    if(readonly())return;
    for(const s of slide()?.shapes||[])multiple.add(s);
    mark(slide()?.shapes[0],true);
  }
  function shiftShapes(item,x,y){
    const targets=selection();
    if(targets.length<2)return patch(item,{x,y});
    batch(targets.map(s=>[s,{x:s.x+x-item.x,y:s.y+y-item.y}]));
  }
  function positionSet(axis,mode){
    const targets=selection(),dim=axis==="x"?"width":"height";
    if(!targets.length)return;
    if(targets.length===1)return patch(selected,{[axis]:((axis==="x"?width:height)-selected[dim])*mode});
    const first=Math.min(...targets.map(s=>s[axis])),last=Math.max(...targets.map(s=>s[axis]+s[dim]));
    if(mode==="space"){
      if(targets.length<3)return;
      let cursor=first;
      const gap=(last-first-targets.reduce((n,s)=>n+s[dim],0))/(targets.length-1);
      batch(targets.sort((a,b)=>a[axis]-b[axis]).map(s=>{
        const value=cursor;
        cursor+=gap+s[dim];
        return [s,{[axis]:value}];
      }));
    }else batch(targets.map(s=>[s,{[axis]:first+mode*(last-first-s[dim])}]));
  }
  function resizeTable(dr,dc){
    if(selected?.kind!=="table")return;
    const lines=selected.text.split("\n").map(row=>row.split("\t"));
    const rows=lines.length+dr,cols=Math.max(...lines.map(row=>row.length))+dc;
    if(rows<1||cols<1||rows*cols>10000)return notify("表格须保留至少一行一列，最多 10,000 格");
    patch(selected,{formatted:true,text:Array.from({length:rows},(_,i)=>Array.from({length:cols},(_,j)=>lines[i]?.[j]||"").join("\t")).join("\n")});
  }
  function options() {
    showTools();
    play.disabled = !slide();
    if (reading) return;
    for (const [node, textOnly] of controls) node.disabled = !selected || (textOnly && !canText(selected));
    syncFont(family,selected?.font || "Arial");
    underline.setAttribute("aria-pressed",!!selected?.underline);
    size.value = selected ? Math.round(selected.size * 10) / 10 : "";
    bold.setAttribute("aria-pressed",!!selected?.bold);
    italic.setAttribute("aria-pressed",!!selected?.italic);
    ink.value = color(selected?.color,"#1D343B");
    fill.value = color(selected?.fill,"#FFFFFF");
    background.value = color(slide()?.background,"#FFFFFF");
    background.disabled = !slide();
    copySlide.disabled = !slide();
    removeSlide.disabled = slides.length < 2;
  }
  function patch(target, values) {
    if (readonly() || !target || Object.keys(values).every(k => values[k] === target[k])) return;
    const changes = Object.entries(values).filter(([key,value])=>value!==target[key]);
    const prior = Object.fromEntries(changes.map(([key]) => [key, target[key]]));
    const next = Object.fromEntries(changes);
    change(() => Object.assign(target,next), () => Object.assign(target,prior), {page:slide(),target,keys:Object.keys(next)});
  }
  function format(values) {
    const targets=selection().filter(canText);
    if(targets.length===1)patch(targets[0],{...values,formatted:true});
    else if(targets.length>1)batch(targets.map(s=>[s,{...values,formatted:true}]));
  }
  function editValue(target,values) {
    // Keep native composition and caret state while the host records history.
    writing = true;
    try { patch(target,values); } finally { writing = false; }
  }
  notes.oninput = () => editValue(slide(),{notes:notes.value});
  function insertSlide(copy) {
    if (readonly()) return;
    const at = slide() ? index + 1 : 0;
    // Source IDs address the immutable imported data, including passive objects.
    const added = copy && slide() ? structuredClone(slide()) : {
      ...page("",model.theme.colors[1]), transition:defaultTransition(), animations:[],
      section:slide()?.section||"",sectionName:slide()?.sectionName||"",layout:"blank",layoutName:"空白"
    };
    added.uid=allocate(model,"slide");
    selected = undefined;
    index = at;
    change(() => slides.splice(at,0,added), () => slides.splice(at,1));
    reveal();
  }
  function deleteSlide() {
    if (readonly() || slides.length <= 1) return;
    const at = index, old = slide();
    selected = undefined;
    change(() => slides.splice(at,1), () => slides.splice(at,0,old));
    reveal();
  }
  function removeShape() {
    if (readonly() || !selected) return;
    const chosen=selection();
    if(chosen.length>1){
      const ids=new Set(chosen.map(s=>s.uid)),p=slide();
      mark(undefined);
      return batch([[p,{shapes:p.shapes.filter(s=>!ids.has(s.uid)),animations:p.animations.filter(f=>!ids.has(f.target))}]]);
    }
    const list = slide().shapes, prior = selected, at = list.indexOf(prior);
    selected = undefined;
    const p=slide(),fx=p.animations;
    const keep=fx.filter(f=>f.target!==prior.uid);
    const animated=keep.length!==fx.length;
    if (at >= 0) change(() => {list.splice(at,1);if(animated)p.animations=keep;},
      () => {list.splice(at,0,prior);if(animated)p.animations=fx;});
  }
  function addShape(item, edit = false) {
    if (readonly()) return;
    if (!slide()) insertSlide(false);
    const list = slide().shapes, at = list.length;
    multiple.clear();item.uid=allocate(model,"shape");
    selected = item;
    change(() => list.push(item), () => list.splice(at,1));
    if (edit) begin(true);
    else stage.focus({preventScroll:true});
  }
  function add(kind) {
    if(kind==="table")return addShape(shape("table",width*.28,height*.35,width*.44,height*.3,{text:"项目\t数值\n示例\t100",size:18}));
    if(kind==="line")return addShape(shape("line",width*.35,height*.4,width*.3,height*.2,{stroke:"44637e"}));
    const text = kind === "text";
    const w = width*(text ? .4 : .2), h = text ? Math.max(height*.1,46) : Math.min(w,height*.25);
    addShape(shape(kind, (width-w)/2, (height-h)/2, w, h, text ?
      {text:"输入文字",size:24} : {fill:"E8AC79"}),text);
  }
  function copyItem(item) {
    if(Array.isArray(item)){
     if(!item.length)return;
     if(item.length===1)return copyItem(item[0]);
     const next=item.map(s=>({...structuredClone(s),x:s.x+12,y:s.y+12,uid:allocate(model,"shape"),placeholder:"",placeholderIndex:0}));
     multiple.clear();next.forEach(s=>multiple.add(s));selected=next[0];
     return patch(slide(),{shapes:[...slide().shapes,...next]});
    }
    const copy = structuredClone(item);
    copy.x += 12;
    copy.y += 12;
    addShape(copy);
  }
  const file = el("input");
  file.type = "file";
  file.accept = "image/png,image/jpeg";
  file.hidden = true;
  file.onchange = () => {
    const source = file.files[0], target = slide();
    file.value = "";
    if (!source) return;
    if (source.size > 16 * 1024 * 1024 || !["image/png","image/jpeg"].includes(source.type))
      return notify("请选择不超过 16 MiB 的 PNG 或 JPEG 图片");
    const reader = new FileReader();
    reader.onerror = () => notify("读取图片失败");
    reader.onload = async () => {
      if (signal.aborted) return;
      const img = new Image();
      img.src = reader.result;
      try { await img.decode(); } catch { notify("无法解码图片"); return; }
      if (signal.aborted || target !== slide()) return;
      const factor = Math.min(width*.7 / img.naturalWidth, height*.7 / img.naturalHeight, 1);
      const w = img.naturalWidth*factor, h = img.naturalHeight*factor;
      addShape(shape("picture",(width-w)/2,(height-h)/2,w,h,{image:img.src,insertedImage:img.src}));
    };
    reader.readAsDataURL(source);
  };
  if (!reading) {
    tool("新建页","新建幻灯片",() => insertSlide(false),"plus");
    copySlide = tool("","复制当前幻灯片",() => insertSlide(true),"copyPage");
    removeSlide = tool("","删除当前幻灯片",deleteSlide,"removePage");
    divider();
    tool("","插入文本框",() => add("text"),"textbox");
    tool("","插入矩形",() => add("rect"),"rect");
    tool("","插入椭圆",() => add("ellipse"),"ellipse");
    tool("","插入图片",() => file.click(),"image");
    toolbar.append(file);
    divider();
    family = fontPicker(font=>format({font}));
    toolbar.append(family);
    size = el("input","sl-size");
    Object.assign(size,{type:"number",min:1,max:400,step:"any",title:"字号（磅）",placeholder:"字号"});
    size.setAttribute("aria-label","字号（磅）");
    size.onchange = () => { if (+size.value>0) format({size:clamp(+size.value,1,400)}); else options(); };
    toolbar.append(size);
    bold = tool("","加粗",() => format({bold:!selected.bold}),"加粗","sl-bold");
    italic = tool("","斜体",() => format({italic:!selected.italic}),"斜体","sl-italic");
    underline = tool("","下划线",() => format({underline:!selected.underline}),"下划线");
    controls.push([family,true],[size,true],[bold,true],[italic,true],[underline,true]);
    for (const [label,align] of [["居左","left"],["居中","center"],["居右","right"]]) {
      controls.push([tool("",label,() => format({align}),label),true]);
    }
    function swatch(title, fn) {
      const label = el("label","sl-swatch",title), color = el("input");
      Object.assign(color,{ type:"color",title });
      color.setAttribute("aria-label",title);
      color.onchange = () => fn(color.value.slice(1).toUpperCase());
      label.append(color);
      toolbar.append(label);
      return color;
    }
    ink = swatch("字色",color => format({color}));
    fill = swatch("填充",fill => patch(selected,{fill}));
    controls.push([ink,true],[fill,false],[tool("","清除填充",() => patch(selected,{fill:""}),"clear"),false]);
    background = swatch("背景",background => patch(slide(),{background}));
    controls.push([tool("","删除所选对象",removeShape,"删除对象"),false]);
  }

  const nav = el("div", "sl-design");
  const tools = el("div", "sl-options");
  const railTabs = el("div", "sl-tabs");
  let tab = "",
    focusEffect = -1;
  const collapsed = new Set();
  const groups = ["章节","设计","排列","对象","表格","切换","动画","放映"];
  const playback = player(frame, canvas, slide, () => step(1));
  const speaker = el("div", "sl-speaker");
  speaker.hidden = true;
  stage.append(speaker);
  function blank(enabled) {
    playback.pause(enabled);
    root.classList.toggle("sl-black", enabled);
  }
  let anchor = slide()?.uid;
  function batch(updates) {
    if (readonly()) return;
    updates = updates.map(([item, props]) => [
      item,
      Object.fromEntries(Object.entries(props).filter(([key, value]) => item[key] !== value)),
    ]);
    const before = updates.map(([item, props]) => [
      item,
      Object.fromEntries(Object.keys(props).map((k) => [k, item[k]])),
    ]);
    const set = (values) => {
      for (const [item, props] of values) Object.assign(item, props);
    };
    change(
      () => set(updates),
      () => set(before)
    );
  }
  function range(at = index) {
    let a = at,
      b = at + 1;
    const key = slides[at].section;
    while (a > 0 && slides[a - 1].section === key) a--;
    while (b < slides.length && slides[b].section === key) b++;
    return [a, b];
  }
  function section(action, name) {
    if (!slide() || readonly()) return;
    const [a, b] = range(),
      rows = slides.slice(a, b);
    const guid = () => "{" + crypto.randomUUID().toUpperCase() + "}";
    if (action === "new") {
      const existing = guid(),
        added = guid();
      batch(
        slides.flatMap((p, i) =>
          i >= index && i < b
            ? [[p, { section: added, sectionName: "新节 " + (index + 1) }]]
            : !p.section
              ? [[p, { section: existing, sectionName: "默认节" }]]
              : []
        )
      );
      tools.querySelector("input")?.select();
    } else if (action === "rename" && name.trim()) {
      batch(rows.map((p) => [p, { sectionName: name.trim() }]));
    } else if (action === "remove") {
      const adjacent = slides[a - 1] ?? slides[b];
      batch(
        rows.map((p) => [p, { section: adjacent?.section || "", sectionName: adjacent?.sectionName || "" }])
      );
    } else if (action === "up" || action === "down") {
      const up = action === "up";
      if (up ? !a : b === slides.length) return;
      const dest = up ? range(a - 1)[0] : range(b)[1] - (b - a);
      const move = (from, to) => {
        const current = slide();
        slides.splice(to, 0, ...slides.splice(from, b - a));
        index = slides.indexOf(current);
      };
      change(
        () => move(a, dest),
        () => move(dest, a)
      );
    }
  }
  function movePage(d) {
    const at = index,
      to = index + d;
    if (!slides[to]) return;
    const across = slides[at].section !== slides[to].section;
    const swap = () => {
      const x = slides[at],
        y = slides[to];
      if (across) {
        [x.section, y.section] = [y.section, x.section];
        [x.sectionName, y.sectionName] = [y.sectionName, x.sectionName];
      }
      [slides[at], slides[to]] = [y, x];
      index = index === at ? to : index === to ? at : index;
    };
    change(swap, swap);
  }
  function design(theme) {
    const updates = [[model, { theme }]];
    for (const p of slides) {
      updates.push([p, { background: theme.colors[1] }]);
      p.shapes.forEach((s, i) => {
        const slot = model.theme.colors.indexOf(s.fill);
        const value = {};
        if (s.fill) value.fill = theme.colors[slot < 0 ? 4 + (i % 6) : slot];
        if (s.stroke) value.stroke = theme.colors[4];
        if (canText(s)) {
          const heading = ["title", "ctrTitle"].includes(s.placeholder) || s.size >= 30;
          Object.assign(value, {
            font: heading ? theme.heading : theme.body,
            color: s.fill ? "FFFFFF" : theme.colors[heading ? 2 : 0],
            formatted: true,
          });
        }
        updates.push([s, value]);
      });
    }
    batch(updates);
  }
  const layouts = {
    title: "标题幻灯片",
    obj: "标题和内容",
    twoObj: "两栏内容",
    titleOnly: "仅标题",
    blank: "空白",
  };
  function layout(kind) {
    const page = slide(),
      slots = { title: 2, obj: 2, twoObj: 3, titleOnly: 1, blank: 0 }[kind];
    const title = kind === "title",
      two = kind === "twoObj",
      items = [...page.shapes];
    const updates = [];
    let i = 0;
    function place(s) {
      const first = i === 0,
        third = i === 2;
      updates.push([
        s,
        {
          placeholder: first ? (title ? "ctrTitle" : "title") : title ? "subTitle" : "body",
          placeholderIndex: i++,
          x: width * (third ? 0.52 : 0.07),
          y: height * (title ? (first ? 0.31 : 0.54) : first ? 0.07 : 0.27),
          width: width * (two && !first ? 0.41 : 0.86),
          height: height * (first ? 0.17 : title ? 0.19 : 0.63),
          align: title ? "center" : "left",
          formatted: true,
        },
      ]);
    }
    for (const s of items) {
      if (i < slots && s.kind === "text") place(s);
      else if (s.placeholder) updates.push([s, { placeholder: "", placeholderIndex: 0 }]);
    }
    while (i < slots) {
      const item = shape("text", 0, 0, 100, 100, {
        uid: allocate(model, "shape"),
        text: i ? (title ? "副标题" : "内容") : "标题",
        size: i ? 22 : 36,
        bold: !i,
        font: i ? model.theme.body : model.theme.heading,
        color: model.theme.colors[0],
      });
      items.push(item);
      place(item);
    }
    updates.push([
      page,
      {
        layout: kind,
        layoutName: layouts[kind],
        ...(items.length === page.shapes.length ? {} : { shapes: items }),
      },
    ]);
    batch(updates);
  }
  function layer(delta,edge=false){
    if(!selected||readonly())return;
    const objects=slide().shapes,from=objects.indexOf(selected);
    const to=edge?(delta<0?0:objects.length-1):from+delta;
    if(from===to||from<0||to<0||to>=objects.length)return;
    // Keep the array identity held by add/remove history. Shape ids and animation targets stay intact.
    const move=(i,j)=>objects.splice(j,0,...objects.splice(i,1));
    change(()=>move(from,to),()=>move(to,from));
  }
  function showTools() {
    tools.replaceChildren();
    tools.hidden = !tab;
    for (const b of railTabs.children) b.setAttribute("aria-pressed", b.textContent === tab);
    if (!tab || !slide()) return;
    const p = slide(),
      t = p.transition;
    const button = (name, action, active = false, disabled = false) => {
      const item = control(name, name, action);
      item.disabled = disabled;
      item.setAttribute("aria-pressed", active);
      tools.append(item);
      return item;
    };
    const input = (name, value, action, type = "number") => {
      const label = el("label", "", name);
      const node = el("input");
      node.type = type;
      node.value = value;
      node.setAttribute("aria-label", name);
      if (type === "number") {
        node.min = 0;
        node.max = 600000;
        node.step = 50;
      }
      node.onchange = () => {
        if (node.checkValidity() && node.value !== "") action(type === "number" ? +node.value : node.value);
      };
      node.onkeydown = (e) => {
        if (e.key === "Enter") node.blur();
      };
      label.append(node);
      tools.append(label);
    };
    const choose = (label, pairs, value, action) => {
      const select = el("select");
      select.title = label;
      select.setAttribute("aria-label", label);
      for (const [k, title] of Object.entries(pairs)) select.add(new Option(title, k));
      select.value = value;
      select.onchange = () => action(select.value);
      tools.append(select);
    };
    if (tab === "章节") {
      button("新建节", () => section("new"));
      if (p.section) {
        const [a, b] = range();
        input("节名称", p.sectionName, (v) => section("rename", v), "text");
        button("上移节", () => section("up"), false, !a);
        button("下移节", () => section("down"), false, b === slides.length);
        button("移除节", () => section("remove"));
      }
      button("上移页", () => movePage(-1), false, index === 0);
      button("下移页", () => movePage(1), false, index === slides.length - 1);
      button("隐藏幻灯片", () => patch(p, { hidden: !p.hidden }), p.hidden);
    }
    if (tab === "设计") {
      for (const style of styles) {
        const b = button(style.name, () => design(style), style.name === model.theme.name);
        b.classList.add("sl-theme");
        b.style.setProperty(
          "--swatch",
          style.colors
            .slice(4, 7)
            .map((x) => "#" + x)
            .join(",")
        );
      }
      tools.append(el("span", "sep"), el("span", "", "版式"));
      for (const [kind, label] of Object.entries(layouts)) button(label, () => layout(kind), p.layout === kind);
    }
    if (tab === "切换") {
      const update = (values) => patch(p, { transition: { ...t, ...values } });
      for (const [effect, name] of Object.entries({
        none: "无",
        fade: "淡化",
        push: "推进",
        wipe: "擦除",
        cover: "覆盖",
      }))
        button(name, () => update({ effect }), t.effect === effect);
      choose("方向", { l: "向左", r: "向右", u: "向上", d: "向下" }, t.direction, (direction) =>
        update({ direction })
      );
      input("时长 ms", t.duration, (duration) => update({ duration }));
      button("单击换页", () => update({ click: !t.click }), t.click);
      button("自动换页", () => update({ advance: t.advance < 0 ? 3000 : -1 }), t.advance >= 0);
      if (t.advance >= 0) input("等待 ms", t.advance, (advance) => update({ advance }));
      button("应用到全部", () => batch(slides.map((s) => [s, { transition: { ...t } }])));
    }
    if (tab === "动画") {
      const fx = p.animations;
      if (fx[focusEffect]?.target !== selected?.uid)
        focusEffect = fx.findLastIndex((a) => a.target === selected?.uid);
      const i = focusEffect,
        active = fx[i];
      const types = { appear: "出现", fade: "淡化", fly: "飞入", wipe: "擦除", zoom: "缩放" };
      function set(animations, at) {
        focusEffect = at;
        patch(p, { animations });
      }
      for (const [effect, name] of Object.entries(types))
        button(
          name,
          () =>
            set(
              [...fx, { target: selected.uid, effect, trigger: "click", delay: 0, duration: 500, exit: false }],
              fx.length
            ),
          false,
          !selected
        );
      if (fx.length)
        choose(
          "动画顺序",
          Object.fromEntries(fx.map((a, j) => [j, j + 1 + " · " + types[a.effect] + " · 对象 " + a.target])),
          i,
          (j) => {
            focusEffect = +j;
            mark(p.shapes.find((s) => s.uid === fx[j].target));
          }
        );
      if (active) {
        const update = (props) => set(fx.with(i, { ...active, ...props }), i);
        choose(
          "开始方式",
          { click: "单击时", with: "与上一动画同时", after: "上一动画之后" },
          active.trigger,
          (trigger) => update({ trigger })
        );
        button("退出", () => update({ exit: !active.exit }), active.exit);
        input("时长 ms", active.duration, (duration) => update({ duration: Math.max(1, duration) }));
        input("延迟 ms", active.delay, (delay) => update({ delay }));
        const move = (d) => set(fx.with(i, fx[i + d]).with(i + d, active), i + d);
        button("提前", () => move(-1), false, !i);
        button("推后", () => move(1), false, i === fx.length - 1);
        button("删除动画", () =>
          set(
            fx.filter((_, j) => i !== j),
            -1
          )
        );
      } else tools.append(el("span", "sl-tip", selected ? "选择效果添加动画" : "请先选择幻灯片中的对象"));
    }
    if(tab==="对象"){
      const chosen=selection(),off=!chosen.length;
      button("全选对象",selectAll);
      button("直线",()=>add("line"));
      for(const [name,prop] of [["水平翻转","flipX"],["垂直翻转","flipY"]])button(name,()=>batch(chosen.map(s=>[s,{[prop]:!s[prop]}])),!!selected?.[prop],off);
      button("项目符号",()=>format({bullet:selected?.bullet?"":"•"}),!!selected?.bullet,!canText(selected));
      button("无轮廓",()=>batch(chosen.map(s=>[s,{stroke:""}])),false,off);
      if(!off)input("轮廓",color(selected.stroke,"#365b75"),v=>batch(chosen.map(s=>[s,{stroke:v.slice(1).toUpperCase()}])),"color");
      for(const [name,axis] of [["横向分布","x"],["纵向分布","y"]])button(name,()=>positionSet(axis,"space"),false,chosen.length<3);
      for(const [name,key] of [["等宽","width"],["等高","height"]])button(name,()=>batch(chosen.map(s=>[s,{[key]:chosen[0][key]}])),false,chosen.length<2);
      tools.append(el("span","sl-tip",chosen.length>1?"已选 "+chosen.length+" 个对象":"Shift + 单击可多选"));
    }
    if(tab==="表格"){
      const off=selected?.kind!=="table";
      button("插入表格",()=>add("table"));
      for(const [name,r,c] of [["添加行",1,0],["删除末行",-1,0],["添加列",0,1],["删除末列",0,-1]])button(name,()=>resizeTable(r,c),false,off);
      button("编辑内容",()=>begin(true),false,off);
      tools.append(el("span","sl-tip","双击编辑，Tab 分列，回车分行"));
    }
    if(tab==="排列"){
      const i=p.shapes.indexOf(selected),item=selected;
      const off=i<0;
      button("上移一层",()=>layer(1),false,off||i===p.shapes.length-1);
      button("下移一层",()=>layer(-1),false,i<=0);
      button("置于顶层",()=>layer(1,true),false,off||i===p.shapes.length-1);
      button("置于底层",()=>layer(-1,true),false,i<=0);
      tools.append(el("span","sep"));
      for(const [name,axis,k] of [["左对齐","x",0],["水平居中","x",.5],["右对齐","x",1],["顶端对齐","y",0],["垂直居中","y",.5],["底端对齐","y",1]]){
        const value=off?0:((axis==="x"?width-item.width:height-item.height)*k);
        button(name,()=>positionSet(axis,k),!off&&selection().length===1&&item[axis]===value,off);
      }
      tools.append(el("span","sep"));
      button("左转 90°",()=>batch(selection().map(s=>[s,{rotation:(s.rotation||0)-90}])),false,off);
      button("右转 90°",()=>batch(selection().map(s=>[s,{rotation:(s.rotation||0)+90}])),false,off);
      if(off)tools.append(el("span","sl-tip","选择对象后按幻灯片边缘或中心对齐"));
    }
    if (tab === "放映") {
      button("从头开始", () => present(true, true));
      button("从当前页开始", () => present(true));
      tools.append(el("span", "sl-tip", "F5 从头开始 · Shift + F5 当前页 · B 黑屏 · N 备注 · Esc 退出"));
    } else button("预览", () => present(true));
  }
  for (const label of reading ? ["放映"] : groups) {
    const b = control(label, label, () => {
      tab = tab === label ? "" : label;
      showTools();
    });
    railTabs.append(b);
  }
  nav.append(railTabs, tools);
  pane.prepend(nav);

  function paint(board, current, interactive = false) {
    board.replaceChildren();
    board.style.width = width + "px";
    board.style.height = height + "px";
    board.style.backgroundColor = color(current?.background,"#fff");
    current?.shapes.forEach((item, i) => {
      const node = drawShape(item,i);
      if (interactive && !readonly()) {
        node.setAttribute("aria-label",item.label || item.text.slice(0,80) || item.kind);
        const handle = el("div","sl-handle");
        handle.dataset.resize = "1";
        node.append(handle);
      }
      board.append(node);
    });
  }
  function preview(holder) {
    const page = slides[Number(holder.dataset.thumb)];
    const inner = holder.querySelector(".sl-mini");
    if (!page || inner.firstElementChild) return;
    const board = el("div","sl-canvas");
    paint(board,page);
    board.style.transform = "scale(" + inner.clientWidth/width + ")";
    inner.append(board);
  }
  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const item = entry.target;
      if (entry.isIntersecting) preview(item);
      else item.querySelector(".sl-mini").replaceChildren();
    }
  }, {root:list, rootMargin:"180px"});
  let railKey;
  function previews() {
    const next=JSON.stringify(slides.map(s=>[s.uid,s.section,s.sectionName,s.hidden]));
    if (railKey!==next || thumbs.length !== slides.length || thumbs.some((item,i) => item.slide !== slides[i])) {
      railKey=next;
      visibility.disconnect();
      list.replaceChildren();
      thumbs = slides.map((s,i) => {
        const btn = control("", "第 " + (i+1) + " 张" + (s.name ? " · " + s.name : ""), () => go(i), null,"sl-thumb");
        const mini = el("span","sl-mini");
        mini.style.aspectRatio = width + "/" + height;
        btn.dataset.thumb = i;
        btn.classList.toggle("sl-hidden",!!s.hidden);
        btn.slide = s;
        btn.append(el("span","sl-index",i+1),mini);
        if(s.section && slides[i-1]?.section!==s.section){
          const fold=control((collapsed.has(s.section)?"▸ ":"▾ ")+s.sectionName,s.sectionName,()=>{
            if(collapsed.has(s.section))collapsed.delete(s.section);else collapsed.add(s.section);
            railKey=undefined;
            previews();
          },null,"sl-section");
          fold.setAttribute("aria-expanded",!collapsed.has(s.section));
          list.append(fold);
        }
        btn.hidden=collapsed.has(s.section);
        list.append(btn);
        visibility.observe(btn);
        return btn;
      });
    }
    for (let i=0;i<thumbs.length;i++) {
      const btn = thumbs[i];
      btn.setAttribute("aria-current",i===index);
      const mini = btn.querySelector(".sl-mini");
      if (mini.firstElementChild) {
        mini.replaceChildren();
        preview(btn);
      }
    }
    total.textContent = slides.length;
  }
  function resize() {
    const gap = playing ? 0 : stage.clientWidth < 600 ? 12 : 32;
    scale = Math.max(.001,Math.min((stage.clientWidth-gap*2)/width,(stage.clientHeight-gap*2)/height));
    frame.style.width = width * scale + "px";
    frame.style.height = height * scale + "px";
    canvas.style.transform = "scale(" + scale + ")";
    canvas.style.setProperty("--sl-unit",1/scale+"px");
    for (const holder of list.querySelectorAll(".sl-mini:has(.sl-canvas)")) {
      holder.firstElementChild.style.transform = "scale(" + holder.clientWidth / width + ")";
    }
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(stage);
  resizeObserver.observe(rail);
  function updateStatus() {
    prev.disabled = !playing && index<=0;
    next.disabled = !playing && index>=slides.length-1;
    count.textContent = (slides.length ? index+1 : 0) + " / " + slides.length;
    options();
  }
  function mark(item,preserve=false){
    if(!preserve||!item)multiple.clear();
    selected=item;
    if(item)multiple.add(item);
    const shapes=slide()?.shapes||[];
    for(const s of multiple)if(!shapes.includes(s))multiple.delete(s);
    for(const n of canvas.querySelectorAll(".sl-object"))n.classList.toggle("sl-selected",multiple.has(shapes[+n.dataset.shape]));
    options();
  }
  function refresh() {
    index = clamp(index,0,Math.max(slides.length-1,0));
    positions.set(model,index);
    anchor=slide()?.uid;
    if (writing) {
      const small = thumbs[index]?.querySelector(".sl-mini .sl-canvas");
      if (small && editing) {
        const i = slide().shapes.indexOf(selected);
        if (i >= 0) small.children[i]?.replaceWith(drawShape(selected,i));
      }
      return;
    }
    gesture = undefined;
    editing = undefined;
    if (!slide()?.shapes.includes(selected)) selected = undefined;
    paint(canvas,slide(),true);
    frame.hidden = !slide();
    if (!playing) previews();
    speaker.textContent=slide()?.notes||"该页暂无备注";
    notes.disabled = !slide();
    if (notes.value !== (slide()?.notes || "")) notes.value = slide()?.notes || "";
    resize();
    mark(selected,true);
    updateStatus();
  }
  function reveal() { if (!playing) thumbs[index]?.scrollIntoView({block:"nearest"}); }
  function go(n) {
    if (!slides[n]) return;
    const old=playing ? canvas.cloneNode(true) : null;
    if(playing)playback.cancel();
    selected = undefined;
    index = n;
    refresh();
    if(playing)playback.enter(old);
    reveal();
    stage.focus({preventScroll:true});
  }
  function step(dir) {
    if(root.classList.contains("sl-black")){blank(false);return;}
    if(playing&&playback.step(dir))return;
    let n = index + dir;
    while (playing && slides[n]?.hidden) n += dir;
    if (slides[n]) go(n);
    else if (playing && dir > 0) present(false);
  }
  function present(enable,fromFirst=false) {
    if (enable && !slide()) return;
    playback.cancel();
    if(enable && (fromFirst||slide().hidden)){
      const start=slides.findIndex(s=>!s.hidden);
      if(start<0)return notify("没有可放映的幻灯片");
      index=start;
    }
    blank(false);
    speaker.hidden=true;
    playing = enable;
    root.classList.toggle("sl-playing",playing);
    selected = undefined;
    if (playing && root.requestFullscreen) root.requestFullscreen().catch(() => {});
    if (!playing && document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    refresh();
    if(playing)playback.enter();
    reveal();
    stage.focus({preventScroll:true});
  }
  document.addEventListener("fullscreenchange",() => {
    if (playing && !document.fullscreenElement) present(false);
  },{signal});
  stage.onclick = () => { if (playing && playback.clickable) step(1); };
  function begin(selectAll=false) {
    if (readonly() || !canText(selected) || editing) return;
    const item = selected;
    const node = canvas.children[slide().shapes.indexOf(item)];
    if (!node) return;
    const field = el("textarea","sl-edit");
    field.value = item.text;
    field.setAttribute("aria-label",item.kind === "table" ? "表格内容，以制表符分列" : "编辑对象文字");
    node.append(field);
    editing = field;
    if (item.kind === "table") field.style.background = "white";
    const originalSize = item.size || 18;
    field.oninput = () => {
      const values = {text:field.value};
      if (item.kind !== "table" && field.clientHeight > 0 && field.clientWidth > 0) {
        // Measure only the active textbox. Use the same point size in the
        // saved model, the slide and its thumbnail, in one undo operation.
        const fits = size => {
          field.style.fontSize = size + "px";
          return field.scrollHeight <= field.clientHeight && field.scrollWidth <= field.clientWidth;
        };
        let next = originalSize;
        if (!fits(next)) {
          let lo = Math.min(1, next), hi = next;
          for (let i = 0; i < 10 && hi - lo > 0.1; i++) {
            const mid = (lo + hi) / 2;
            if (fits(mid)) lo = mid;
            else hi = mid;
          }
          // Leave room for differences in font fallback on desktop Office.
          next = Math.max(1, Math.floor(lo * 9.7) / 10);
          field.style.fontSize = next + "px";
        }
        if (next !== item.size) Object.assign(values, {size:next, formatted:true});
      }
      editValue(item,values);
    };
    field.onblur = () => {
      if (field !== editing) return;
      editing = undefined;
      field.remove();
      const replacement = drawShape(item,slide().shapes.indexOf(item));
      const handle = node.querySelector(".sl-handle");
      if (handle) replacement.append(handle);
      node.replaceWith(replacement);
      mark(selected);
    };
    field.onkeydown = event => {
      if(item.kind==="table"&&event.key==="Tab"){event.preventDefault();field.setRangeText("\t",field.selectionStart,field.selectionEnd,"end");field.dispatchEvent(new Event("input",{bubbles:true}));return;}
      if (event.key === "Escape" || (event.key === "Enter" && (event.ctrlKey || event.metaKey))) {
        event.preventDefault();
        event.stopPropagation();
        field.blur();
        stage.focus({preventScroll:true});
      }
    };
    field.focus({preventScroll:true});
    if (selectAll) field.select();
  }
  stage.ondblclick = event => { if (event.target.closest(".sl-object")) begin(true); };
  stage.onpointerdown = event => {
    if (readonly() || event.button!==0 || event.target === editing) return;
    const node = event.target.closest(".sl-object");
    const item = node && slide()?.shapes[+node.dataset.shape];
    stage.focus({preventScroll:true});
    if(item&&(event.shiftKey||event.ctrlKey||event.metaKey)){
      if(multiple.has(item))multiple.delete(item);else multiple.add(item);
      mark(multiple.has(item)?item:[...multiple].at(-1),true);event.preventDefault();return;
    }
    mark(item||undefined,!!item&&multiple.has(item)&&multiple.size>1);
    if (!item) return;
    event.preventDefault();
    gesture = { id:event.pointerId, x:event.clientX,y:event.clientY, resize:event.target.dataset.resize==="1",
      item, node, values:null };
    node.setPointerCapture(event.pointerId);
  };
  stage.onpointermove = event => {
    if (!gesture || event.pointerId!==gesture.id) return;
    const { item, node } = gesture;
    if (Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<3 && !gesture.values) return;
    const dx = (event.clientX-gesture.x)/scale, dy = (event.clientY-gesture.y)/scale;
    const round = n => Math.round(n*10)/10;
    const values = gesture.resize ? {
      width: round(clamp(item.width+dx,6,width*2)), height:round(clamp(item.height+dy,6,height*2))
    } : {
      x: round(clamp(item.x+dx,8-item.width,width-8)),y: round(clamp(item.y+dy,8-item.height,height-8))
    };
    gesture.values = values;
    if (gesture.resize) {
      node.style.width = values.width + "px";
      node.style.height = values.height + "px";
    } else {
      for(const s of selection()){
        const child=canvas.children[slide().shapes.indexOf(s)];
        child.style.left=s.x+values.x-item.x+"px";
        child.style.top=s.y+values.y-item.y+"px";
      }
    }
  };
  stage.onlostpointercapture = stage.onpointerup = stage.onpointercancel = event => {
    if (!gesture || gesture.id!==event.pointerId) return;
    const { item, values } = gesture;
    gesture = undefined;
    if (!values) return;
    if (event.type==="pointercancel") refresh();
    else if("x" in values)shiftShapes(item,values.x,values.y);
    else patch(item,values);
  };
  root.addEventListener("keydown",event => {
    if (event.isComposing || event.target.closest("textarea,input,select")) return;
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const delta = event.shiftKey ? 10 : 1;
    if(playing && !mod && key==="b")blank(!root.classList.contains("sl-black"));
    else if(playing && !mod && key==="n")speaker.hidden=!speaker.hidden;
    else if(key==="f5")present(true,!event.shiftKey);
    else if(playing && key==="enter")step(1);
    else if (key === "escape") { if (playing) present(false); else mark(undefined); }
    else if (event.target.closest("button") && [" ","enter"].includes(key)) return;
    else if (key === "home") go(0);
    else if (key === "end") go(slides.length-1);
    else if(!readonly()&&selected&&mod&&["[","]","{","}"].includes(key))layer(key==="["||key==="{"?-1:1,event.shiftKey);
    else if(!readonly()&&selected&&mod&&["b","i","u"].includes(key)){
      const name={b:"bold",i:"italic",u:"underline"}[key];
      format({[name]:!selected[name]});
    }
    else if (!readonly() && mod && key==="a")selectAll();
    else if (!readonly() && mod && key === "m") insertSlide(false);
    else if (!readonly() && mod && key === "d") { if(selected) copyItem(selection()); else insertSlide(true); }
    else if (selected && !readonly() && mod && key==="c") clipboard = structuredClone(selection());
    else if(!readonly()&&selected&&mod&&key==="x"){clipboard=structuredClone(selection());removeShape();}
    else if (!readonly() && mod && key==="v" && clipboard) copyItem(clipboard);
    else if (!readonly() && selected && key.startsWith("arrow")) {
      const x = selected.x + (key === "arrowright" ? delta : key === "arrowleft" ? -delta : 0);
      const y = selected.y + (key === "arrowdown" ? delta : key === "arrowup" ? -delta : 0);
      shiftShapes(selected,x,y);
    }
    else if (["arrowright","arrowdown","pagedown"," "].includes(key)) step(1);
    else if (["arrowleft","arrowup","pageup"].includes(key)) step(-1);
    else if (!readonly() && selected && ["backspace","delete"].includes(key)) removeShape();
    else if (!readonly() && selected && ["enter","f2"].includes(key)) begin(true);
    else return;
    event.preventDefault();
  });
  refresh();
  reveal();
  return {
    refresh,
    get playing(){ return playing; },
    remote(receipt){
      const activeEdit=editing && document.activeElement===editing ? [editing.selectionStart,editing.selectionEnd] : null;
      const pos=slides.findIndex(s=>s.uid===anchor);
      if(pos>=0)index=pos;
      const key="slide/"+anchor+"/";
      if(playing && !receipt.changes.some(c=>c.target.startsWith(key+"shape/") ||
          [key+"animations",key+"transition",key+"order",key+"background"].includes(c.target))){
        // A late note, section rename or move must not restart the live cue.
        positions.set(model,index);
        speaker.textContent=slide()?.notes||"该页暂无备注";
        updateStatus();
        return;
      }
      refresh();
      if(playing)playback.update();
      else if(activeEdit&&selected){
        begin();
        editing?.setSelectionRange(...activeEdit);
      }
      help.textContent=receipt.source.actor+" 已更新演示文稿";
    },
    destroy() {
      playback.cancel();
      abort.abort();
      resizeObserver.disconnect();
      visibility.disconnect();
      for (const url of links.values()) URL.revokeObjectURL(url);
      links.clear();
      if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
      root.remove();
      toolbar.replaceChildren();
    }
  };
}
