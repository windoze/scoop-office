const included = ["DejaVu Sans","DejaVu Serif","DejaVu Sans Mono"];
const systemChoices = ["PingFang SC","Songti SC","Kaiti SC","Microsoft YaHei","SimSun","SimHei","Arial","Calibri","Cambria","Times New Roman","Georgia","Courier New"];
const aliases = new Map([["sans-serif","默认字体"],["PingFang SC","苹方"],["Songti SC","宋体"],["Kaiti SC","楷体"],["Microsoft YaHei","微软雅黑"],["SimSun","宋体"],["SimHei","黑体"]]);
export function fontCSS(name) {
  const safe=String(name||"").replace(/[^\p{L}\p{N} ._-]/gu,"").slice(0,120);
  return (safe && safe!=="sans-serif" ? '"'+safe+'", ' : '')+'"PingFang SC", "Microsoft YaHei", sans-serif';
}
// Canvas text uses the worker's pinned font pack. DOM panels can use local fonts too.
export function fontPicker(apply,pinned=false) {
  const el=document.createElement("select");
  el.className="family-picker edit";
  el.title="字体";
  el.setAttribute("aria-label","字体");
  for(const name of pinned ? ["sans-serif",...included] : [...included,...systemChoices]){
    const option=new Option(aliases.get(name)||name,name);
    option.style.fontFamily=fontCSS(name);
    el.add(option);
  }
  el.onchange=()=>apply(el.value);
  return el;
}
export function syncFont(el,name="sans-serif") {
  if(el.value===name)return;
  el.querySelector("option[data-imported]")?.remove();
  if(!Array.from(el.options).some(option=>option.value===name)){
    const imported=new Option(name,name);
    imported.dataset.imported="true";
    imported.disabled=true;
    el.add(imported);
  }
  el.value=name;
}
