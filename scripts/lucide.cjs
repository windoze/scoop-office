// Optional asset regeneration. npm install --no-save --ignore-scripts lucide-react@0.468.0 react@18 svgpath@2.6.0
// Run from the repository root and format the generated Scoop file with scoop fmt.
const fs = require("node:fs");
const path = require("node:path");
const svgpath = require("svgpath");
const icons = require("lucide-react");
const root = path.dirname(require.resolve("lucide-react/package.json"));
if (require(path.join(root, "package.json")).version !== "0.468.0") throw Error("Lucide version mismatch");
const office = {
  撤销:"Undo2", 重做:"Redo2", 剪切:"Scissors", 复制:"Copy", 粘贴:"ClipboardPaste",
  加粗:"Bold", 斜体:"Italic", 下划线:"Underline", 删除线:"Strikethrough", 高亮:"Highlighter",
  "字号+":"AArrowUp", "字号−":"AArrowDown", 字色:"Baseline", 填充:"PaintBucket",
  居左:"AlignLeft", 居中:"AlignCenter", 居右:"AlignRight", 两端:"AlignJustify",
  项目符号:"List", 编号:"ListOrdered", 清除格式:"RemoveFormatting", 更多:"Ellipsis",
  表格:"Table2", 演示:"Presentation", 文字:"FileText", 图片:"Image", 放映:"Play", 文本框:"SquareDashedMousePointer",
  行距:"ListCollapse", 组件:"Blocks", 公式:"Sigma", 批注:"MessageSquare", 自动求和:"Sigma", 百分比:"Percent",
  左转:"RotateCcw", 右转:"RotateCw", 删除对象:"Trash2", 新建页:"FilePlus2",
  新建:"Plus", 打开:"FolderOpen", 另存为:"SaveAll", 保存:"Save", 只读:"Eye", 返回编辑:"Pencil",
  首页:"House", 上一页:"ChevronLeft", 下一页:"ChevronRight", 查找:"Search", 选中:"Check", 继续:"ArrowRight",
  书签:"Bookmark", 链接:"Link", 缩进:"IndentIncrease", 减少缩进:"IndentDecrease",
  上标:"Superscript", 下标:"Subscript", 单栏:"PanelTop", 双栏:"Columns2", 预览:"PanelLeft",
  清除内容:"Eraser", 删除页:"Trash2", 置于顶层:"BringToFront", 置于底层:"SendToBack"
};
const more = {copyPage:"CopyPlus",removePage:"FileMinus2",rect:"Square",ellipse:"Circle",textbox:"TextCursorInput",clear:"Eraser",arrow:"ArrowRight",keyboard:"Keyboard",upload:"Upload",slide:"Presentation",folder:"FolderOpen",eye:"Eye",
  download:"Download",menu:"Menu",search:"Search",plus:"Plus",minus:"Minus",close:"X",doc:"FileText",save:"Save",
  image:"Image",info:"Info",up:"ChevronUp",down:"ChevronDown",side:"PanelLeft",lock:"Lock",fit:"MoveHorizontal"};
function pathFor([tag,a]) {
  const {x,y,x1,x2,y1,y2,width:w,height:h,cx,cy,r}=a;
  if(tag==="path")return a.d;
  if(tag==="line")return `M${x1} ${y1}L${x2} ${y2}`;
  if(tag==="polyline"||tag==="polygon")return `M${a.points}`+(tag==="polygon"?"Z":"");
  if(tag==="circle")return `M${cx-r} ${cy}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`;
  if(tag==="rect"){
    const n=Number(a.rx||0);
    if(!n)return `M${x} ${y}h${w}v${h}h${-w}Z`;
    const q=`a${n} ${n} 0 0 1 `;
    return `M${Number(x)+n} ${y}h${w-2*n}${q}${n} ${n}v${h-2*n}${q}${-n} ${n}h${2*n-w}${q}${-n} ${-n}v${2*n-h}${q}${n} ${-n}Z`;
  }
  throw Error(tag);
}
function source(id){
  if(!icons[id])throw Error(id);
  return icons[id].render({},null).props.iconNode.map(node => svgpath(pathFor(node)).abs().toString()).join(" ");
}
const credit="Lucide 0.468.0. Generated with scripts/lucide.cjs. See packaging/Lucide-LICENSE.txt.";
let native="// "+credit+"\npackage scoop.examples.wordlite\n\ninternal fun lucidePath(name:String):String=when(name){\n";
for(const [name,id] of Object.entries(office)){
  const commands=svgpath(source(id)).abs().unshort().unarc().round(3);
  if(commands.err)throw Error(commands.err);
  let x=0,y=0;
  const data=commands.segments.map(([op,...points])=>{
    if(op==="H"){op="L";points.push(y);}
    if(op==="V"){op="L";points.unshift(x);}
    if(!"MLCQZ".includes(op))throw Error(id+" "+op);
    if(points.length) {
      [x,y]=points.slice(-2);
      if(x < -0.1 || x > 24.1 || y < -0.1 || y > 24.1) throw Error(id+" outside viewBox");
    }
    return [op,...points].join(" ");
  }).join(" ");
  native+=`    case "${name}" -> "${data}"\n`;
}
native+="    else -> \"\"\n}\n";
fs.writeFileSync("app/native/src/core/glyphs.scoop",native);
fs.copyFileSync(path.join(root,"LICENSE"),"packaging/Lucide-LICENSE.txt");
const js="app/web/web/icons.mjs";
const names=Object.entries({...office,...more}).map(([k,v])=>[k,source(v)]);
const original=fs.readFileSync(js,"utf8");
fs.writeFileSync(js,"// "+credit+"\nconst shapes = "+JSON.stringify(Object.fromEntries(names),null,2)+";\n"+original.slice(original.indexOf("export function icon")));
