import { fontPicker, syncFont, fontCSS } from "./type-controls.mjs";
import { decorate } from "./icons.mjs";
import { recalculate } from "./calculate.mjs";

function columnName(index) {
  let name = "";
  for (let n = index + 1; n; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  return name;
}
const address = (r, c) => columnName(c) + (r + 1);
const key = (r, c) => r * 16384 + c;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
const color = value => /^[0-9a-f]{6}$/i.test(value || "") ? "#" + value : "";
const numPattern = /^[+-]?(?:0|[1-9]\d*)(?:\.\d*)?(?:[Ee][+-]?\d+)?$/;
const number = new Intl.NumberFormat("zh-CN", {maximumFractionDigits: 6});
function entry(previous, row, col, input) {
  const item = { ...previous, row, col, changed: true, formula: "", kind: "text", value: input };
  if (input.startsWith("=") && input.length > 1) Object.assign(item,
      {formula: input.slice(1), kind: "number", value: ""});
  else if (input === "") item.kind = "blank";
  else if (input.startsWith("'")) item.value = input.slice(1);
  else if (numPattern.test(input) && Number.isFinite(+input)) item.kind = "number";
  return item;
}
function display(cell, style) {
  if (cell.kind === "boolean") return cell.value === "1" ? "TRUE" : "FALSE";
  if (cell.kind === "number" && cell.value !== "" && Number.isFinite(+cell.value)) {
    if (style.format?.includes("%")) return number.format(+cell.value * 100) + "%";
    if (style.format?.includes("#,##0")) return number.format(+cell.value);
  }
  return cell.value || (cell.formula ? "=" + cell.formula : "");
}
export function sheetExample(blank = false) {
  const base = {size: 11, color: "243F49"};
  const styles = [base,
    {...base, size: 13, bold: true, background: "115C51", color: "FFFFFF"},
    {...base, bold: true, background: "DCF0E9", color: "165747"},
    {...base, format: "#,##0", color: "126A5A"},
    {...base, bold: true, background: "EFF6F4", format: "#,##0"},
    {...base, color: "A14E16", background: "FFF2DD", align: "center"},
    {...base, color: "237257", background: "E4F5EB", align: "center"}];
  const sheet = { name: blank ? "工作表 1" : "建设预算", cells: [], merges: [], columns: [] };
  const book = { active: 0, styles, sheets: [sheet] };
  if (blank) return book;
  sheet.columns = [[0,0,24],[1,1,22],[2,3,14],[4,4,19],[5,5,16]];
  sheet.merges = [[0,0,0,5]];
  const data = [
    ["河岸街区   /   首期公共空间改造预算"],
    ["项目", "区域", "数量", "单价（元）", "预算（元）", "状态"],
    ["树池座椅","北岸步道",12,1680, "=C3*D3","已确认"],
    ["信息标牌","滨河广场",6,950,"=C4*D4","待复核"],
    ["无障碍坡道","长桥入口",3,5200,"=C5*D5","已确认"],
    ["低位照明","旧码头",24,690,"=C6*D6","已确认"],
    ["雨水花园","西岸林地",2,9500,"=C7*D7","待复核"],
    ["自行车架","地铁出口",16,420,"=C8*D8","已确认"],
    ["合计","","","","=SUM(E3:E8)",""]
  ];
  data.forEach((line, row) => line.forEach((raw, col) => {
    const cell = entry({}, row, col, String(raw));
    cell.style = row === 0 ? 1 : row === 1 ? 2 : row === data.length - 1 ? 4 :
      col === 5 ? (raw === "已确认" ? 6 : 5) : col >= 3 ? 3 : 0;
    sheet.cells.push(cell);
  }));
  book.sheets.push({name:"工作记录",cells:[
    {row:0,col:0,value:"日期",kind:"text",style:2},
    {row:0,col:1,value:"工作记录",kind:"text",style:2},
    {row:1,col:0,value:"06 / 12",kind:"text"},
    {row:1,col:1,value:"完成现场调研，初步确认安装位置。",kind:"text"}
  ],columns:[[1,1,45]]});
  return recalculate(book);
}

const toolbarHTML = `
  <input type="number" min="1" max="400" step="any" class="edit sheet-size" aria-label="字号（磅）" title="字号（磅）">
  <span class="sep edit"></span>
  <button class="edit" title="加粗" data-property="bold"></button>
  <button class="edit" title="斜体" data-property="italic"></button>
  <button class="edit" title="下划线" data-property="underline"></button>
  <button class="edit" title="删除线" data-property="strike"></button>
  <label class="edit swatch">字色<input type="color" value="#1d343b" aria-label="字体颜色"></label>
  <label class="edit swatch">填充<input type="color" value="#def3ea" aria-label="单元格填充"></label>
  <span class="sep edit"></span>
  <button class="edit" title="居左" data-align="left"></button>
  <button class="edit" title="居中" data-align="center"></button>
  <button class="edit" title="居右" data-align="right"></button>
  <button class="edit" title="百分比" id="percent"></button>
  <button class="edit" id="sum">∑ 求和</button>
  <button class="edit" id="merge">合并</button><span id="sheet-info"></span>`;

export function mountSheet({ host, toolbar, model, reading, change, notify }) {
  toolbar.innerHTML = toolbarHTML;
  const family=fontPicker(font => setStyle({font}));
  const fontSize=toolbar.querySelector(".sheet-size");
  toolbar.prepend(family);
  for(const button of toolbar.querySelectorAll("button[title]")) decorate(button,button.title);
  fontSize.onchange=()=>{ if(+fontSize.value>0) setStyle({size:clamp(+fontSize.value,1,400)}); else position(); };
  host.innerHTML = `
    <div class="formula-row">
      <input id="address" aria-label="名称框" spellcheck="false"><span class="sep"></span>
      <i>fx</i><input id="cell-input" autocomplete="off" aria-label="单元格内容或公式" spellcheck="false">
    </div>
    <div class="grid-view" role="grid" tabindex="0" aria-label="工作表"><div class="grid-space"></div></div>
    <div class="book-tabs"></div>`;
  const grid = host.querySelector(".grid-view"), space = grid.firstElementChild;
  const tabs = host.querySelector(".book-tabs"), formula = host.querySelector("#cell-input");
  const ref = host.querySelector("#address"), info = toolbar.querySelector("#sheet-info");
  const rowH = 30, left = 54, top = 29;
  let sheet, cells, merges, offsets, rows, cols, row = 0, col = 0, startRow = 0, startCol = 0;
  let frame, dragging = false, disposed = false;
  const selected = () => cells.get(key(row, col));
  const styleOf = cell => model.styles[cell?.style || 0] || {};
  const range = () => [Math.min(row,startRow), Math.min(col,startCol), Math.max(row,startRow), Math.max(col,startCol)];
  const currentText = () => selected()?.formula ? "=" + selected().formula : selected()?.value || "";
  const box = (r,c) => merges.find(([a,b,d,e]) => r>=a && r<=d && c>=b && c<=e);
  const focus = () => grid.focus({preventScroll:true});
  formula.readOnly = reading;

  function span(r, c, text, cls, width, height) {
    const el = document.createElement("div");
    el.className = cls;
    el.textContent = text;
    el.style.left = (c < 0 ? grid.scrollLeft : left + offsets[c]) + "px";
    el.style.top = (r < 0 ? grid.scrollTop : top + r * rowH) + "px";
    el.style.width = width + "px";
    el.style.height = height + "px";
    return el;
  }
  function columnAt(x) {
    let i = 0, j = cols;
    while (i < j) {
      const mid = Math.floor((i+j)/2);
      if (offsets[mid+1] <= x) i = mid + 1;
      else j = mid;
    }
    return Math.min(i,cols-1);
  }
  function paint() {
    if (disposed) return;
    const fragment = document.createDocumentFragment();
    const x = grid.scrollLeft, y = grid.scrollTop;
    const first = Math.max(0,Math.floor(y / rowH)), last = Math.min(rows-1,Math.ceil((y+grid.clientHeight)/rowH));
    const from = columnAt(x), to = columnAt(x+grid.clientWidth);
    const [a,b,d,e] = range();
    for (let c = from; c <= to; c++) {
      const w = offsets[c+1] - offsets[c];
      const h = span(-1,c,columnName(c),"grid-title",w,top);
      if (c >= b && c <= e) h.classList.add("marked");
      fragment.append(h);
    }
    const visible = merges.filter(([r,c,endR,endC]) => r<=last && c<=to && endR>=first && endC>=from);
    const used = new Set();
    for (let r=first;r<=last;r++) {
      const header = span(r,-1,String(r+1),"grid-title",left,rowH);
      if (r>=a && r<=d) header.classList.add("marked");
      fragment.append(header);
      for (let c=from;c<=to;c++) {
        const merge = visible.find(([i,j,k,l])=>i<=r && j<=c && k>=r && l>=c);
        if (merge && used.has(merge)) continue;
        if (merge) used.add(merge);
        const [rr,cc,endR,endC] = merge || [r,c,r,c];
        const item = cells.get(key(rr,cc)), style = styleOf(item);
        const el = span(rr,cc,item ? display(item,style) : "", "grid-cell",
          offsets[endC+1]-offsets[cc],(endR-rr+1)*rowH);
        el.dataset.cell = address(rr,cc);
        el.setAttribute("role","gridcell");
        if (rr>=a && rr<=d && cc>=b && cc<=e) el.classList.add("chosen");
        if (rr===row && cc===col) el.classList.add("current");
        if (item) Object.assign(el.style, {
          fontWeight:style.bold ? "650" : "", fontStyle:style.italic?"italic":"",
          color:color(style.color), backgroundColor:color(style.background),
          fontSize:clamp((style.size||11)*4/3,1,534)+"px", fontFamily:fontCSS(style.font),
          textDecoration:[style.underline?"underline":"",style.strike?"line-through":""].join(" ").trim(),
          textAlign:["left","center","right"].includes(style.align) ? style.align :
            item.kind==="number" ? "right" : "left"
        });
        fragment.append(el);
      }
    }
    for (const item of sheet.drawings || []) {
      if (item.col>=cols || item.row>last || item.col>to || item.row<0 || item.col<0) continue;
      if (item.row * rowH + item.height * 4/3 < y || offsets[item.col] + item.width * 4/3 < x) continue;
      const drawing=span(item.row,item.col,item.label,"sheet-art",item.width*4/3,item.height*4/3);
      if(item.image) {
        const img=new Image();
        img.alt=item.label;
        img.src=item.image;
        drawing.replaceChildren(img);
      }
      fragment.append(drawing);
    }
    const corner=span(-1,-1,"","grid-title corner",left,top);
    fragment.append(corner);
    space.replaceChildren(fragment);
  }
  function schedule() {
    if (!frame) frame=requestAnimationFrame(()=>{ frame=0; paint(); });
  }
  function position() {
    row = clamp(row,0,rows-1);
    col = clamp(col,0,cols-1);
    const [a,b,d,e]=range();
    ref.value=address(a,b) + (a===d && b===e ? "" : ":"+address(d,e));
    formula.value=currentText();
    const style=styleOf(selected());
    syncFont(family,style.font||"Calibri");
    fontSize.value=style.size||11;
    toolbar.querySelector('[aria-label="字体颜色"]').value=color(style.color)||"#1d343b";
    toolbar.querySelector('[aria-label="单元格填充"]').value=color(style.background)||"#def3ea";
    for(const button of toolbar.querySelectorAll("[data-align]"))
      button.setAttribute("aria-pressed",style.align===button.dataset.align);
    toolbar.querySelector("#percent").setAttribute("aria-pressed",style.format==="0%");
    for(const button of toolbar.querySelectorAll("[data-property]"))
      button.setAttribute("aria-pressed",!!styleOf(selected())[button.dataset.property]);
    toolbar.querySelector("#merge").textContent=box(row,col) ? "取消合并" : "合并";
    info.textContent=sheet.cells.length.toLocaleString("zh-CN")+" 个单元格";
    schedule();
  }
  function select(r,c,expand=false,scroll=true) {
    r=clamp(r,0,1048575); c=clamp(c,0,16383);
    if(r>=rows || c>=cols) size(r,c);
    const area=box(r,c);
    row=area?.[0]??r; col=area?.[1]??c;
    if(!expand){startRow=row;startCol=col;}
    if(scroll) {
      if(offsets[col]<grid.scrollLeft) grid.scrollLeft=offsets[col];
      else if(left+offsets[col+1]>grid.scrollLeft+grid.clientWidth)
        grid.scrollLeft=left+offsets[col+1]-grid.clientWidth;
      if(row*rowH<grid.scrollTop) grid.scrollTop=row*rowH;
      else if(top+(row+1)*rowH>grid.scrollTop+grid.clientHeight)
        grid.scrollTop=top+(row+1)*rowH-grid.clientHeight;
    }
    position();
  }
  function size(r,c) {
    let high=r, wide=c;
    for(const cell of sheet.cells){high=Math.max(high,cell.row);wide=Math.max(wide,cell.col);}
    for(const m of merges){high=Math.max(high,m[2]);wide=Math.max(wide,m[3]);}
    rows=clamp(high+32,100,1048576); cols=clamp(wide+12,26,16384);
    const widths=new Array(cols).fill(112);
    for(const [a,b,width] of sheet.columns||[]) if (width>0)
      for(let j=Math.max(0,a);j<=Math.min(cols-1,b);j++) widths[j]=clamp(width*8+14,46,640);
    offsets=[0];
    for(const width of widths) offsets.push(offsets.at(-1)+width);
    space.style.width=left+offsets[cols]+"px";
    space.style.height=top+rows*rowH+"px";
  }
  function switchTo(i) {
    model.active=i;
    refresh();
    focus();
  }
  function refresh() {
    recalculate(model);
    const available=model.sheets.findIndex(s=>!s.hidden);
    if(!model.sheets[model.active] || model.sheets[model.active].hidden) model.active=Math.max(0,available);
    const next=model.sheets[model.active];
    if(!next) return;
    if(next!==sheet){
      sheet=next;
      row=col=startRow=startCol=0;
      grid.scrollLeft=grid.scrollTop=0;
    }
    cells=new Map(sheet.cells.map(cell=>[key(cell.row,cell.col),cell]));
    merges=sheet.merges || [];
    size(row,col);
    position();
    tabs.replaceChildren();
    model.sheets.forEach((s,i)=>{
      if(s.hidden) return;
      const button=document.createElement("button");
      button.textContent=s.name;
      button.setAttribute("aria-pressed",s===sheet);
      button.onclick=()=>switchTo(i);
      tabs.append(button);
    });
    if (!reading) {
      const add=document.createElement("button");
      add.textContent="＋";
      add.title="添加工作表";
      add.onclick=()=>{
        let n=model.sheets.length+1;
        while(model.sheets.some(s=>s.name==="工作表 "+n)) n++;
        const fresh={name:"工作表 "+n,cells:[],merges:[]}, before=model.active;
        change(()=>{model.active=model.sheets.push(fresh)-1;},()=>{model.sheets.pop();model.active=before;});
      };
      tabs.append(add);
    }
  }
  function patch(values) {
    if(!values.length||reading)return;
    const updates=new Map(values.map(cell=>[key(cell.row,cell.col),cell]));
    const target=sheet, previous=target.cells.filter(cell=>updates.has(key(cell.row,cell.col)));
    const apply = items => {
      target.cells=target.cells.filter(cell=>!updates.has(key(cell.row,cell.col))).concat(items);
    };
    change(()=>apply(values),()=>apply(previous));
  }
  function forSelection(fn) {
    const [a,b,d,e]=range();
    if((d-a+1)*(e-b+1)>50000) return notify("请缩小选区后再试");
    const items=[];
    for(let i=a;i<=d;i++)for(let j=b;j<=e;j++)items.push(fn(cells.get(key(i,j)),i,j));
    return items;
  }
  function setStyle(options) {
    if(reading)return;
    const styles=model.styles, remap=new Map();
    const values=forSelection((cell,r,c)=>{
      const id=cell?.style||0;
      if(!remap.has(id)){
        const same=Object.keys(options).every(k=>styles[id]?.[k]===options[k]);
        remap.set(id,same?id:styles.push({...styles[id],...options})-1);
      }
      return {...(cell||entry({},r,c,"")),style:remap.get(id)};
    });
    if(values)patch(values.filter(c=>c.style!==(cells.get(key(c.row,c.col))?.style||0)));
  }
  for(const button of toolbar.querySelectorAll("[data-property]"))button.onclick=()=>{
    const prop=button.dataset.property;
    setStyle({[prop]:!styleOf(selected())[prop]});
  };
  toolbar.querySelector('[aria-label="单元格填充"]').onchange=e=>setStyle({background:e.target.value.slice(1).toUpperCase()});
  toolbar.querySelector('[aria-label="字体颜色"]').onchange=e=>setStyle({color:e.target.value.slice(1).toUpperCase()});
  for(const button of toolbar.querySelectorAll("[data-align]"))button.onclick=()=>setStyle({align:button.dataset.align});
  toolbar.querySelector("#percent").onclick=()=>setStyle({format:styleOf(selected()).format==="0%"?"General":"0%"});
  toolbar.querySelector("#merge").onclick=()=>{
    const previous=merges, target=sheet, region=box(row,col);
    const [a,b,d,e]=range();
    if(!region) {
      if(a===d&&b===e)return notify("先拖选多个单元格");
      if(merges.some(([r,c,s,t])=>a<=s && b<=t && d>=r && e>=c))return notify("选区与合并区域重叠");
      if(sheet.cells.some(v=>v.row>=a&&v.row<=d&&v.col>=b&&v.col<=e&&(v.row!==a||v.col!==b)&&(v.value||v.formula)))
        return notify("请保留左上角的内容，先移走其余单元格的数据");
    }
    const next=region?merges.filter(m=>m!==region):[...merges,[a,b,d,e]];
    row=startRow=a; col=startCol=b;
    change(()=>{target.merges=next;},()=>{target.merges=previous;});
  };
  toolbar.querySelector("#sum").onclick=()=>{
    const [a,b,d,e]=range();
    if(a!==d||b!==e){
      if(d>=1048575)return;
      select(d+1,b);
      formula.value="=SUM("+address(a,b)+":"+address(d,e)+")";
    } else {
      if(row===0)return notify("请选择数字区域");
      formula.value="=SUM("+address(0,col)+":"+address(row-1,col)+")";
    }
    formula.focus();
  };
  function commit() {
    if(!reading && formula.value!==currentText()) patch([entry(selected(),row,col,formula.value)]);
  }
  formula.onblur=commit;
  formula.onkeydown=event=>{
    if(event.isComposing) return;
    if(event.key==="Escape"){formula.value=currentText();focus();}
    if(event.key==="Enter"||event.key==="Tab"){
      event.preventDefault();
      commit();
      focus();
      select(row+(event.key==="Enter"?1:0),col+(event.key==="Tab"?1:0));
    }
  };
  ref.onfocus=()=>ref.select();
  ref.onkeydown=event=>{
    if(event.key!=="Enter")return;
    const match=/^([A-Z]{1,3})([1-9]\d*)$/.exec(ref.value.trim().toUpperCase());
    if(!match)return notify("请输入单元格地址，如 C12");
    let c=0;
    for(const ch of match[1])c=26*c+ch.charCodeAt(0)-64;
    select(Number(match[2])-1,c-1);focus();
  };
  function point(event, extend) {
    const at=grid.getBoundingClientRect();
    select(Math.floor((event.clientY-at.top+grid.scrollTop-top)/rowH),
      columnAt(event.clientX-at.left+grid.scrollLeft-left),extend,false);
  }
  grid.onpointerdown=e=>{
    if(e.button!==0||!e.target.closest(".grid-cell"))return;
    focus();
    point(e,e.shiftKey);
    if(e.pointerType==="mouse"){dragging=true;grid.setPointerCapture(e.pointerId);}
  };
  grid.onpointermove=e=>{if(dragging)point(e,true);};
  grid.onlostpointercapture=()=>{dragging=false;};
  grid.ondblclick=e=>{if(e.target.closest(".grid-cell")){formula.focus();formula.select();}};
  grid.onscroll=schedule;
  grid.onkeydown=event=>{
    const delta={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1],Tab:[0,event.shiftKey?-1:1],Enter:[1,0]};
    const move=delta[event.key];
    if(move){
      event.preventDefault();
      const area=box(row,col);
      select((move[0]>0&&area?area[2]:row)+move[0],(move[1]>0&&area?area[3]:col)+move[1],event.shiftKey&&event.key!=="Tab");
      return;
    }
    if(reading||event.ctrlKey||event.metaKey||event.altKey)return;
    if(event.key==="Delete"||event.key==="Backspace"){
      event.preventDefault();
      const changes=forSelection((cell,r,c)=>entry(cell,r,c,""));
      if(changes)patch(changes);
    } else if(event.key==="F2"||event.key==="Process"||event.key.length===1){
      formula.focus();formula.select();
      if(event.key.length===1 && !event.isComposing) {
        event.preventDefault();
        formula.value=event.key;
      }
    }
  };
  grid.oncopy=e=>{
    const values=forSelection(cell=>cell?.value||"");
    if(!values)return;
    const lines=[], width=Math.abs(col-startCol)+1;
    for(let i=0;i<values.length;i+=width)lines.push(values.slice(i,i+width).join("\t"));
    e.preventDefault();
    e.clipboardData.setData("text/plain",lines.join("\n"));
  };
  grid.onpaste=e=>{
    if(reading)return;
    e.preventDefault();
    const items=[],str=e.clipboardData.getData("text/plain").replace(/\r\n?/g,"\n").replace(/\n$/,"");
    let r=row;
    for(const line of str.split("\n")){
      let c=col;
      for(const value of line.split("\t")){
        if(items.length>=50000||r>=1048576||c>=16384)return notify("粘贴区域过大");
        items.push(entry(cells.get(key(r,c)),r,c,value));
        c++;
      }
      r++;
    }
    patch(items);
  };
  const observer=new ResizeObserver(schedule);
  observer.observe(grid);
  refresh();
  return {refresh,destroy(){disposed=true;observer.disconnect();cancelAnimationFrame(frame);}};
}
