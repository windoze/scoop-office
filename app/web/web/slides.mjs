import { commandHint } from "./shortcuts.mjs";
import { prepareDeck, allocate, styles, layouts, layoutSlots, diagramLayouts, coverDeck, planSlides, placeShape, withImportedMedia } from "./presentation.mjs";
import { chartSvg, chartKinds } from "./charts.mjs";
import { player } from "./slide-player.mjs";
import { fontPicker, syncFont, fontCSS } from "./type-controls.mjs";
import { icon } from "./icons.mjs";
import { readOfficeImage } from "./drop-image.mjs";
import { showSlideContext } from "./slides-context.mjs";

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const color = (value, defaultColor = "transparent") => /^[a-f0-9]{6}$/i.test(value) ? "#" + value : defaultColor;
const safeImage = src => /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/]+=*$/i.test(src);
const shape = (kind, x, y, width, height, options = {}) => ({
  kind, x, y, width, height, text:"", size:18, color:"1D343B", font:"Arial", fill:"", stroke:"",
  bold:false, italic:false, rotation:0, align:"left", ...options
});
const page = (name = "", background = "FFFFFF", notes = "", shapes = []) => ({ name, background, notes, hidden:false, shapes });
const positions = new WeakMap();

// A collaborator can edit another page without changing the current selection.
// Resolve labels from the committed fields and the merged document.
export function slideSummary(event, model) {
  const changes = event.changes;
  const prefix = {accept:"接受建议 · ", undo:"撤销 · ", redo:"重做 · "}[event.intent] || "";
  if (!changes.length) return prefix + "更新演示文稿";
  const order = changes.find(c => c.target === "order") ||
    changes.find(c => c.target.endsWith("/order"));
  const [type, uid, field, , key] = (order || changes[0]).target.split("/");
  if (type === "templates") return prefix + "编辑母版与版式";
  if (type === "theme") return prefix + "更换主题";
  const page = model.slides.findIndex(p => p.uid === Number(uid));
  const location = page < 0 ? "" : " · 第 " + (page+1) + " 页";
  if (order && Array.isArray(order.before) && Array.isArray(order.after)) {
    const {before, after} = order;
    const growth = (after.length - before.length) * (event.intent === "undo" ? -1 : 1);
    const longer = before.length > after.length ? before : after;
    const start = longer.findIndex((id, i) => before[i] !== after[i]);
    if (order.target === "order") {
      if (growth) return prefix + (growth > 0 ? "新增幻灯片" : "删除幻灯片") + " · 第 " + (start+1) + " 页";
      const end = after.findLastIndex((id,i) => before[i] !== id);
      return prefix + "调整幻灯片顺序 · 第 " + (start+1) + " 至 " + (end+1) + " 页";
    }
    if (!growth) return prefix + "调整对象层级" + location;
    if (growth < 0) return prefix + "删除对象" + location;
    const kind = model.slides[page]?.shapes.find(s => s.uid === longer[start])?.kind;
    const noun = {text:"文本框", picture:"图片", table:"表格"}[kind] || (kind ? "形状" : "对象");
    return prefix + "插入" + noun + location;
  }
  const pageActions = {
    name:"重命名幻灯片", notes:"编辑演讲者备注", hidden:"更改幻灯片可见性", background:"更改背景",
    section:"调整分节", sectionName:"重命名分节", layout:"更改版式", layoutName:"更改版式",
    transition:"编辑切换效果", animations:"编辑动画"
  };
  if (field !== "shape") return prefix + (pageActions[field] || "更新幻灯片") + location;
  const action = key === "text" ? "编辑对象文字"
    : ["x","y","width","height","rotation"].includes(key) ? "调整对象位置或尺寸"
    : ["color","fill","stroke"].includes(key) ? "更改对象颜色" : "编辑对象格式";
  return prefix + action + location;
}

// The sample uses exactly the same editable objects as an opened file.
export function slideExample(blank = false) {
  if (blank) return coverDeck();
  const deck = { width:960, height:540, slides:[page()] };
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

function layoutPreview(kind) {
  const preview = el("span","sl-layout-preview");
  preview.setAttribute("aria-hidden","true");
  for (const slot of layoutSlots[kind]) {
    const box = el("span","sl-layout-box");
    for (const [property,key] of [["left","x"],["top","y"],["width","width"],["height","height"]])
      box.style[property] = slot[key] * 100 + "%";
    if (slot.role === "obj") box.append(el("span","sl-layout-content"));
    if (slot.role === "pic") box.append(icon("image"));
    if (slot.rotation) box.classList.add("sl-layout-vertical");
    preview.append(box);
  }
  return preview;
}

let slideMeasure;
function paintFont(node, font) {
  const size = clamp((font.size || 18) * (font.baseline ? 2/3 : 1),1,1000);
  const yaHei = font.font === "微软雅黑" || font.font === "Microsoft YaHei";
  Object.assign(node.style, {
    fontFamily:yaHei ? '"Microsoft YaHei", '+fontCSS("Helvetica Neue") : fontCSS(font.font || "Arial"),
    fontSize:size + "px",
    color:color(font.color,"#202124"),fontWeight:font.bold ? 700 : 400,fontStyle:font.italic ? "italic" : "normal",
    letterSpacing:font.spacing ? font.spacing+"px" : "normal",
    textDecoration:font.underline ? "underline" : "none"
  });
  // Keep padding spaces at the same advance as the slide print renderer.
  if (yaHei && node.textContent.includes(" ")) {
    slideMeasure ??= document.createElement("canvas").getContext("2d");
    if (slideMeasure) {
      const style = node.style;
      slideMeasure.font = [style.fontStyle,style.fontWeight,style.fontSize,style.fontFamily].join(" ");
      const advance = Math.round(size * (font.bold ? 610 : 606) / 2048 * 8) / 8;
      style.wordSpacing = (advance - slideMeasure.measureText(" ").width) + "px";
    }
  }
}

function richText(node, paragraphs, text) {
  if (!paragraphs?.length || paragraphs.map(p=>p.runs.map(r=>r.text).join("")).join("\n") !== text) return false;
  for (const p of paragraphs) {
    const line = el("div","sl-run-line");
    line.style.textAlign = p.align;
    const layout = p.layout || {};
    if (layout.hangingPunct) line.style.hangingPunctuation = "allow-end";
    const size = p.runs[0]?.style.size || 18;
    const left = layout.left ?? clamp(p.level,0,8)*size;
    const start = left + (layout.indent || 0);
    const tab = !p.bullet && p.runs[0]?.text.startsWith("\t") && layout.firstTab > start;
    const spacing = (s, em) => (s?.value || 0) * (s?.relative ? 1.2*em : 1);
    Object.assign(line.style, {
      paddingLeft:left+"px",paddingRight:(layout.right || 0)+"px",
      textIndent:((tab ? layout.firstTab : start) - left)+"px",
      paddingTop:spacing(layout.before,size)+"px",
      paddingBottom:spacing(layout.after,p.runs.at(-1)?.style.size || size)+"px",
    });
    const leading = layout.line?.value > 0 && (layout.line.relative
      ? String(1.2*layout.line.value) : layout.line.value+"px");
    const uniform = leading && !p.bullet && p.runs.every(r=>r.style.size === size && !r.style.baseline);
    if (leading) {
      // Use the actual runs for each line's height. A fixed-height parent
      // would add its own descent below the baseline even at zero font size.
      line.style.fontSize = p.bullet ? size+"px" : "0px";
      line.style.minHeight = "0";
      line.style.lineHeight = p.bullet ? leading : "0";
      if (!p.bullet && p.runs.every(r => !r.text)) line.style.height = spacing(layout.line,size)+"px";
    }
    if (p.bullet) line.append(document.createTextNode(p.bullet+" "));
    for (const r of p.runs) {
      const run = el("span","",tab && r === p.runs[0] ? r.text.slice(1) : r.text);
      paintFont(run,r.style);
      if (leading) run.style.lineHeight = leading;
      // Mixed Latin and CJK fallback fonts need not share ascent/descent.
      // Keep equal-sized runs within one line box even when fonts differ.
      if (uniform) run.style.verticalAlign = "middle";
      if (r.hyperlink) run.title = r.hyperlink;
      line.append(run);
    }
    node.append(line);
  }
  return true;
}

const shapeNS = "http://www.w3.org/2000/svg";
const lineKinds = ["line","lineInv","straightConnector1"];
let nextMarker = 0;

function slideElement(name, values) {
  const node = document.createElementNS(shapeNS,name);
  for (const [key,value] of Object.entries(values)) node.setAttribute(key,String(value));
  return node;
}

function lineEnd(svg, endpoint, which, ink, weight) {
  const id = "sl-marker-" + (++nextMarker);
  const marker = slideElement("marker",{id,markerUnits:"userSpaceOnUse",overflow:"visible",
    orient:which === "start" ? "auto-start-reverse" : "auto",refX:0,refY:0});
  const w = endpoint.length, h = endpoint.width / 2;
  if (endpoint.kind === "oval") {
    marker.append(slideElement("ellipse",{cx:0,cy:0,rx:w/2,ry:h,fill:ink}));
  } else {
    const d = endpoint.kind === "diamond" ? 'M'+w/2+',0 L0,'+h+' L'+(-w/2)+',0 L0,'+(-h)+' Z'
      : 'M'+(-w)+','+(-h)+' L0,0 L'+(-w)+','+h + (endpoint.kind === "stealth" ? ' L'+(-w*.63)+',0 Z' : '');
    const style = endpoint.kind === "arrow" ?
      {fill:"none",stroke:ink,"stroke-width":weight,"stroke-linejoin":"round","stroke-linecap":"round"} : {fill:ink};
    marker.append(slideElement("path",{d,...style}));
  }
  svg.append(marker);
  return "url(#"+id+")";
}

// Elliptical guide angles in DrawingML refer to rays rather than parameters.
export function slideArc(width,height,from,to) {
  const x=width/2, y=height/2;
  const polar = a => Math.atan2(x*Math.sin(a*Math.PI/180),y*Math.cos(a*Math.PI/180));
  const at = a => [x+x*Math.cos(a),y+y*Math.sin(a)].join(",");
  const a=polar(from), b=polar(to), sweep=(b-a+2*Math.PI)%(2*Math.PI);
  const segment = " A"+x+","+y+" 0 ";
  return "M"+at(a) + (sweep < 1e-8 ? segment+"0 1 "+at(a+Math.PI)+segment+"0 1 "+at(a)
    : segment+(sweep>Math.PI ? "1" : "0")+" 1 "+at(b));
}

const patternLabels = {
  ...Object.fromEntries([5,10,20,25,30,40,50,60,70,75,80,90].map(k=>["pct"+k,k+"%"])),
  horz:"横线",vert:"竖线",ltHorz:"浅横线",ltVert:"浅竖线",dkHorz:"深横线",dkVert:"深竖线",narHorz:"窄横线",narVert:"窄竖线",
  dashHorz:"横虚线",dashVert:"竖虚线",cross:"交叉",dnDiag:"下斜线",upDiag:"上斜线",ltDnDiag:"浅下斜线",ltUpDiag:"浅上斜线",
  dkDnDiag:"深下斜线",dkUpDiag:"深上斜线",wdDnDiag:"宽下斜线",wdUpDiag:"宽上斜线",dashDnDiag:"下斜虚线",dashUpDiag:"上斜虚线",
  diagCross:"斜向交叉",smCheck:"小棋盘",lgCheck:"大棋盘",smGrid:"小网格",lgGrid:"大网格",dotGrid:"点状网格",
  smConfetti:"小纸屑",lgConfetti:"大纸屑",horzBrick:"水平砖块",diagBrick:"斜砖块",solidDmnd:"实心菱形",openDmnd:"空心菱形",
  dotDmnd:"点状菱形",plaid:"格子",sphere:"球体",weave:"编织",divot:"草皮",shingle:"瓦片",wave:"波浪",trellis:"棚架",zigZag:"锯齿",
};
const dashPresets = {
  solid:[],sysDash:[3,1],sysDot:[1,1],sysDashDot:[3,1,1,1],sysDashDotDot:[3,1,1,1,1,1],
  dot:[1,3],dash:[4,3],lgDash:[8,3],dashDot:[4,3,1,3],lgDashDot:[8,3,1,3],lgDashDotDot:[8,3,1,3,1,3],
};

export function slideLineStyle(item, fields) {
  const pen={width:1,cap:"flat",join:"round",dash:"solid",miter:4,opacity:1,compound:"sng",alignment:"ctr",
    ...(item.lineStyle || item.pen),...fields};
  if (pen.dash !== "custom") pen.pattern=dashPresets[pen.dash] || [];
  for (const k of ["start","end"]) {
    const e=pen[k];
    if(!e || e.kind==="none") { delete pen[k]; continue; }
    const unit=Math.max(2,pen.width);
    const size=k=>unit*({sm:2,med:3,lg:5}[k]||3);
    pen[k]={...e,width:size(e.w),length:size(e.len)};
  }
  if ("opacity" in fields && pen.stops) pen.stops=pen.stops.map(s=>({...s,opacity:pen.opacity}));
  if ("opacity" in fields && pen.hatch) pen.backgroundOpacity=pen.opacity;
  return pen;
}

function lineBrush(svg,pen,ink,w,h) {
  const id = "sl-ink-"+(++nextMarker);
  if(pen.stops?.length>=2) {
    const angle=pen.angle*Math.PI/180;
    // Transform the normal of each colour band by the inverse scale.
    const scaled=pen.scaled && w>1e-6 && h>1e-6;
    const dx=Math.cos(angle)*(scaled?h:1), dy=Math.sin(angle)*(scaled?w:1);
    const k=Math.max(.001,Math.abs(dx)*w+Math.abs(dy)*h)/(2*(dx*dx+dy*dy));
    const attrs=pen.radial?{cx:w/2,cy:h/2,r:Math.max(w,h)/2}:{x1:w/2-dx*k,y1:h/2-dy*k,x2:w/2+dx*k,y2:h/2+dy*k};
    const gradient=slideElement(pen.radial?"radialGradient":"linearGradient",{id,gradientUnits:"userSpaceOnUse",...attrs});
    for(const s of pen.stops) gradient.append(slideElement("stop",{offset:s.position,"stop-color":color(s.color),"stop-opacity":s.opacity}));
    svg.append(gradient);
  } else if (pen.hatch && pen.tile) {
    const tile=slideElement("pattern",{id,patternUnits:"userSpaceOnUse",width:12,height:12,viewBox:"0 0 16 16"});
    tile.append(slideElement("rect",{width:16,height:16,fill:color(pen.background),"fill-opacity":pen.backgroundOpacity}),
      slideElement("path",{d:pen.tile,fill:ink,"fill-opacity":pen.opacity}));
    svg.append(tile);
  } else return ink;
  return "url(#"+id+")";
}

// Offset tracks use distance along the untransformed shape. In particular,
// a gap stays transparent over images, text and other lines.
const tracks = {
  dbl:[[-1/3,1/3],[1/3,1/3]],thickThin:[[-.25,.5],[.375,.25]],
  thinThick:[[-.375,.25],[.25,.5]],tri:[[-5/12,1/6],[0,1/3],[5/12,1/6]],
};
function shiftedPath(node,offset) {
  if(!offset || !node.getTotalLength) return node.cloneNode(false);
  const val=k=>Number(node.getAttribute(k));
  if (node.localName==="line") {
    const dx=val("x2")-val("x1"),dy=val("y2")-val("y1"),distance=Math.hypot(dx,dy)||1;
    const line=node.cloneNode(false);
    line.setAttribute("transform","translate("+(-dy*offset/distance)+" "+dx*offset/distance+")");
    return line;
  }
  if (node.localName==="rect") {
    return slideElement("rect",{x:offset,y:offset,width:Math.max(0,val("width")-2*offset),
      height:Math.max(0,val("height")-2*offset),rx:val("rx")?Math.max(0,val("rx")-offset):0});
  }
  if (node.localName==="ellipse") {
    return slideElement("ellipse",{cx:val("cx"),cy:val("cy"),rx:Math.max(0,val("rx")-offset),ry:Math.max(0,val("ry")-offset)});
  }
  // Browsers cannot measure all detached SVGGeometryElements. Measure an
  // unstyled clone without adding the actual canvas or a slide to the DOM.
  const frame=slideElement("svg",{width:1,height:1,"aria-hidden":"true"});
  Object.assign(frame.style,{position:"fixed",left:"-2px",top:"-2px",visibility:"hidden",pointerEvents:"none"});
  const path=node.cloneNode(false);
  frame.append(path);
  document.body.append(frame);
  try {
    const length=path.getTotalLength(),count=Math.min(10000,Math.max(1,Math.ceil(length)));
    const points=[];
    if(path.localName==="polygon") {
      for(const point of path.points) points.push(point);
      if (points.length) points.push(points[0]);
    } else {
      for(let i=0;i<=count;i++){
        const p=path.getPointAtLength(length*i/count),a=points.at(-2),b=points.at(-1);
        if(a && Math.abs((b.x-a.x)*(p.y-b.y)-(b.y-a.y)*(p.x-b.x))<1e-4 &&
          (b.x-a.x)*(p.x-b.x)+(b.y-a.y)*(p.y-b.y)>0) points.pop();
        points.push(p);
      }
    }
    const n=points.length-1;
    if(n<1)return node.cloneNode(false);
    const loop=Math.hypot(points[0].x-points[n].x,points[0].y-points[n].y)<.001;
    const tangent=(a,b)=>{
      const dx=b.x-a.x,dy=b.y-a.y,k=Math.hypot(dx,dy)||1;
      return [dx/k,dy/k];
    };
    const data=points.map((p,i)=>{
      if(loop&&i===n) return "Z";
      const [a,b]=i?tangent(points[i-1],p):loop?tangent(points[n-1],p):tangent(p,points[1]);
      const [c,d]=i===n?[a,b]:tangent(p,points[i+1]);
      const factor=offset/Math.max(.125,1+a*c+b*d);
      return (i?"L":"M")+(p.x-(b+d)*factor)+","+(p.y+(a+c)*factor);
    });
    return slideElement("path",{d:data.join("")});
  } finally {
    frame.remove();
  }
}

function slidePaths(item) {
  const w=item.width, h=item.height, pen=item.lineStyle || item.pen || {}, weight=pen.width ?? 1;
  const svg = slideElement("svg",{width:Math.max(1,w),height:Math.max(1,h)});
  Object.assign(svg.style,{position:"absolute",inset:"0",overflow:"visible",pointerEvents:"none",
    transform:"scale("+(item.flipX?-1:1)+","+(item.flipY?-1:1)+")"});
  const ink = lineBrush(svg,pen,color(item.stroke,"#536a6f"),w,h);
  function stroke(node,closed) {
    if (weight<=0) return;
    const group = slideElement("g",{fill:"none",opacity:pen.stops||pen.hatch?1:pen.opacity ?? 1});
    const inner = closed && pen.alignment==="in";
    const parts=tracks[pen.compound] || [[0,1]];
    if (inner) {
      const id="sl-clip-"+(++nextMarker);
      const clip=slideElement("clipPath",{id});
      const contour=node.cloneNode(false);
      contour.setAttribute("fill","black");
      clip.append(contour);
      svg.append(clip);
      group.setAttribute("clip-path","url(#"+id+")");
    }
    for(const [d,f] of parts) {
      const path=shiftedPath(node,(d+(inner && parts.length>1 ? .5 : 0))*weight);
      path.setAttribute("fill","none");
      path.setAttribute("stroke",ink);
      path.setAttribute("stroke-width",weight*f*(inner&&parts.length===1?2:1));
      path.setAttribute("stroke-linecap",pen.cap==="rnd"?"round":pen.cap==="sq"?"square":"butt");
      path.setAttribute("stroke-linejoin",pen.join || "round");
      path.setAttribute("stroke-miterlimit",Math.max(1,pen.miter || 4));
      if(pen.pattern?.length) {
        const pad=pen.cap==="rnd"||pen.cap==="sq"?f:0;
        path.setAttribute("stroke-dasharray",pen.pattern.map((x,i)=>Math.max(.0001,x+(i%2?pad:-pad))*weight).join(" "));
        if(pad) path.setAttribute("stroke-dashoffset",-pad*weight/2);
      }
      group.append(path);
    }
    if (pen.start||pen.end) {
      const carrier=node.cloneNode(false);
      carrier.setAttribute("fill","none");
      carrier.setAttribute("stroke","transparent");
      for (const k of ["start","end"]) if(pen[k]) {
        const stop=pen.stops?.at(k==="start"?0:-1);
        carrier.setAttribute("marker-"+k,lineEnd(svg,pen[k],k,stop?color(stop.color):ink,weight));
      }
      group.append(carrier);
    }
    svg.append(group);
  }
  if (item.paths?.length) {
    for (const part of item.paths) {
      let i=0;
      const data=part.data.split(" ").map(token=>isNaN(+token)?token:(+token)*(i++%2?h/part.height:w/part.width)).join(" ");
      const node = slideElement("path",{d:data,fill:part.fill ? color(item.fill) : "none","fill-opacity":part.opacity});
      svg.append(node);
      if (part.stroke && item.stroke) stroke(node,part.data.endsWith("Z"));
    }
    return svg;
  }
  const tip = Math.min(w*.5,Math.min(w,h)*(item.adjustment ?? (item.kind==="trapezoid"?25000:50000))/100000);
  let node;
  switch (item.kind) {
    case "arc": node = slideElement("path",{d:slideArc(w,h,pen.from ?? 270,pen.to ?? 0)}); break;
    case "line": case "straightConnector1": node = slideElement("line",{x1:0,y1:0,x2:w,y2:h});break;
    case "lineInv": node=slideElement("line",{x1:0,y1:h,x2:w,y2:0});break;
    case "ellipse": node=slideElement("ellipse",{cx:w/2,cy:h/2,rx:w/2,ry:h/2});break;
    default: {
      const points = {
        triangle:[[w/2,0],[w,h],[0,h]],
        trapezoid:[[tip,0],[w-tip,0],[w,h],[0,h]],
        diamond:[[w/2,0],[w,h/2],[w/2,h],[0,h/2]],
        homePlate:[[0,0],[w-tip,0],[w,h/2],[w-tip,h],[0,h]],
        chevron:[[0,0],[w-tip,0],[w,h/2],[w-tip,h],[0,h],[tip,h/2]],
        rightArrow:[[0,h/4],[w-tip,h/4],[w-tip,0],[w,h/2],[w-tip,h],[w-tip,h*.75],[0,h*.75]],
        downArrow:[[w/4,0],[w*.75,0],[w*.75,h-tip],[w,h-tip],[w/2,h],[0,h-tip],[w/4,h-tip]],
      }[item.kind];
      node=Array.isArray(points) ? slideElement("polygon",{points:points.join(" ")}) :
        slideElement("rect",{width:w,height:h,rx:item.kind==="roundRect"?Math.min(w,h)/6:0});
    }
  }
  const line = lineKinds.includes(item.kind);
  node.setAttribute("fill",line||item.kind==="arc"?"none":color(item.fill));
  node.setAttribute("fill-opacity",item.fillOpacity ?? 1);
  svg.append(node);
  if(item.stroke || line && !item.pen && !item.lineStyle) stroke(node,!line && item.kind!=="arc");
  return svg;
}

function renderTable(item) {
  const table = el("table","sl-table");
  const grid = item.table;
  const rows = item.text.split("\n").map(row=>row.split("\t"));
  if (!grid || grid.heights.length !== rows.length || grid.widths.length !== Math.max(...rows.map(s=>s.length))) {
    for (const row of rows) {
      const tr = table.insertRow();
      for (const cell of row) tr.insertCell().textContent = cell;
    }
    return table;
  }
  table.classList.add("sl-complex");
  const columns = el("colgroup");
  table.append(columns);
  const percent = (value,total) => 100 * value / Math.max(total,1)+"%";
  const sum = sizes => sizes.reduce((a,b)=>a+b,0);
  const width = sum(grid.widths), height = sum(grid.heights);
  for (const size of grid.widths) {
    const col = el("col");
    col.style.width = percent(size,width);
    columns.append(col);
  }
  const body = table.createTBody();
  for (const size of grid.heights) body.insertRow().style.height = percent(size,height);
  for (const box of grid.boxes || []) {
    const {r,c} = box, cell = grid.cells[r*grid.widths.length+c];
    if (!cell || !body.rows[r]) continue;
    const td = body.rows[r].insertCell();
    td.rowSpan = cell.rows;
    td.colSpan = cell.columns;
    td.dataset.row = r;
    td.dataset.col = c;
    td.style.background = color(box.fill);
    td.style.textAlign = box.align;
    td.style.verticalAlign = ({t:"top",ctr:"middle",b:"bottom"})[cell.anchor] || "top";
    const [l,t,rr,b] = cell.margins;
    td.style.padding = [t,rr,b,l].map(n=>n+"px").join(" ");
    ["Left","Top","Right","Bottom"].forEach((side,i)=>{
      const border = cell.borders[i] == null || cell.borders[i] === "auto" ? box.stroke : cell.borders[i];
      td.style["border"+side] = (cell.weights[i] ?? cell.weight)+"px solid "+color(border);
    });
    paintFont(td,box.style);
    const text = rows[r]?.[c] ?? "";
    const display = box.text.replace(/[\n\t]/g," ") === text ? box.text : text;
    if (!richText(td,cell.paragraphs,display)) td.textContent = display;
  }
  return table;
}

function renderShape(item, index, mediaUrl, drawChild) {
  const node = el("div", "sl-object");
  if (index >= 0) node.dataset.shape = index;
  if (item.hidden) node.style.display = "none";
  const align = ["left","center","right","justify"].includes(item.align) ? item.align : "left";
  Object.assign(node.style, {
    left:item.x + "px", top:item.y + "px",
    width: Math.max(item.width, 1) + "px", height: Math.max(item.height, 1) + "px",
    transform:(item.rotation?"rotate("+item.rotation+"deg)":"") + (item.kind==="picture"&&(item.flipX||item.flipY)?" scale("+(item.flipX?-1:1)+","+(item.flipY?-1:1)+")":""), backgroundColor:color(item.fill),
    boxShadow:item.stroke ? "inset 0 0 0 1px " + color(item.stroke) : "",
    borderRadius:item.kind === "ellipse" ? "50%" : item.kind === "roundRect" ? "12px" : "",
    color:color(item.color,"#1d343b"), fontFamily:fontCSS(item.font || "Arial"), textDecoration:item.underline?"underline":"none",
    fontSize:clamp(item.size || 18,1,1000) + "px", fontWeight:item.bold ? "700" : "400",
    fontStyle:item.italic ? "italic" : "normal", textAlign:align
  });
  const vector = item.paths?.length || lineKinds.includes(item.kind) ||
    ["arc","rightArrow","downArrow","chevron","homePlate","trapezoid","triangle","diamond"].includes(item.kind) ||
    (["rect","roundRect","ellipse","text"].includes(item.kind) && (item.fillOpacity != null || item.pen || item.lineStyle));
  if (vector) {
    node.style.backgroundColor = "transparent";
    node.style.boxShadow = "none";
    node.append(slidePaths(item));
  }
  if (item.kind === "group" || item.kind === "smartArt") {
    const frame = el("div", "sl-group");
    const v = item.viewport;
    const sx = v.width > 0 ? item.width / v.width : 1;
    const sy = v.height > 0 ? item.height / v.height : 1;
    // Reflect positions and child geometry, never glyphs or an entire DOM
    // subtree. The nested rotation changes sign for a single reflection.
    for (const child of item.visuals || item.children || []) {
      const local = {...child, x:(child.x-v.x)*sx, y:(child.y-v.y)*sy,
        width:child.width*sx, height:child.height*sy};
      if (item.flipX) {
        local.x = item.width-local.x-local.width;
        local.flipX = !child.flipX;
      }
      if (item.flipY) {
        local.y = item.height-local.y-local.height;
        local.flipY = !child.flipY;
      }
      if (!!item.flipX !== !!item.flipY) local.rotation = -(child.rotation || 0);
      frame.append(drawChild ? drawChild(local,-1) : renderShape(local,-1));
    }
    node.append(frame);
  } else if (item.kind === "chart" && item.chart) {
    node.append(chartSvg(item.chart,()=>undefined,item.width,item.height));
  } else if (["picture","object","chart"].includes(item.kind)) {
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
    node.append(renderTable(item));
  } else if (item.text) {
    const label = el("div","sl-label");
    if (vector) label.style.position = "relative";
    if (item.caps) label.style.textTransform = "uppercase";
    if (item.anchor === "ctr" || item.anchor === "b") {
      label.style.display = "flex";
      label.style.flexDirection = "column";
      label.style.justifyContent = item.anchor === "ctr" ? "center" : "flex-end";
    }
    if (item.insets?.length === 4) {
      const [left,top,right,bottom] = item.insets;
      const dx = item.kind==="ellipse" ? item.width*(1-Math.SQRT1_2)/2 : 0;
      const dy = item.kind==="ellipse" ? item.height*(1-Math.SQRT1_2)/2 : 0;
      const shoulder = item.kind==="homePlate"
        ? clamp(Math.min(item.width,item.height)*(item.adjustment??50000)/100000,0,item.width/2)/2 : 0;
      label.style.padding = [top+dy,right+dx+shoulder,bottom+dy,left+dx].map(n=>n+"px").join(" ");
    }
    if (!richText(label,item.paragraphs,item.text)) label.textContent = item.bullet ? item.text.split("\n").map(s=>item.bullet+" "+s).join("\n") : item.text;
    else node.style.textDecoration = "none";
    node.append(label);
  }
  return node;
}

export function mountSlides({host, toolbar, model, media = [], reading, change, notify}) {
  const links = new Map();
  function mediaLink(id) {
    if (Number.isInteger(id) && media[id] instanceof Blob && !links.has(id)) {
      links.set(id, URL.createObjectURL(media[id]));
    }
    return links.get(id);
  }
  function drawShape(item,index) {
    return renderShape(item,index,mediaLink(item.media),drawShape);
  }
  const { width, height, slides } = prepareDeck(model);
  const abort = new AbortController();
  const { signal } = abort;
  let index = positions.get(model) || 0, selected, editing, gesture, scale = 1, playing = false;
  let writing = false, thumbs = [], generation = 0, composing = false;
  let dragged, insertion;
  const slide = () => slides[index];
  const control = (text, title, fn, symbol, cls = "") => {
    const b = el("button", "sl-btn " + cls, text);
    b.type = "button";
    b.title = title;
    commandHint(b, title);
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
  root.addEventListener("compositionstart", () => { composing = true; });
  root.addEventListener("compositionend", () => { composing = false; });
  const rail = el("div","sl-rail");
  const list = el("div","sl-list");
  list.setAttribute("role","navigation");
  list.setAttribute("aria-label","幻灯片缩略图");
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
  const templateCanvas = el("div","sl-canvas sl-template-preview");
  templateCanvas.hidden = true;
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
  frame.append(canvas, templateCanvas);
  stage.append(frame);
  pane.append(stage,notes,bottom);
  root.append(rail,pane);
  host.replaceChildren(root);
  const readonly = () => reading || playing;
  const canText = item => item && !["object","picture","line","group","chart","smartArt"].includes(item.kind) &&
    !(item.placeholder === "pic" && !item.text);
  const controls = [];
  let removeSlide, copySlide, size, family, bold, italic, underline, ink, fill, pageBackground;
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
    batch(targets.map(s=>[s,{x:s.x+x-item.x,y:s.y+y-item.y,inherited:false}]));
  }
  function arrange(mode) {
    const targets = selection();
    if (!targets.length || readonly()) return;
    const plan = planSlides(model, index, "arrange", {mode, ids:targets.map(s => s.uid)});
    const byId = new Map(plan.shapes.map(s => [s.uid,s]));
    const geometry = ["x","y","width","height","rotation","flipX","flipY"];
    batch(targets.map(s => {
      const next = byId.get(s.uid);
      const attrs = Object.fromEntries(geometry.filter(k => (s[k] ?? false) !== next[k]).map(k => [k,next[k]]));
      if (s.inherited && !next.inherited) attrs.inherited = false;
      return [s,attrs];
    }));
  }
  function positionSet(axis, mode) {
    const actions = axis === "x" ? ["left","centerX","right"] : ["top","centerY","bottom"];
    arrange(mode === "space" ? (axis === "x" ? "distributeX" : "distributeY") : actions[2 * mode]);
  }
  function resizeTable(dr,dc){
    if(selected?.kind!=="table")return;
    const lines=selected.text.split("\n").map(row=>row.split("\t"));
    const rows=lines.length+dr,columns=Math.max(...lines.map(row=>row.length))+dc;
    if(rows<1||columns<1||rows*columns>10000||columns>1000)
      return notify("表格须保留至少一行一列，最多 1,000 列、10,000 格");
    const next = planSlides(model,index,"table",{shape:slide().shapes.indexOf(selected),rows,columns});
    patch(selected,{formatted:true,text:next.text,table:next.table});
  }
  function editCell(mode, value = "", rows = mergeRows, columns = mergeCols) {
    plan("cell", {row:cellRow, column:cellColumn, mode, value, rows, columns}, next =>
      patch(selected,{text:next.text,table:next.table,width:next.width,height:next.height}));
  }
  function addDiagram() {
    plan("diagramNew",{},item=>addShape({...item,x:(width-item.width)/2,y:(height-item.height)/2}));
  }
  function editDiagram(mode,value="",node=0) {
    plan("diagram",{mode,value,node},item=>{
      const {diagramColor,diagramLayout,diagramReverse,text,visuals,viewport}=item;
      batch([[selected,{diagramColor,diagramLayout,diagramReverse,text,visuals,viewport}]]);
    });
  }
  function addChart() {
    plan("chartNew", {}, item => addShape({...item,x:(width-item.width)/2,y:(height-item.height)/2}));
  }
  function editChart({title = selected.chart.title, kind = selected.chart.kind, value = selected.chartText}) {
    plan("chart", {title,kind,value}, next => patch(selected,{chart:next.chart,chartText:next.chartText}));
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
    pageBackground.value = color(slide()?.background,"#FFFFFF");
    copySlide.disabled = !slide();
    removeSlide.disabled = slides.length < 2;
  }
  function patch(target, values) {
    if (readonly() || !target || Object.keys(values).every(k => values[k] === target[k])) return;
    if (target.inherited && ["x","y","width","height","rotation","flipX","flipY"].some(k=>k in values)) values = {...values,inherited:false};
    const changes = Object.entries(values).filter(([key,value])=>value!==target[key]);
    const next = Object.fromEntries(changes);
    change(() => Object.assign(target,next), undefined, {page:slide(),target,keys:Object.keys(next)});
  }
  function format(values) {
    const updates = selection().filter(canText).map(s=>{
      const props = {...values,formatted:true};
      if (s.paragraphs?.length)
        props.paragraphs = planSlides(model,index,"formatLabel",{shape:slide().shapes.indexOf(s),style:values});
      return [s,props];
    });
    if (updates.length === 1) patch(...updates[0]);
    else if (updates.length > 1) batch(updates);
  }
  function editValue(target,values) {
    // Keep native composition and caret state while the host records history.
    writing = true;
    try { patch(target,values); } finally { writing = false; }
  }
  notes.oninput = () => editValue(slide(),{notes:notes.value});
  function insertSlide(copy, kind = "obj") {
    if (readonly()) return;
    if (!templateCanvas.hidden) tab = "";
    const at = slide() ? index + 1 : 0;
    // Source IDs address the immutable imported data, including passive objects.
    const added = copy && slide()
      ? {...structuredClone(slide()),uid:allocate(model,"slide")}
      : planSlides(model,index,"newSlide",{kind});
    selected = undefined;
    index = at;
    change(() => slides.splice(at,0,added));
    reveal();
    stage.focus({preventScroll:true});
  }
  function newSlideMenu() {
    const add = tool("新建页","新建幻灯片",() => insertSlide(false),"plus","sl-new");
    const toggle = tool("","选择新建幻灯片版式",null,null,"sl-layout-toggle");
    const menu = el("div","sl-layout-menu");
    const heading = el("strong");
    menu.popover = "auto";
    menu.setAttribute("role","menu");
    menu.setAttribute("aria-label","新建幻灯片版式");
    toggle.popoverTargetElement = menu;
    toggle.setAttribute("aria-haspopup","menu");
    toggle.setAttribute("aria-expanded","false");
    menu.append(heading);
    const choices = Object.entries(layouts).map(([kind,label]) => {
      const choice = el("button","sl-layout-choice");
      choice.type = "button";
      choice.setAttribute("role","menuitem");
      choice.tabIndex = -1;
      choice.append(layoutPreview(kind),el("span","",label));
      choice.onclick = () => {
        menu.hidePopover();
        insertSlide(false,kind);
      };
      menu.append(choice);
      return choice;
    });
    choices[0].autofocus = true;
    const position = () => {
      const {left,bottom} = add.getBoundingClientRect();
      menu.style.setProperty("--sl-left",left + "px");
      menu.style.setProperty("--sl-top",bottom + 6 + "px");
    };
    menu.addEventListener("beforetoggle",event => {
      const open = event.newState === "open";
      toggle.setAttribute("aria-expanded",open);
      if (open) {
        heading.textContent = model.theme.name + " 主题";
        position();
      }
    });
    window.addEventListener("resize",() => {
      if (menu.matches(":popover-open")) position();
    },{signal});
    toggle.onkeydown = event => {
      if (event.key !== "ArrowDown") return;
      event.preventDefault();
      menu.showPopover();
      choices[0].focus();
    };
    menu.onkeydown = event => {
      const i = choices.indexOf(event.target);
      const next = {ArrowLeft:i-1,ArrowRight:i+1,ArrowUp:i-3,ArrowDown:i+3,Home:0,End:choices.length-1}[event.key];
      if (event.key === "Tab") return menu.hidePopover();
      if (next === undefined) return;
      event.preventDefault();
      choices[clamp(next,0,choices.length-1)].focus();
    };
    // Immediately after creating a document the home button is hidden and
    // focus is on the body. Keep the shortcut local to the slide editor.
    document.addEventListener("keydown",event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "m" ||
          event.defaultPrevented || event.isComposing || composing || readonly() || !templateCanvas.hidden ||
          root.closest("[inert],[hidden]") || document.querySelector("dialog[open]")) return;
      if (event.target !== document.body && !root.contains(event.target) && !toolbar.contains(event.target)) return;
      if (event.target !== editing && event.target.closest("textarea,input,select,[contenteditable=true]")) return;
      event.preventDefault();
      if (menu.matches(":popover-open")) menu.hidePopover();
      editing?.blur();
      insertSlide(false);
    },{signal});
    toolbar.append(menu);
  }
  function deleteSlide() {
    if (readonly() || slides.length <= 1) return;
    const at = index;
    selected = undefined;
    change(() => slides.splice(at,1));
    reveal();
  }
  function removeShape() {
    if (readonly() || !selected) return;
    const page = slide(), ids = selection().map(item => item.uid);
    const next = planSlides(model, index, "remove", {ids});
    const items = new Map(page.shapes.map(s => [s.uid, s]));
    multiple.clear();
    selected = undefined;
    batch([[page, {shapes:next.shapes.map(s => items.get(s.uid)), animations:next.animations}]]);
  }
  function addShape(item, edit = false) {
    if (readonly() || signal.aborted) return false;
    if (!templateCanvas.hidden) tab = "";
    if (!slide()) insertSlide(false);
    if (!slide()) return false;
    const list = slide().shapes, at = list.length;
    item.uid = allocate(model,"shape");
    change(() => {
      list.push(item);
      if (slide()?.shapes === list) {
        multiple.clear();
        selected = item;
      }
    });
    if (list[at] !== item) return false;
    if (edit) begin(true);
    else stage.focus({preventScroll:true});
    return true;
  }
  function add(kind) {
    if(kind==="table")return addShape(shape("table",width*.28,height*.35,width*.44,height*.3,{text:"项目\t数值\n示例\t100",size:18}));
    if(kind==="line")return addShape(shape("line",width*.35,height*.4,width*.3,height*.2,{stroke:"44637e"}));
    const text = kind === "text";
    const w = width*(text ? .4 : .2), h = text ? Math.max(height*.1,46) : Math.min(w,height*.25);
    addShape(shape(kind, (width-w)/2, (height-h)/2, w, h, text ?
      {text:"输入文字",size:24} : {fill:"E8AC79"}),text);
  }
  function copySelection(cut = false) {
    if (!selected || readonly()) return;
    clipboard = structuredClone(selection());
    if (cut) removeShape();
    else options();
  }
  function copyItem(item) {
    const entries = Array.isArray(item) ? item : [item];
    if (!entries.length || readonly()) return;
    const copies = structuredClone(entries);
    const shapes = entries.map(({insertedImage,image,media,...s})=>s);
    const next = planSlides(model,index,"duplicateShapes",{model:{slides:[{shapes}]}});
    function assignIds(copy, allocated, nested) {
      if (nested) copy.sourceMember ??= copy.uid;
      copy.uid = allocated.uid;
      copy.placeholder = "";
      copy.placeholderIndex = 0;
      copy.inherited = false;
      copy.children?.forEach((child,i)=>assignIds(child,allocated.children[i],true));
    }
    copies.forEach((s,i)=>{
      assignIds(s,next.shapes[i],false);
      s.x += 12;
      s.y += 12;
    });
    multiple.clear();
    if (copies.length > 1) copies.forEach(s=>multiple.add(s));
    selected = copies[0];
    batch([[slide(),{shapes:[...slide().shapes,...copies]}]]);
  }
  const file = el("input");
  file.type = "file";
  file.accept = "image/png,image/jpeg,image/webp";
  file.hidden = true;
  let imageRequest;
  file.oncancel = () => { imageRequest = undefined; };
  file.onchange = () => {
    const source = file.files[0], request = imageRequest;
    imageRequest = undefined;
    file.value = "";
    if (source && !signal.aborted && (!request || request.version === generation))
      insertImage(source,undefined,request?.slot);
  };
  function pickImage(slot) {
    imageRequest = {version:generation, slot};
    file.click();
  }
  function dropPoint(clientX, clientY) {
    if (signal.aborted || readonly() || !templateCanvas.hidden || !slide() || composing || dragged || gesture ||
        !Number.isFinite(clientX) || !Number.isFinite(clientY)) return;
    const box = canvas.getBoundingClientRect();
    if (clientX < box.left || clientX >= box.right || clientY < box.top || clientY >= box.bottom) return;
    return { x:(clientX-box.left)*width/box.width, y:(clientY-box.top)*height/box.height };
  }
  function place(item, point) {
    Object.assign(item, placeShape(model, item, point));
    return addShape(item);
  }
  async function insertImage(source, at, slot) {
    const target = slide(), version = generation;
    let image;
    try {
      image = await readOfficeImage(source);
    } catch (error) {
      if (!signal.aborted) notify(error.message);
      return false;
    }
    if (signal.aborted || readonly() || target !== slide() || generation !== version) return false;
    if (at) {
      const next = dropPoint(at.clientX, at.clientY);
      if (!next || next.x !== at.x || next.y !== at.y) return false;
    }
    if (slot) {
      if (!target.shapes.includes(slot) || slot.text || slot.placeholder !== "pic") return false;
      const factor = Math.min(slot.width/image.width,slot.height/image.height);
      const w = image.width*factor, h = image.height*factor;
      const picture = shape("picture",slot.x+(slot.width-w)/2,slot.y+(slot.height-h)/2,w,h,{
        uid:allocate(model,"shape"), placeholder:"pic", placeholderIndex:slot.placeholderIndex,
        rotation:slot.rotation, image:image.src, insertedImage:image.src
      });
      // Replace the empty frame and retarget its effects in a single undo step.
      multiple.clear();
      selected = picture;
      batch([[target,{
        shapes:target.shapes.map(s => s === slot ? picture : s),
        animations:target.animations.map(a => a.target === slot.uid ? {...a,target:picture.uid} : a)
      }]]);
      stage.focus({preventScroll:true});
      return target.shapes.includes(picture);
    }
    const factor = Math.min(width*.7 / image.width, height*.7 / image.height, 1);
    return place(shape("picture", 0, 0, image.width*factor, image.height*factor, {
      image:image.src, insertedImage:image.src
    }), at || {x:width/2, y:height/2});
  }
  function dropImage(source, clientX, clientY) {
    const point = dropPoint(clientX, clientY);
    return point ? insertImage(source, {...point, clientX, clientY}) : false;
  }
  function dropText(value, clientX, clientY) {
    const point = dropPoint(clientX, clientY);
    if (!point || typeof value !== "string" || !value || value.includes("\0")) return false;
    const item = shape("text", 0, 0, width*.6, height*.7, {
      text:value.replace(/\r\n?/g, "\n"), size:24, font:model.theme.body, color:model.theme.colors[0]
    });
    // Measure with the actual slide font and wrapping before committing the frame.
    const sample = renderShape(item, -1);
    Object.assign(sample.style, {visibility:"hidden", width:"max-content", maxWidth:item.width+"px", height:"auto"});
    canvas.append(sample);
    try {
      item.width = Math.min(item.width, Math.max(64, sample.offsetWidth + 2));
      sample.style.width = item.width + "px";
      item.height = Math.min(item.height, Math.max(42, sample.offsetHeight + 2));
      sample.style.height = item.height + "px";
      item.size = fitText(sample, item.size);
    } finally {
      sample.remove();
    }
    return place(item, point);
  }
  frame.addEventListener("dragover", event => {
    const data = event.dataTransfer;
    if (!data || !dropPoint(event.clientX, event.clientY)) return;
    const supported = data.types.includes("Files")
      ? [...data.items].some(item => item.type === "image/png" || item.type === "image/jpeg")
      : data.types.includes("text/plain") || data.types.includes("text/uri-list");
    if (!supported) return;
    const bounds = frame.getBoundingClientRect();
    frame.style.setProperty("--drop-x", event.clientX - bounds.left + "px");
    frame.style.setProperty("--drop-y", event.clientY - bounds.top + "px");
    frame.classList.add("sl-drop");
  });
  frame.addEventListener("dragleave", event => {
    if (!frame.contains(event.relatedTarget)) frame.classList.remove("sl-drop");
  });
  frame.addEventListener("drop", () => frame.classList.remove("sl-drop"));
  if (!reading) {
    newSlideMenu();
    copySlide = tool("","复制当前幻灯片",() => insertSlide(true),"copyPage");
    removeSlide = tool("","删除当前幻灯片",deleteSlide,"removePage");
    divider();
    tool("","插入文本框",() => add("text"),"textbox");
    tool("","插入矩形",() => add("rect"),"rect");
    tool("","插入椭圆",() => add("ellipse"),"ellipse");
    tool("","插入图片",() => pickImage(),"image");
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
    for (const [label,align] of [["居左","left"],["居中","center"],["居右","right"],["两端对齐","justify"]]) {
      controls.push([tool("",label,() => format({align}),align === "justify" ? "两端" : label),true]);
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
    pageBackground = swatch("背景",background => patch(slide(),{background,inheritBackground:false,clearPicture:true}));
    controls.push([tool("","删除所选对象",removeShape,"删除对象"),false]);
  }

  const nav = el("div", "sl-design");
  const tools = el("div", "sl-options");
  const railTabs = el("div", "sl-tabs");
  let tab = "",
    focusEffect = -1;
  const collapsed = new Set();
  const groups = ["排列","幻灯片","设计","切换","动画","放映","对象","表格","母版","图表","备注页"];
  let templateId = 0, templateMember = 0, childId = 0, cellRow = 0, cellColumn = 0, mergeRows = 1, mergeCols = 2;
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
    change(() => {
      for (const [item, props] of updates) Object.assign(item, props);
    });
  }
  function range(at = index) {
    let a = at,
      b = at + 1;
    const key = slides[at].section;
    while (a > 0 && slides[a - 1].section === key) a--;
    while (b < slides.length && slides[b].section === key) b++;
    return [a, b];
  }
  function applyOutline(plan, current) {
    const pages = new Map(slides.map(s => [s.uid, s]));
    change(() => {
      const ordered = plan.map(({uid, section, sectionName}) =>
        Object.assign(pages.get(uid), {section, sectionName}));
      slides.splice(0, slides.length, ...ordered);
      index = slides.indexOf(current);
    });
  }
  function section(mode, name) {
    if (!slide() || readonly()) return;
    if (mode === "new") name = "新节 " + (index + 1);
    applyOutline(planSlides(model, index, "section", {mode, name}), slide());
    if (mode === "new") tools.querySelector("input")?.select();
  }
  function movePage(target, after, from = index) {
    const item = slides[from];
    if (readonly() || !item || !slides[target] || from === target) return;
    applyOutline(planSlides(model, from, "move", {target, after}), item);
    reveal();
  }
  function design(theme) {
    const plan = planSlides(model, index, "design", {name:theme.name});
    const updates = [[model, {theme:plan.theme}]];
    for (const [i,p] of slides.entries()) {
      const next = plan.slides[i];
      updates.push([p, {background:next.background,inheritBackground:false}]);
      p.shapes.forEach((s,j) => {
        const {font, color, fill, stroke, paragraphs} = next.shapes[j];
        const attrs = canText(s) ? {font, color, fill, stroke, formatted:true} : {fill, stroke};
        if (paragraphs && s.paragraphs) attrs.paragraphs = paragraphs;
        updates.push([s,attrs]);
      });
    }
    batch(updates);
  }
  function layout(kind) {
    const current = slide(), next = planSlides(model, index, "layout", {kind});
    const updates = [], prior = new Map(current.shapes.map(s => [s.uid,s]));
    const shapes = next.shapes.map(shape => {
      const item = prior.get(shape.uid);
      if (!item) return shape;
      const {placeholder, placeholderIndex, x, y, width, height, rotation, align, paragraphs} = shape;
      const attrs = {placeholder, placeholderIndex};
      if (placeholder) {
        Object.assign(attrs,{x,y,width,height,rotation,align,inherited:false,formatted:true});
        if (paragraphs && item.paragraphs) attrs.paragraphs = paragraphs;
        if (!item.text && item.kind === "text")
          for (const key of ["font","size","color","bold","italic","underline"]) attrs[key] = shape[key];
      }
      updates.push([item,attrs]);
      return item;
    });
    updates.push([current, {layout:kind, layoutId:0, layoutName:next.layoutName, shapes}]);
    batch(updates);
  }
  function layer(delta,edge=false){
    if(!selected||readonly())return;
    const objects=slide().shapes,from=objects.indexOf(selected);
    const to=edge?(delta<0?0:objects.length-1):from+delta;
    if(from===to||from<0||to<0||to>=objects.length)return;
    change(() => objects.splice(to, 0, ...objects.splice(from, 1)));
  }
  function plan(command, options, apply) {
    try {
      apply(planSlides(model,index,command,{shape:slide().shapes.indexOf(selected),...options}));
    } catch (error) {
      notify(error.message || "未能应用更改");
    }
  }
  function updateTemplates(cmd, options) {
    plan(cmd,options,next=>{
      const templates = withImportedMedia(next.templates,model.templates);
      if (cmd === "templateShape" && options.mode === "background")
        templates.find(t=>t.uid===options.uid).clearPicture = true;
      const additions = templates.filter(t=>!model.templates.some(old=>old.uid === t.uid));
      if (options.mode === "duplicate") {
        const source = model.templates.find(t=>t.uid === options.uid);
        const originals = [source,...model.templates.filter(t=>t.parent === options.uid)];
        additions.forEach((t,i)=>{
          if (!originals[i]) return;
          t.sourceTemplate = originals[i].sourceTemplate ?? originals[i].uid;
          t.backgroundMedia = originals[i].backgroundMedia;
          t.shapes = withImportedMedia(t.shapes,originals[i].shapes);
        });
      }
      if (additions.length && cmd === "templates") {
        templateId = (options.mode === "layout" ? additions.at(-1) : additions[0]).uid;
        templateMember = 0;
      }
      if (cmd === "templateShape" && ["addText","addSlot"].includes(options.mode))
        templateMember = templates.find(t=>t.uid===options.uid).shapes.at(-1).uid;
      const updates = [[model,{templates}]];
      next.slides.forEach((p,i)=>{
        const original = slides[i];
        const attrs = {layout:p.layout,layoutId:p.layoutId,layoutName:p.layoutName,background:p.background};
        if (cmd === "notesNumber" && i === index && !options.master)
          attrs.notesPage = original.notesPage ? withImportedMedia([p.notesPage],[original.notesPage])[0] : p.notesPage;
        if (cmd !== "notesNumber") {
          const byUid = new Map(original.shapes.map(s=>[s.uid,s]));
          attrs.shapes = p.shapes.map(s=>{
            const prior = byUid.get(s.uid);
            if (!prior) return s;
            const {x,y,width,height,rotation,flipX,flipY,placeholder,placeholderIndex} = s;
            updates.push([prior,{x,y,width,height,rotation,flipX,flipY,placeholder,placeholderIndex,inherited:!!s.inherited}]);
            return prior;
          });
        }
        updates.push([original,attrs]);
      });
      batch(updates);
      showTools();
    });
  }
  function activeTemplate(templates) {
    return templates.find(t=>t.uid === templateId) ||
      templates.find(t=>t.uid === slide()?.layoutId) || templates[0];
  }
  function showTools() {
    tools.replaceChildren();
    tools.hidden = !tab;
    templateCanvas.hidden = true;
    templateCanvas.replaceChildren();
    canvas.hidden = false;
    if (pageBackground) pageBackground.disabled = !slide();
    if (!reading) help.textContent = "双击编辑文字，拖动调整位置";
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
    const input = (name, value, action, type = "number", allowEmpty = false) => {
      const label = el("label", "", name);
      const node = el("input");
      node.type = type;
      node.value = value;
      node.setAttribute("aria-label", name);
      if (type === "number") {
        node.min = -1000000;
        node.max = 1000000;
        node.step = "any";
      }
      node.onchange = () => {
        if (node.checkValidity() && (allowEmpty || node.value !== ""))
          action(type === "number" ? +node.value : node.value);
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
    const shapeFields = (item, update) => {
      if (canText(item) && item.kind !== "table") input("对象文字",item.text,v=>update("text",v),"text",true);
      for (const [key,name] of [["x","左"],["y","上"],["width","宽度"],["height","高度"],["rotation","旋转角度"]])
        input(name,item[key],v=>update(key,String(v)));
      button("水平翻转",()=>update("flipX"),item.flipX);
      button("垂直翻转",()=>update("flipY"),item.flipY);
      if (canText(item)) {
        input("文字大小",item.size,v=>update("size",String(v)));
        input("文字颜色",color(item.color,"#203345"),v=>update("color",v.slice(1)),"color");
        input("对象填充",color(item.fill,"#ffffff"),v=>update("fill",v.slice(1)),"color");
      }
    };
    if (tab === "母版") {
      const available = model.templates.filter(t=>t.kind !== "notesMaster");
      const entry = activeTemplate(available);
      const uid = entry?.uid ?? 0;
      const manage = (mode,value="")=>updateTemplates("templates",{mode,value,uid});
      button("新建母版",()=>manage("master","母版 "+(available.length+1)));
      button("新建版式",()=>manage("layout","自定义版式 "+(available.length+1)));
      if (entry) {
        choose("母版和版式",Object.fromEntries(available.map(t=>[t.uid,(t.kind==="master"?"母版 · ":"版式 · ")+(t.name||t.layout)])),uid,
          value=>{templateId=+value;templateMember=0;showTools()});
        button("应用版式",()=>manage("apply"),p.layoutId === uid,entry.kind !== "layout");
        input("名称",entry.name,v=>manage("rename",v),"text");
        button("复制",()=>manage("duplicate",(entry.name||"版式")+" 副本"));
        button("删除",()=>manage("remove"),false,slides.some(s=>s.layoutId===uid) || available.some(t=>t.parent===uid));
        const box = entry.shapes.find(s=>s.uid===templateMember) || entry.shapes[0];
        const update = (mode,value="") => updateTemplates("templateShape",{uid,member:box?.uid ?? 0,mode,value});
        if (!readonly()) showTemplate(entry,box);
        input("模板背景",color(entry.background,"#ffffff"),v=>update("background",v.slice(1)),"color");
        button("新增文本",()=>update("addText","母版文字"));
        button("新增占位符",()=>update("addSlot","内容占位符"));
        if (entry.kind === "layout") button("母版图形",()=>update("showMaster"),entry.showMaster);
        if (box) {
          choose("模板对象",Object.fromEntries(entry.shapes.map(s=>[s.uid,s.name || s.placeholder || s.kind])),box.uid,v=>{templateMember=+v;showTools()});
          shapeFields(box,update);
          button("删除模板对象",()=>update("removeShape"));
        }
      }
      button("显示背景图形",()=>patch(p,{showMaster:p.showMaster === false}),p.showMaster !== false);
    }
    if (tab === "幻灯片") {
      button("新建节", () => section("new"));
      if (p.section) {
        const [a, b] = range();
        input("节名称", p.sectionName, (v) => section("rename", v), "text");
        button("上移节", () => section("up"), false, !a);
        button("下移节", () => section("down"), false, b === slides.length);
        button("移除节", () => section("remove"));
      }
      button("上移页", () => movePage(index-1, false), false, index === 0);
      button("下移页", () => movePage(index+1, true), false, index === slides.length - 1);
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
      const diagonal = (effect) => effect === "cover" || effect === "pull";
      for (const [effect, name] of Object.entries({
        none: "无",
        cut: "切入",
        fade: "淡化",
        push: "推进",
        wipe: "擦除",
        cover: "覆盖",
        pull: "揭开",
        dissolve: "溶解",
      }))
        button(name, () => update({
          effect, direction: !diagonal(effect) && t.direction.length > 1 ? "l" : t.direction,
        }), t.effect === effect);
      if (diagonal(t.effect) || t.effect === "push" || t.effect === "wipe") {
        const directions = { l: "向左", r: "向右", u: "向上", d: "向下" };
        if (diagonal(t.effect)) Object.assign(directions, { lu: "左上", ru: "右上", ld: "左下", rd: "右下" });
        choose("方向", directions, t.direction, (direction) => update({ direction }));
      }
      if (t.effect !== "none" && t.effect !== "cut")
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
      button("剪切", () => copySelection(true), false, off);
      button("复制", () => copySelection(), false, off);
      button("粘贴", () => copyItem(clipboard), false, !clipboard);
      button("复制对象", () => copyItem(selection()), false, off);
      button("全选对象",selectAll);
      button("圆角矩形",()=>add("roundRect"));
      button("直线",()=>add("line"));
      for(const [name,prop] of [["水平翻转","flipX"],["垂直翻转","flipY"]])button(name,()=>arrange(prop),!!selected?.[prop],off);
      button("项目符号",()=>format({bullet:selected?.bullet?"":"•"}),!!selected?.bullet,!canText(selected));
      const setInk=ink=>batch(chosen.map(s=>[s,{stroke:ink,lineStyle:slideLineStyle(s,{stops:undefined,hatch:undefined,tile:undefined})}]));
      button("无轮廓",()=>setInk(""),false,off);
      if(!off) {
        input("轮廓",color(selected.stroke,"#365b75"),v=>setInk(v.slice(1).toUpperCase()),"color");
        const pen=slideLineStyle(selected,{});
        const edit=fields=>batch(chosen.map(s=>[s,{stroke:s.stroke||"365B75",lineStyle:slideLineStyle(s,typeof fields==="function"?fields(slideLineStyle(s,{})):fields)}]));
        input("线宽",pen.width,v=>edit({width:clamp(v,0,1584)}));
        choose("线型",{solid:"实线",sysDash:"短划线",sysDot:"短点线",sysDashDot:"短划点线",sysDashDotDot:"短划双点线",dot:"点线",dash:"虚线",lgDash:"长虚线",dashDot:"划点线",lgDashDot:"长划点线",lgDashDotDot:"长划双点线",custom:"自定义"},pen.dash,dash=>edit(dash==="custom"?{dash,pattern:pen.pattern.length?pen.pattern:[4,3]}:{dash}));
        if(pen.dash==="custom") input("线段和间隔",pen.pattern.join(" "),v=>{
          const pattern=v.trim().split(/\s+/).map(Number);
          if(pattern.length && pattern.length<=256 && !(pattern.length%2) && pattern.every((x,i)=>x>=0&&x<=21474&&(i%2===0||x+pattern[i-1]>0))) edit({dash:"custom",pattern});
        },"text");
        choose("复合线",{sng:"单线",dbl:"双线",thickThin:"粗细线",thinThick:"细粗线",tri:"三线"},pen.compound,compound=>edit({compound}));
        choose("线帽",{flat:"平头",sq:"方头",rnd:"圆头"},pen.cap,cap=>edit({cap}));
        choose("连接",{round:"圆角",bevel:"斜角",miter:"尖角"},pen.join,join=>edit({join}));
        if(pen.join==="miter")input("斜接限制",pen.miter,v=>edit({miter:clamp(v,1,10000)}));
        choose("对齐",{ctr:"居中",in:"内沿"},pen.alignment,alignment=>edit({alignment}));
        for(const [key,label] of [["start","起点"],["end","终点"]]) {
          const endpoint=fields=>edit(p=>({[key]:{w:"med",len:"med",...p[key],...fields}}));
          choose(label,{none:label+"无箭头",triangle:"三角形",stealth:"燕尾形",arrow:"开放箭头",diamond:"菱形",oval:"椭圆形"},pen[key]?.kind||"none",kind=>endpoint({kind}));
          if(pen[key]) for(const [k,title] of [["w","宽度"],["len","长度"]]) choose(label+title,{sm:"小",med:"中",lg:"大"},pen[key][k],size=>endpoint({[k]:size}));
        }
        input("不透明度 (%)",100*pen.opacity,v=>edit({opacity:clamp(v/100,0,1)}));
        const pattern = name => plan("lineFill",{mode:"linePattern",value:name+" 000000 FFFFFF"},fill=>
          edit({hatch:fill.hatch,tile:fill.tile,stops:undefined,background:pen.background||"FFFFFF",backgroundOpacity:pen.opacity}));
        const foreground = selected.stroke || "365B75";
        const stops = pen.stops?.length ? pen.stops : [{color:foreground,position:0,opacity:pen.opacity},{color:"8FDACA",position:1,opacity:pen.opacity}];
        const gradient = (values,radial=pen.radial,angle=pen.angle||0)=>{
          const value=[radial?"radial":angle,...values.map(s=>[s.color,s.position,s.opacity].join("/"))].join(" ");
          plan("lineFill",{mode:"lineGradient",value},fill=>edit({stops:fill.stops,angle:fill.angle,radial:fill.radial,
            scaled:fill.scaled,hatch:undefined,tile:undefined}));
        };
        choose("线条填充",{solid:"纯色",linear:"线性渐变",radial:"径向渐变",pattern:"图案"},
          pen.hatch?"pattern":pen.stops?.length?pen.radial?"radial":"linear":"solid",mode=>{
            if (mode==="pattern") pattern("diagCross");
            else if(mode==="solid")setInk(foreground);
            else gradient(stops,mode==="radial");
          });
        if(pen.hatch) {
          choose("图案类型",patternLabels,pen.hatch,pattern);
          input("图案底色",color(pen.background,"#ffffff"),v=>edit({background:v.slice(1).toUpperCase()}),"color");
        } else if(pen.stops?.length) {
          if(!pen.radial)input("渐变角度",pen.angle||0,v=>gradient(stops,false,v));
          for(const [i,s] of stops.entries()){
            const update=changes=>gradient(stops.with(i,{...s,...changes}));
            input("渐变颜色 "+(i+1),color(s.color),v=>update({color:v.slice(1).toUpperCase()}),"color");
            input("渐变位置 "+(i+1),100*s.position,v=>update({position:clamp(v/100,stops[i-1]?.position??0,stops[i+1]?.position??1)}));
            if(stops.length>2)button("移除光圈 "+(i+1),()=>gradient(stops.filter((_,j)=>j!==i)));
          }
          if(stops.length<256)button("添加光圈",()=>{
            let k=1;
            for(let i=2;i<stops.length;i++) if(stops[i].position-stops[i-1].position>stops[k].position-stops[k-1].position)k=i;
            const mid=(stops[k-1].position+stops[k].position)/2;
            gradient(stops.toSpliced(k,0,{...stops[k-1],position:mid}));
          });
        }
      }
      for(const [name,axis] of [["横向分布","x"],["纵向分布","y"]])button(name,()=>positionSet(axis,"space"),false,chosen.length<3);
      for(const [name,key] of [["等宽","width"],["等高","height"]])button(name,()=>arrange(key === "width" ? "sameWidth" : "sameHeight"),false,chosen.length<2);
      tools.append(el("span","sl-tip",chosen.length>1?"已选 "+chosen.length+" 个对象":"Shift + 单击可多选"));
    }
    if(tab==="表格"){
      const off=selected?.kind!=="table";
      button("插入表格",()=>add("table"));
      for(const [name,r,c] of [["添加行",1,0],["删除末行",-1,0],["添加列",0,1],["删除末列",0,-1]])button(name,()=>resizeTable(r,c),false,off);
      button("编辑内容",()=>begin(true),false,off);
      if (!off) {
        const grid = selected.table;
        const lines = selected.text.split("\n").map(r=>r.split("\t"));
        const rows = lines.length, columns = Math.max(...lines.map(r=>r.length));
        cellRow = clamp(cellRow,0,rows-1);
        cellColumn = clamp(cellColumn,0,columns-1);
        const entry = grid?.cells[cellRow*columns+cellColumn];
        const edit = editCell;
        for (const [key,name] of [["firstRow","首行"],["bandRow","带状行"],["firstCol","首列"],["bandCol","带状列"],["lastRow","末行"],["lastCol","末列"]])
          button(name,()=>edit(key),!!grid?.[key]);
        input("行号",cellRow+1,n=>{cellRow=clamp(Math.trunc(n)-1,0,rows-1);showTools()});
        input("列号",cellColumn+1,n=>{cellColumn=clamp(Math.trunc(n)-1,0,columns-1);showTools()});
        input("单元格文字",lines[cellRow][cellColumn] ?? "",v=>edit("text",v),"text",true);
        input("合并行数",mergeRows,n=>mergeRows=clamp(Math.trunc(n),1,rows));
        input("合并列数",mergeCols,n=>mergeCols=clamp(Math.trunc(n),1,columns));
        button("合并单元格",()=>edit("merge"));
        button("拆分单元格",()=>edit("split"));
        input("行高",grid?.heights[cellRow] ?? selected.height/rows,v=>edit("height",String(v)));
        input("列宽",grid?.widths[cellColumn] ?? selected.width/columns,v=>edit("width",String(v)));
        input("单元格填充",color(entry?.fill,"#ffffff"),v=>edit("fill",v.slice(1)),"color");
        const style = entry?.paragraphs[0]?.runs[0]?.style ??
          grid?.boxes.find(b=>b.r===cellRow && b.c===cellColumn)?.style ?? selected;
        input("单元格字体",style.font,v=>edit("font",v),"text");
        input("单元格字号",style.size,v=>edit("size",String(v)));
        input("单元格字色",color(style.color,"#202124"),v=>edit("color",v.slice(1)),"color");
        for (const [key,name] of [["bold","单元格加粗"],["italic","单元格斜体"],["underline","单元格下划线"]])
          button(name,()=>edit(key),!!style[key]);
        input("边框颜色",color(entry?.stroke,"#CBD6DD"),v=>edit("stroke",v.slice(1)),"color");
        input("边框宽度",entry?.weight ?? .75,v=>edit("weight",String(v)));
        choose("垂直对齐",{t:"靠上",ctr:"居中",b:"靠下"},entry?.anchor || "t",v=>edit("anchor",v));
        choose("文字对齐",{left:"居左",center:"居中",right:"居右"},entry?.align || "left",v=>edit("align",v));
      }
      tools.append(el("span","sl-tip","双击编辑，Tab 分列，回车分行"));
    }
    if(tab==="图表") {
      button("插入图表",addChart);
      button("插入 SmartArt",addDiagram);
      if(selected?.kind==="smartArt") {
        const outline=el("textarea","sl-chart-input");
        outline.setAttribute("aria-label","SmartArt 大纲");
        outline.value=selected.text;
        outline.onkeydown=e=>{
          if(e.key==="Tab"&&!e.shiftKey) {
            e.preventDefault();
            outline.setRangeText("\t",outline.selectionStart,outline.selectionEnd,"end");
          }
          if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)) {e.preventDefault();outline.blur();}
        };
        outline.onchange=()=>editDiagram("outline",outline.value);
        tools.append(outline);
        const gallery = el("select");
        gallery.title = "SmartArt 布局";
        gallery.setAttribute("aria-label", gallery.title);
        const groups = new Map();
        for (const {key, category, name} of diagramLayouts) {
          if (!groups.has(category)) {
            const group = el("optgroup");
            group.label = category;
            gallery.append(group);
            groups.set(category,group);
          }
          groups.get(category).append(new Option(name,key));
        }
        if (!diagramLayouts.some(entry=>entry.key===selected.diagramLayout))
          gallery.add(new Option("文档自定义布局",selected.diagramLayout));
        gallery.value = selected.diagramLayout;
        gallery.onchange = () => editDiagram("layout",gallery.value);
        tools.append(gallery);
        input("SmartArt 颜色",color(selected.diagramColor,"#4472C4"),v=>editDiagram("color",v.slice(1).toUpperCase()),"color");
        button("主题颜色",()=>editDiagram("color"));
        button("反向排列",()=>editDiagram("reverse"),selected.diagramReverse);
        tools.append(el("span","sl-tip","每行一个节点，Tab 缩进"));
      }
      const group = selected?.kind === "group";
      const members = [];
      const collect = items=>items.forEach(s=>{members.push(s);if(s.children)collect(s.children)});
      if (group) collect(selected.children);
      const item = group ? members.find(s=>s.uid === childId)||members[0] : selected;
      const update = (mode,value="",extra={})=>plan("member",{member:item.uid,mode,value,...extra},next=>
        patch(selected,{children:withImportedMedia(next.children,selected.children)}));
      if (group && item) {
        choose("组内对象",Object.fromEntries(members.map(s=>[s.uid,s.name||s.text||s.kind])),item.uid,v=>{childId=+v;showTools()});
        shapeFields(item,update);
      }
      if (item?.chart) {
        const edit = ({title=item.chart.title,kind=item.chart.kind,value=item.chartText})=>{
          if (group) update("chart",value,{title,kind});
          else editChart({title,kind,value});
        };
        input("图表标题",item.chart.title,title=>edit({title}),"text",true);
        choose("图表类型",Object.fromEntries(chartKinds),item.chart.kind,kind=>edit({kind}));
        const data = el("textarea","sl-chart-input");
        data.setAttribute("aria-label","图表数据");
        data.value = item.chartText;
        data.onkeydown = event=>{
          if (event.key === "Tab" && !event.shiftKey) {
            event.preventDefault();
            data.setRangeText("\t",data.selectionStart,data.selectionEnd,"end");
          }
        };
        tools.append(data);
        button("更新数据",()=>edit({value:data.value}));
        tools.append(el("span","sl-tip","首行系列名，首列类别，Tab 分列"));
      } else if (!group) tools.append(el("span","sl-tip","选择图表编辑数据，或选择组合编辑组内对象"));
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
      button("左转 90°",()=>arrange("rotateLeft"),false,off);
      button("右转 90°",()=>arrange("rotateRight"),false,off);
      if(off)tools.append(el("span","sl-tip","选择对象后按幻灯片边缘或中心对齐"));
    }
    if (tab === "放映") {
      button("从头开始", () => present(true, true));
      button("从当前页开始", () => present(true));
      tools.append(el("span", "sl-tip", "F5 从头开始 · Shift + F5 当前页 · B 黑屏 · N 备注 · Esc 退出"));
    } else if (tab === "备注页" && !reading) {
        for (const master of [true,false]) {
          const t = master ? model.templates.find(t=>t.kind==="notesMaster") : p.notesPage;
          const number = t?.shapes.find(s=>s.placeholder==="sldNum");
          const shown = t ? !!number && !number.hidden && t.showNumber !== false : true;
          const edit = (mode="",value="",visible=true)=>updateTemplates("notesNumber",{master,mode,value,visible});
          const caption = master ? "备注母版页码" : "本页备注页码";
          button(caption,()=>edit("","",!shown),shown);
          if (shown) {
            input(caption+"左",number?.x ?? 408,n=>edit("x",String(n)));
            input(caption+"上",number?.y ?? 675,n=>edit("y",String(n)));
            input(caption+"宽度",number?.width ?? 108,n=>edit("width",String(n)));
            input(caption+"高度",number?.height ?? 24,n=>edit("height",String(n)));
            input(caption+"字体",number?.font || "Arial",v=>edit("font",v),"text");
            button(caption+"加粗",()=>edit("bold"),!!number?.bold);
            input(caption+"字号",number?.size ?? 12,n=>edit("size",String(n)));
            input(caption+"颜色",color(number?.color,"#535b66"),v=>edit("color",v.slice(1)),"color");
          }
        }
    } else button("预览", () => present(true));
  }
  for (const label of reading ? ["放映"] : groups) {
    const b = control(label, label, () => {
      tab = tab === label ? "" : label;
      if (tab === "母版") mark(undefined);
      else showTools();
    });
    railTabs.append(b);
  }
  nav.append(railTabs, tools);
  pane.prepend(nav);

  function showTemplate(entry, selectedSlot) {
    const parent = model.templates.find(t=>t.uid===entry.parent);
    const background = entry.background || parent?.background;
    const backgroundMedia = entry.clearPicture ? null :
      entry.backgroundMedia ?? (!entry.background && !parent?.clearPicture ? parent?.backgroundMedia : null);
    paint(templateCanvas,{...entry,background,backgroundMedia,backgroundOpacity:entry.backgroundMedia!=null ? entry.backgroundOpacity : parent?.backgroundOpacity,showMaster:false});
    templateCanvas.hidden = false;
    canvas.hidden = true;
    pageBackground.disabled = true;
    help.textContent = (entry.kind === "master" ? "母版 · " : "版式 · ") + (entry.name || entry.layout);
    for (const [i, s] of entry.shapes.entries()) {
      const node = templateCanvas.children[i];
      node.classList.toggle("sl-selected",s === selectedSlot);
      if (s.placeholder) node.classList.add("sl-slot");
      node.setAttribute("aria-label",s.name || s.placeholder || s.kind);
      node.onpointerdown = event => {
        if (event.button !== 0 || controlClick(event)) return;
        event.stopPropagation();
        templateMember = s.uid;
        showTools();
        if (event.detail >= 2) tools.querySelector('[aria-label="对象文字"]')?.select();
      };
    }
    if (entry.showMaster !== false && parent) {
      const layer = el("div","sl-backdrop");
      for (const s of parent.shapes)
        if (!s.placeholder && !s.hidden) layer.append(drawShape(s,-1));
      templateCanvas.append(layer);
    }
  }

  // Only the editable canvas gets hints. Thumbnails, playback and file data
  // keep the empty shapes and their object indexes without any helper text.
  function editableShape(item,i) {
    const node = drawShape(item,i);
    node.setAttribute("aria-label",item.label || item.text.slice(0,80) || item.kind);
    const slot = layoutSlots[slide().layout]?.[item.placeholderIndex];
    if (item.kind === "text" && !item.text && slot && slot.role === item.placeholder) {
      const hint = el("span","sl-hint",slot.hint);
      hint.style.setProperty("--sl-rise",slot.rise * height + "px");
      hint.setAttribute("role","button");
      hint.tabIndex = 0;
      hint.onkeydown = event => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        mark(item);
        begin();
      };
      if (slot.role === "pic") {
        hint.classList.add("sl-picture-hint");
        hint.prepend(icon("image"));
      }
      node.append(hint);
    }
    const handle = el("div","sl-handle");
    handle.dataset.resize = "1";
    node.append(handle);
    return node;
  }
  function paint(board, current, interactive = false) {
    board.replaceChildren();
    board.style.width = width + "px";
    board.style.height = height + "px";
    board.style.backgroundColor = color(current?.background,"#fff");
    const layout = model.templates.find(t=>t.uid === current?.layoutId);
    const master = layout && model.templates.find(t=>t.uid === layout.parent);
    const inherited = layout?.clearPicture ? null :
      layout?.backgroundMedia ?? (layout?.background || master?.clearPicture ? null : master?.backgroundMedia);
    const background = current?.clearPicture ? null : current?.backgroundMedia ?? (current?.inheritBackground ? inherited : null);
    const url = mediaLink(background);
    const source = current?.backgroundMedia != null ? current : layout?.backgroundMedia != null ? layout : master;
    const opacity = source?.backgroundOpacity ?? 1;
    const backdrop = board.style.backgroundColor;
    const fade = `color-mix(in srgb, ${backdrop} ${100*(1-opacity)}%, transparent)`;
    const overlay = opacity < 1 ? `linear-gradient(${fade}, ${fade}), ` : "";
    board.style.backgroundImage = url ? `${overlay}url("${url}")` : "none";
    board.style.backgroundSize = "100% 100%";
    current?.shapes.forEach((item, i) => {
      board.append(interactive && !readonly() ? editableShape(item,i) : drawShape(item,i));
    });
    if (current?.showMaster !== false) {
      const art = el("div","sl-backdrop");
      for (const layer of [layout?.showMaster !== false && master,layout])
        for (const item of layer?.shapes || []) if (!item.placeholder && !item.hidden) art.append(drawShape(item,-1));
      if (art.childElementCount) board.append(art);
    }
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
  function clearInsertion() {
    if (insertion) delete insertion.button.dataset.insert;
    insertion = undefined;
  }
  function cancelPageDrag() {
    clearInsertion();
    dragged?.classList.remove("sl-dragging");
    dragged = undefined;
  }
  function locateInsertion(event) {
    clearInsertion();
    if (!dragged || readonly() || !dragged.isConnected) return;
    const horizontal = getComputedStyle(list).flexDirection === "row";
    const axis = horizontal ? "left" : "top", size = horizontal ? "width" : "height";
    const coord = horizontal ? event.clientX : event.clientY;
    let button = event.target.closest(".sl-thumb");
    // Include the gap between previews, without opening a collapsed section.
    if (!button && event.target === list) {
      for (const thumb of thumbs) {
        if (thumb.hidden) continue;
        button = thumb;
        const r = thumb.getBoundingClientRect();
        if (r[axis] + r[size] >= coord) break;
      }
    }
    if (!button || button === dragged || button.hidden) return;
    const box = button.getBoundingClientRect();
    const after = coord >= box[axis] + box[size] / 2;
    button.dataset.insert = after ? "after" : "before";
    insertion = {button, after};
  }
  list.addEventListener("dragstart", event => {
    const button = event.target.closest(".sl-thumb");
    if (!button || readonly() || composing || !event.dataTransfer) return;
    dragged = button;
    dragged.classList.add("sl-dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("application/x-scoop-slide", String(button.slide.uid));
  });
  list.addEventListener("dragover", event => {
    if (!dragged) return;
    event.stopPropagation();
    locateInsertion(event);
    if (insertion) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
    }
  });
  list.addEventListener("dragleave", event => {
    if (!list.contains(event.relatedTarget)) clearInsertion();
  });
  list.addEventListener("dragend", cancelPageDrag);
  list.addEventListener("drop", event => {
    if (!dragged) return;
    event.stopPropagation();
    event.preventDefault();
    locateInsertion(event);
    const from = slides.indexOf(dragged.slide), slot = insertion;
    cancelPageDrag();
    if (slot) movePage(slides.indexOf(slot.button.slide), slot.after, from);
  });
  let railKey;
  function previews() {
    const next=JSON.stringify(slides.map(s=>[s.uid,s.section,s.sectionName,s.hidden]));
    if (railKey!==next || thumbs.length !== slides.length || thumbs.some((item,i) => item.slide !== slides[i])) {
      const top = list.scrollTop, left = list.scrollLeft;
      railKey=next;
      visibility.disconnect();
      list.replaceChildren();
      thumbs = slides.map((s,i) => {
        const btn = control("", "第 " + (i+1) + " 张" + (s.name ? " · " + s.name : ""), () => go(i), null,"sl-thumb");
        const mini = el("span","sl-mini");
        mini.style.aspectRatio = width + "/" + height;
        btn.dataset.thumb = i;
        btn.draggable = !reading;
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
          fold.slide = s;
          list.append(fold);
        }
        btn.hidden=collapsed.has(s.section);
        list.append(btn);
        visibility.observe(btn);
        return btn;
      });
      list.scrollTop = top;
      list.scrollLeft = left;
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
  let railDirection;
  function resize() {
    const gap = playing ? 0 : stage.clientWidth < 600 ? 12 : 32;
    scale = Math.max(.001,Math.min((stage.clientWidth-gap*2)/width,(stage.clientHeight-gap*2)/height));
    frame.style.width = width * scale + "px";
    frame.style.height = height * scale + "px";
    canvas.style.transform = "scale(" + scale + ")";
    templateCanvas.style.transform = canvas.style.transform;
    canvas.style.setProperty("--sl-unit",1/scale+"px");
    for (const holder of list.querySelectorAll(".sl-mini:has(.sl-canvas)")) {
      holder.firstElementChild.style.transform = "scale(" + holder.clientWidth / width + ")";
    }
    if (!playing) {
      const direction = getComputedStyle(list).flexDirection;
      if (railDirection && direction !== railDirection) reveal();
      railDirection = direction;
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
  let notesPage;
  function refresh() {
    generation++;
    cancelPageDrag();
    frame.classList.remove("sl-drop");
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
    if (notesPage !== slide()?.uid) {
      notesPage = slide()?.uid;
      speaker.scrollTop = notes.scrollTop = 0;
    }
    resize();
    mark(selected,true);
    updateStatus();
  }
  function reveal() { if (!playing) thumbs[index]?.scrollIntoView({block:"nearest",inline:"nearest"}); }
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
  function visiblePage(n, dir = 1) {
    while (slides[n]?.hidden) n += dir;
    return n;
  }
  function step(dir) {
    if(root.classList.contains("sl-black")){blank(false);return;}
    if(playing&&playback.step(dir))return;
    const n = playing ? visiblePage(index + dir, dir) : index + dir;
    if (slides[n]) go(n);
    else if (playing && dir > 0) present(false);
  }
  function present(enable,fromFirst=false) {
    if (enable && !slide()) return;
    playback.cancel();
    if(enable && (fromFirst||slide().hidden)){
      let start = visiblePage(fromFirst ? 0 : index);
      if (!slides[start]) start = visiblePage(0);
      if (!slides[start]) return notify("没有可放映的幻灯片");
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
  function fitText(field, originalSize) {
    const fits = size => {
      field.style.fontSize = size + "px";
      return field.scrollHeight <= field.clientHeight && field.scrollWidth <= field.clientWidth;
    };
    if (fits(originalSize)) return originalSize;
    let lo = Math.min(1, originalSize), hi = originalSize;
    for (let i = 0; i < 10 && hi - lo > 0.1; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
    // Leave room for differences in font fallback on desktop Office.
    const size = Math.max(1, Math.floor(lo * 9.7) / 10);
    field.style.fontSize = size + "px";
    return size;
  }
  function begin(selectAll=false) {
    if (readonly() || !selected || editing) return;
    const item = selected;
    const node = canvas.children[slide().shapes.indexOf(item)];
    if (!node) return;
    if (node.querySelector(".sl-picture-hint")) return pickImage(item);
    if (!canText(item)) return;
    const field = el("textarea","sl-edit");
    const label = node.querySelector(".sl-label");
    if (label?.style.padding) field.style.padding = label.style.padding;
    field.value = item.text;
    field.setAttribute("aria-label",item.kind === "table" ? "表格内容，以制表符分列" : "编辑对象文字");
    node.append(field);
    editing = field;
    if (item.kind === "table") field.style.background = "white";
    const originalSize = item.size || 18;
    field.oninput = () => {
      const values = {text:field.value};
      if (item.paragraphs?.length || item.kind === "table") {
        const next = planSlides(model,index,"label",{shape:slide().shapes.indexOf(item),value:field.value});
        if (next.paragraphs) values.paragraphs = next.paragraphs;
        if (next.table) values.table = next.table;
      }
      if (!item.paragraphs?.length && item.kind !== "table" && field.clientHeight > 0 && field.clientWidth > 0) {
        // Measure only the active textbox. Use the same point size in the
        // saved model, the slide and its thumbnail, in one undo operation.
        const next = fitText(field, originalSize);
        if (next !== item.size) Object.assign(values, {size:next, formatted:true});
      }
      editValue(item,values);
    };
    field.onblur = () => {
      if (field !== editing) return;
      editing = undefined;
      field.remove();
      node.replaceWith(editableShape(item,slide().shapes.indexOf(item)));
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
  function controlClick(event) {
    return event.ctrlKey && /Mac|iPhone|iPad/.test(navigator.platform);
  }
  // Resolve both primary and secondary clicks in the table's own axes.
  function targetCell(event, item, node) {
    const rect = node.getBoundingClientRect();
    const angle = -(item.rotation || 0) * Math.PI / 180;
    const u = (event.clientX - rect.left - rect.width/2) / scale;
    const v = (event.clientY - rect.top - rect.height/2) / scale;
    const x = item.width/2 + u * Math.cos(angle) - v * Math.sin(angle);
    const y = item.height/2 + u * Math.sin(angle) + v * Math.cos(angle);
    const grid = item.table;
    const rows = item.text.split("\n");
    const height = grid?.heights.length || rows.length;
    const width = grid?.widths.length || Math.max(...rows.map(r=>r.split("\t").length));
    const box = grid?.boxes?.find(b=>x >= b.x && x < b.x+b.width && y >= b.y && y < b.y+b.height);
    cellRow = box?.r ?? clamp(Math.floor(y*height/Math.max(1,item.height)),0,height-1);
    cellColumn = box?.c ?? clamp(Math.floor(x*width/Math.max(1,item.width)),0,width-1);
    const cell = grid?.cells[cellRow*width + cellColumn];
    const across = cellColumn+1 < width;
    return {merged:cell?.rows > 1 || cell?.columns > 1, canMerge:across || cellRow+1 < height,
      rows:across ? 1 : 2, columns:across ? 2 : 1};
  }
  function openContextTab(name, label) {
    tab = name;
    showTools();
    if (!label) return;
    const control = tools.querySelector('[aria-label="' + label + '"]');
    if (control?.type === "color") control.click();
    else {
      control?.focus();
      control?.select?.();
    }
  }
  root.addEventListener("contextmenu", event => {
    if (playing || event.defaultPrevented || signal.aborted || composing || gesture || dragged ||
        event.target.closest("input,textarea,select,[contenteditable=true]")) return;
    const row = event.target.closest(".sl-thumb,.sl-section");
    const onRail = list.contains(event.target);
    if (!onRail && !stage.contains(event.target)) return;
    if (editing) editing.blur();
    stage.focus({preventScroll:true});
    let kind = "page", cell, template, slot;
    if (onRail) {
      if (!templateCanvas.hidden) tab = "";
      if (row) {
        kind = row.classList.contains("sl-section") ? "section" : "thumbnail";
        go(slides.indexOf(row.slide));
      } else {
        kind = "strip";
        mark(undefined);
      }
    } else if (!templateCanvas.hidden) {
      kind = "template";
      template = activeTemplate(model.templates.filter(t=>t.kind !== "notesMaster"));
      const node = event.target.closest("[data-shape]");
      if (node) slot = template?.shapes[+node.dataset.shape];
      if (slot) {
        templateMember = slot.uid;
        showTools();
      }
    } else if (!reading) {
      const node = event.target.closest("[data-shape]");
      const item = node && slide()?.shapes[+node.dataset.shape];
      if (item?.kind === "table") cell = targetCell(event,item,node);
      if (item) kind = "shape";
      mark(item || undefined, !!item && multiple.has(item) && multiple.size > 1);
    }
    const version = generation, current = slide(), chosen = selected;
    showSlideContext(event, {
      kind, reading, slides, index, slide:current, shape:chosen, count:selection().length,
      range:kind === "section" ? range() : null, collapsed:collapsed.has(current?.section),
      cell, slot, clipboard, notesVisible:!notes.hidden,
    }, {
      current:() => !signal.aborted && generation === version && !playing && current === slide() && chosen === selected,
      open:openContextTab, insertSlide, deleteSlide, movePage, section, present, step,
      notes:() => toggle.click(), fold:() => row.click(), hide:() => patch(current,{hidden:!current.hidden}),
      add, addChart, picture:() => pickImage(), background:() => pageBackground.click(),
      selectAll, copySelection, paste:() => copyItem(clipboard), duplicate:() => copyItem(selection()), removeShape,
      canText, begin, layer, arrange, color:() => ink.click(), fill:() => fill.click(), editCell, resizeTable,
      cycleChart:() => {
        const i = chartKinds.findIndex(([key])=>key === chosen.chart.kind);
        editChart({kind:chartKinds[(i+1) % chartKinds.length][0]});
      },
      slot:(mode,value="") => updateTemplates("templateShape",{uid:template.uid,member:slot?.uid ?? 0,mode,value}),
    });
  });
  stage.ondblclick = event => { if (templateCanvas.hidden && event.target.closest(".sl-object")) begin(true); };
  stage.onpointerdown = event => {
    if (readonly() || !templateCanvas.hidden || event.button!==0 || controlClick(event) || event.target === editing) return;
    const node = event.target.closest("[data-shape]");
    const item = node && slide()?.shapes[+node.dataset.shape];
    stage.focus({preventScroll:true});
    if(item&&(event.shiftKey||event.ctrlKey||event.metaKey)){
      if(multiple.has(item))multiple.delete(item);else multiple.add(item);
      mark(multiple.has(item)?item:[...multiple].at(-1),true);event.preventDefault();return;
    }
    if (item?.kind === "table") targetCell(event,item,node);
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
    const { item, node, values, resize } = gesture;
    gesture = undefined;
    if (!values) {
      if (event.type === "pointerup" && !resize && multiple.size === 1 && node.querySelector(".sl-hint")) begin();
      return;
    }
    if (event.type==="pointercancel") refresh();
    else if("x" in values)shiftShapes(item,values.x,values.y);
    else patch(item,values);
  };
  root.addEventListener("keydown",event => {
    if (event.isComposing || event.target.closest("textarea,input,select")) return;
    if (!templateCanvas.hidden && event.key !== "F5") {
      if (event.key === "Escape") { tab = ""; showTools(); }
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const delta = event.shiftKey ? 10 : 1;
    if(playing && !mod && key==="b")blank(!root.classList.contains("sl-black"));
    else if(playing && !mod && key==="n")speaker.hidden=!speaker.hidden;
    else if(key==="f5")present(true,!event.shiftKey);
    else if(playing && key==="enter")step(1);
    else if (key === "escape") { if (playing) present(false); else mark(undefined); }
    else if (event.target.closest("button") && [" ","enter"].includes(key)) return;
    else if (key === "home") go(playing ? visiblePage(0) : 0);
    else if (key === "end") go(playing ? visiblePage(slides.length-1, -1) : slides.length-1);
    else if(!readonly()&&selected&&mod&&["[","]","{","}"].includes(key))layer(key==="["||key==="{"?-1:1,event.shiftKey);
    else if(!readonly()&&selected&&mod&&["b","i","u"].includes(key)){
      const name={b:"bold",i:"italic",u:"underline"}[key];
      format({[name]:!selected[name]});
    }
    else if (!readonly() && mod && key==="a")selectAll();
    else if (!readonly() && mod && key === "d") { if(selected) copyItem(selection()); else insertSlide(true); }
    else if (selected && !readonly() && mod && key==="c") copySelection();
    else if (!readonly() && selected && mod && key==="x") copySelection(true);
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
    dropText,
    dropImage,
    canDropAt: (x, y) => !!dropPoint(x, y),
    position: () => index,
    shapeNumber: () => selected ? slide().shapes.indexOf(selected)+1 : 0,
    assistantSelection: () => ({ shapeIds: (slide()?.shapes ?? []).filter(s => multiple.has(s)).map(s => s.uid) }),
    get drafting() { return !!editing || !!gesture; },
    goTo(page, shapeNumber = 0) {
      if (!Number.isInteger(page) || !slides[page] || signal.aborted) return;
      if (collapsed.delete(slides[page].section)) railKey = undefined;
      go(page);
      if (slides[page].shapes[shapeNumber - 1]) mark(slides[page].shapes[shapeNumber - 1], true);
    },
    get playing(){ return playing; },
    followSelection(){
      const pos=slides.findIndex(s=>s.uid===anchor);
      if(pos>=0)index=pos;
    },
    remote(receipt){
      const activeEdit=editing && document.activeElement===editing ? [editing.selectionStart,editing.selectionEnd] : null;
      this.followSelection();
      const key="slide/"+anchor+"/";
      if(playing && !receipt.changes.some(c=>c.target === "templates" || c.target.startsWith(key+"shape/") ||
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
