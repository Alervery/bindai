import {transcribeAudio} from "./model.js";
import {skinAsset} from './appearance.js';
const B=globalThis.Bindai;
const CONFIG="bindai.settings.v1";
const $=id=>document.getElementById(id);
const context=$("context"), workspace=$("workspace"), tabs=$("tabs"), live=$("live"), compose=$("compose");
const captionDialog=$("import-dialog"), captionText=$("caption-text"), importStatus=$("import-status");
const requestedTab=Number(new URL(location.href).searchParams.get("tab"));
const fixedTab=Number.isInteger(requestedTab)&&requestedTab>0?requestedTab:null;
const tabNames=[["summary","全文总结"],["quick","省流"],["timeline","时间轴"],["transcript","原文"],["chat","AI 对话"]];
let sourceTab=null, route=null, state=null, mode="summary", showLibrary=false, entries=[], chat=[], asking=false, pendingStart=false;
let revision=0, timer=0, poll=0, notice=null, transcriptLimit=120, transcriptQuery="", asrController=null;
let mainSignature="", headerSignature="", tabSignature="";
const node=(tag,cls,text)=>{
  const n=document.createElement(tag);
  if(cls)n.className=cls;
  if(text!=null)n.textContent=text;
  return n;
};
function btn(cls,label,fn){
  const b=node("button",cls,label);b.type="button";b.addEventListener("click",fn);return b;
}
async function rpc(type,extra={},snap=null){
  try{
    const request=snap||{tabId:sourceTab?.id,key:route?.key};
    return await chrome.runtime.sendMessage({type:"bindai:"+type,...request,...extra});
  }catch{return {ok:false,message:"扩展已重载，请关闭侧栏后重开。"};}
}
async function activeTab(){
  if(fixedTab)return chrome.tabs.get(fixedTab).catch(()=>null);
  return (await chrome.tabs.query({active:true,currentWindow:true}))[0]||null;
}
async function refresh(){
  const now=++revision;
  let tab;
  try { tab=await activeTab(); } catch {}
  if(revision!==now)return;
  const next=B.parseWatch(tab?.url);
  const changed=tab?.id!==sourceTab?.id||next?.key!==route?.key;
  sourceTab=tab;
  if(changed){
    route=next;state=null;notice=null;asking=false;pendingStart=false;chat=[];mode="summary";
    transcriptLimit=120;transcriptQuery="";mainSignature="";headerSignature="";tabSignature="";
    $("ask").value="";
    if(captionDialog.open)captionDialog.close();
    workspace.scrollTop=0;
  }
  if(!route){paint();return;}
  if(changed)paint();
  const result=await rpc("get");
  if(revision!==now || route?.key!==next.key || sourceTab?.id!==tab.id)return;
  if(result.ok){state=result;}
  else{notice={message:result.message||"当前视频未就绪。",error:true};}
  paint();
  clearTimeout(poll);
  if(state?.busy||asking)poll=setTimeout(()=>void refresh(),1250);
}
function schedule(){
  clearTimeout(timer);
  timer=setTimeout(()=>void refresh(),105);
}
function setNotice(message,error=false){
  notice=message?{message,error}:null;paintStatus();
}
function labelTime(time){
  const label=B.timeLabel(time);
  const b=btn("time",label,async()=>{
    const r=await rpc("jump",{time});
    setNotice(r.ok?"已跳到 "+label:r.message,!r.ok);
  });
  b.title="跳到 "+label;b.setAttribute("aria-label",b.title);
  return b;
}
function chip(text,kind=""){
  return node("span","pill "+kind,text);
}
function renderHeader(){
  const record=state?.record, busy=pendingStart||Boolean(state?.busy);
  const title=state?.video?.title||B.cleanTitle(sourceTab?.title,route?.site)||route?.id;
  const sig=JSON.stringify([route?.key,title,record?.updated,busy,showLibrary,!!state?.error]);
  if(sig===headerSignature)return;
  headerSignature=sig;
  context.hidden=!route||showLibrary;
  context.replaceChildren();
  if(context.hidden)return;
  const meta=node("div","meta");
  meta.append(chip(route.label,"pink"));
  if(route.part>1)meta.append(chip("分 P · "+route.part,"pink"));
  if(record){const p=chip(record.source.label);p.title=[record.source.label,record.source.input].filter(Boolean).join(" · ");meta.append(p);}
  const heading=node("h1","",title);
  heading.title=title;
  const actions=node("div","actions");
  if(busy)actions.append(btn("secondary","停止总结",async()=>{
    const r=await rpc("cancel");if(!r.ok)setNotice(r.message,true);schedule();
  }));
  else{
    const action=btn(record?"secondary":"primary",record?"重新总结":state?.error?"重试总结":"开始总结",()=>void start(Boolean(record||state?.error)));
    actions.append(action);
  }
  const importButton=btn("tertiary","导入字幕 / 转写",openImport);
  importButton.disabled=busy;
  actions.append(importButton);
  if(record)actions.append(btn("tertiary","复制",copyRecord),btn("tertiary","导出",exportRecord));
  context.append(meta,heading,actions);
}
function paintTabs(){
  tabs.hidden=!state?.record||showLibrary;
  const sig=JSON.stringify([tabs.hidden,mode]);
  if(sig!==tabSignature){
    tabSignature=sig;
    tabs.replaceChildren();
    if(!tabs.hidden) for(const [key,label] of tabNames){
      const b=btn("",label,()=>setMode(key));
      b.setAttribute("role","tab");b.setAttribute("aria-selected",String(mode===key));
      b.setAttribute("aria-controls","workspace");b.id="tab-"+key;
      b.tabIndex=mode===key?0:-1;
      tabs.append(b);
    }
  }
  if(!tabs.hidden){
    workspace.setAttribute("role","tabpanel");
    workspace.setAttribute("aria-labelledby","tab-"+mode);
  }else{
    workspace.removeAttribute("role");workspace.removeAttribute("aria-labelledby");
  }
}
tabs.addEventListener("keydown",event=>{
  if(!["ArrowLeft","ArrowRight","Home","End"].includes(event.key))return;
  event.preventDefault();
  const i=tabNames.findIndex(([k])=>k===mode);
  const next=event.key==="Home"?0:event.key==="End"?tabNames.length-1:(i+(event.key==="ArrowRight"?1:tabNames.length-1))%tabNames.length;
  setMode(tabNames[next][0]);$("tab-"+mode)?.focus();
});
function setMode(next){
  mode=next;mainSignature="";transcriptLimit=120;transcriptQuery="";
  if(!state?.busy)notice=null;
  paint();workspace.scrollTop=0;
}
function paintStatus(){
  const msg=notice?.message || state?.error?.message || ((pendingStart||state?.busy)?state?.phase||"正在准备当前视频…":"");
  live.hidden=!msg || showLibrary;
  live.classList.toggle("error",Boolean(notice?.error||(!notice&&state?.error)));
  if(live.textContent!==msg)live.textContent=msg;
}
function paragraphs(parent,value,cues=[]){
  for(const p of String(value||"").split(/\n{2,}/).filter(x=>x.trim())){
    const out=node("p");
    // Safe inline emphasis and exact anchors only. Never insert HTML from sites or models.
    const pattern=/(\*\*[^*\n]{1,200}\*\*|\[(?:\d{1,3}:)?\d{1,3}:\d{2}\])/g;
    let last=0;
    for(const m of p.matchAll(pattern)){
      out.append(document.createTextNode(p.slice(last,m.index)));
      if(m[0].startsWith("**"))out.append(node("strong","",m[0].slice(2,-2)));
      else{
        const time=B.verifiedTime(m[0].slice(1,-1),cues);
        out.append(time==null?document.createTextNode(m[0]):labelTime(time));
      }
      last=m.index+m[0].length;
    }
    out.append(document.createTextNode(p.slice(last)));
    parent.append(out);
  }
}
function paper(title){
  const section=node("section","paper");
  section.append(node("h2","",title));
  return section;
}
function renderSummary(r,brief=false){
  const p=paper(brief?"省流要点":"全文总结");
  if(!brief || !r.result.keyPoints.length)paragraphs(p,r.result.summary,r.cues);
  if(r.result.keyPoints.length){
    const list=node("ul");
    for(const item of r.result.keyPoints){
      const li=node("li");paragraphs(li,item,r.cues);list.append(li);
    }
    if(!brief)p.append(node("div","separator"),node("h2","","核心要点"));
    p.append(list);
  }
  workspace.append(p);
  if(!brief&&r.result.chapters.length)renderTimeline(r,true);
}
function renderTimeline(r,summaryMode=false){
  const section=paper(summaryMode?"章节要点":"时间轴");
  section.classList.add("timeline");
  const chapters=r.result.chapters;
  if(!chapters.length)section.append(node("p","note","没有可用章节。可以在「原文」中按时间查找。"));
  for(const chapter of chapters){
    const item=node("article");
    const head=node("div","chapter-head");
    head.append(node("h3","",chapter.title));
    if(chapter.time!=null)head.append(labelTime(chapter.time));
    item.append(head);
    paragraphs(item,chapter.summary,r.cues);
    section.append(item);
  }
  workspace.append(section);
}
function renderTranscript(record){
  const section=paper("原文");
  const search=node("input","transcript-search");
  search.type="search";search.placeholder="搜索字幕";search.setAttribute("aria-label","搜索字幕");
  search.value=transcriptQuery;
  const lines=node("div");
  const more=btn("secondary transcript-more","查看更多",()=>{transcriptLimit+=120;draw();});
  function draw(){
    const query=transcriptQuery.trim().toLowerCase();
    const selected=(record.cues||[]).filter(c=>!query||c.text.toLowerCase().includes(query));
    lines.replaceChildren();
    if(!selected.length)lines.append(node("p","note",query?"没有匹配字幕。":"这份总结没有附带原文，可导入字幕补充。"));
    for(const cue of selected.slice(0,transcriptLimit)){
      const row=node("div","transcript-line");
      if(cue.time!=null)row.append(labelTime(cue.time));
      row.append(node("p","",cue.text));
      lines.append(row);
    }
    more.hidden=selected.length<=transcriptLimit;
  }
  search.addEventListener("input",()=>{transcriptQuery=search.value;transcriptLimit=120;draw();});
  section.append(search,lines,more);draw();workspace.append(section);
}
function renderChat(r){
  if(!chat.length){
    const p=paper("AI 对话");
    p.append(node("p","note",!state.preferences.model?"配置模型后，可以围绕这段视频的原文继续提问。"
      : !r.cues?.length?"这份总结没有原文。先导入字幕，再提问。":"想确认一个论点、例子或时间点？可以直接问。"));
    if(!state.preferences.model)p.append(btn("secondary","去设置模型",()=>void rpc("options")));
    else if(!r.cues?.length)p.append(btn("secondary","导入字幕",openImport));
    workspace.append(p);
  }
  for(const msg of chat){
    const p=node("article","message "+msg.kind);
    if(msg.kind==="user"||msg.kind==="error")p.textContent=msg.text;
    else paragraphs(p,msg.text,r.cues);
    workspace.append(p);
  }
  if(asking)workspace.append(node("p","message","正在根据原文查找答案…"));
}
function renderLibrary(){
  const section=paper("本机记录");
  section.append(node("p","note","在这个浏览器生成的总结会留在这里。"));
  if(!entries.length)section.append(node("p","note","还没有总结记录。"));
  for(const item of entries){
    if(!B.parseWatch(item.video.url))continue;
    const b=btn("record",null,()=>void chrome.tabs.create({url:item.video.url}));
    b.append(node("strong","",item.video.title||item.video.id),
      node("small","",[item.video.label,item.source?.label,new Intl.DateTimeFormat("zh-CN",{month:"numeric",day:"numeric"}).format(item.updated)].filter(Boolean).join(" · ")));
    section.append(b);
  }
  workspace.append(section);
}
function renderEmpty(){
  const empty=node("section","empty");
  const character=node("img");character.src=state?.preferences?.skin==='catgirl'?skinAsset("mobile/bindai-character.png",'catgirl'):"assets/bindai-character.webp";character.alt="";
  const portrait=node("div","empty-portrait");portrait.append(character);
  empty.append(portrait,node("h2","",route?"先看懂，再决定看哪里":"打开一段视频"));
  empty.append(node("p","",route
    ? "可以直接读取字幕，也可以导入你自己的字幕文件。"
    : "打开 B 站或 YouTube 的视频播放页，绊代酱会跟随当前视频。"));
  workspace.append(empty);
}
function paint(){
  const cfg=state?.preferences;
  document.querySelector('.avatar').src=cfg?.skin==='catgirl'?'mobile/bindai-icon-catgirl.png':'assets/icon-48.png';
  if(cfg?.theme==="dark"||cfg?.theme==="light")document.documentElement.dataset.theme=cfg.theme;
  else if(cfg?.theme==="system")delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme="light";
  $("library").setAttribute("aria-pressed",String(showLibrary));
  renderHeader();paintTabs();paintStatus();
  const record=state?.record;
  compose.hidden=showLibrary||mode!=="chat"||!record||!cfg?.model||!record.cues?.length;
  $("send").disabled=asking;
  const sig=JSON.stringify([sourceTab?.id,route?.key,showLibrary,mode,record?.updated,cfg?.model,
    showLibrary?entries.map(x=>x.updated):null,mode==="chat"?chat.length:null,mode==="chat"?asking:null]);
  if(sig===mainSignature)return;
  mainSignature=sig;
  const offset=workspace.scrollTop;
  workspace.replaceChildren();
  if(showLibrary)renderLibrary();
  else if(!record)renderEmpty();
  else if(mode==="summary"||mode==="quick")renderSummary(record,mode==="quick");
  else if(mode==="timeline")renderTimeline(record);
  else if(mode==="transcript")renderTranscript(record);
  else if(mode==="chat")renderChat(record);
  workspace.scrollTop=mode==="chat"&&chat.length?workspace.scrollHeight:offset;
}
async function start(force=false,extra={},snap=null){
  if(!route || !sourceTab || pendingStart || state?.busy)return false;
  const request=snap||{tabId:sourceTab.id,key:route.key};
  if(request.tabId!==sourceTab.id||request.key!==route.key)return false;
  pendingStart=true;notice=null;paint();
  const reply=await rpc("start",{force,...extra},request);
  if(request.key!==route?.key||request.tabId!==sourceTab?.id)return false;
  pendingStart=false;
  if(reply.ok){
    state=reply;
    if(captionDialog.open)captionDialog.close();
    if(mode==="chat"&&!reply.record)mode="summary";
  }else{
    if(captionDialog.open)setImportStatus(reply.message,true);
    setNotice(reply.message,true);
  }
  paint();schedule();return reply.ok;
}
function openImport(){
  if(!route || state?.busy || pendingStart)return;
  setImportStatus("");
  captionDialog.showModal();
  captionText.focus();
}
function setImportStatus(text,error=false){
  importStatus.textContent=text||"";
  importStatus.classList.toggle("error",error);
}
$("close-import").addEventListener("click",()=>captionDialog.close());
captionDialog.addEventListener("close",()=>{
  if(asrController){asrController.abort(B.fail("cancelled","已取消转写。"));asrController=null;}
  $("use-audio").disabled=false;
  captionText.value="";$("caption-file").value="";$("audio-file").value="";
});
$("caption-file").addEventListener("change",async()=>{
  const file=$("caption-file").files[0];if(!file)return;
  if(file.size>1_500_000){setImportStatus("字幕文件过大，请分段。",true);return;}
  try{captionText.value=await file.text();setImportStatus("已读取字幕，可检查内容后总结。");}
  catch{setImportStatus("无法读取文件。",true);}
});
$("use-captions").addEventListener("click",()=>{
  if(!captionText.value.trim()){setImportStatus("请先选择或粘贴字幕。",true);return;}
  void start(true,{transcript:captionText.value});
});
$("use-audio").addEventListener("click",async()=>{
  const file=$("audio-file").files[0];
  if(!file){setImportStatus("请先选择音频文件。",true);return;}
  if(!sourceTab||!route||asrController)return;
  const config=(await chrome.storage.local.get(CONFIG))[CONFIG]||B.defaults;
  if(!config.asrBaseUrl||config.asrEnabled===false){setImportStatus("请先在扩展设置启用转写并填写服务地址和模型。",true);return;}
  const snap={tabId:sourceTab.id,key:route.key};
  const control=new AbortController();
  asrController=control;$("use-audio").disabled=true;setImportStatus("正在转写所选音频…");
  try{
    const rows=await transcribeAudio(file,config,control.signal,
      text=>{if(asrController===control)setImportStatus(text);});
    if(asrController!==control)return;
    asrController=null;
    if(!await start(true,{asrRows:rows},snap))setImportStatus("未能开始总结。请核对当前视频后重试。",true);
  }catch(e){if(asrController===control)setImportStatus(e.message,true);}
  finally{if(asrController===control)asrController=null;$("use-audio").disabled=false;}
});
async function copyRecord(){
  const markdown=B.exportMarkdown(state?.record);
  if(!markdown)return;
  try { await navigator.clipboard.writeText(markdown);setNotice("已复制 Markdown。"); }
  catch{setNotice("剪贴板不可用。可以用「导出」保存。",true);}
}
function exportRecord(){
  const markdown=B.exportMarkdown(state?.record);
  if(!markdown)return;
  const url=URL.createObjectURL(new Blob([markdown],{type:"text/markdown;charset=utf-8"}));
  const a=node("a");a.href=url;a.download=(state.record.video.title||"绊代酱总结").replace(/[\\/:*?"<>|]/g," ").slice(0,95)+".md";
  a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$("ask-form").addEventListener("submit",async e=>{
  e.preventDefault();
  const question=$("ask").value.trim();
  if(!question||asking||!route||!sourceTab)return;
  const snap={tabId:sourceTab.id,key:route.key};
  chat.push({kind:"user",text:question});$("ask").value="";asking=true;
  paint();schedule();
  const reply=await rpc("ask",{question},snap);
  if(snap.key!==route?.key||snap.tabId!==sourceTab?.id)return;
  asking=false;
  chat.push(reply.ok?{kind:"answer",text:reply.answer}:{kind:"error",text:reply.message||"提问没有完成。"});
  paint();schedule();
});
$("ask").addEventListener("keydown",e=>{
  if(e.key==="Enter"&&(e.ctrlKey||e.metaKey)&&!e.isComposing){e.preventDefault();$("ask-form").requestSubmit();}
});
$("settings").addEventListener("click",()=>void rpc("options"));
$("library").addEventListener("click",async()=>{
  showLibrary=!showLibrary;
  if(showLibrary){const r=await rpc("library");entries=r.items||[];}
  paint();workspace.scrollTop=0;
});
chrome.runtime.onMessage.addListener(m=>{
  if(m?.type==="bindai:update" && (!m.tabId||m.tabId===sourceTab?.id))schedule();
});
chrome.tabs.onActivated.addListener(()=>{if(!fixedTab)schedule();});
chrome.tabs.onUpdated.addListener((id,change)=>{if(id===sourceTab?.id&&(change.url||change.title||change.status==="complete"))schedule();});
chrome.tabs.onRemoved.addListener(id=>{if(id===sourceTab?.id)schedule();});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==="local"&&changes[CONFIG])schedule();});
void refresh();
