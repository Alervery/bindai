import "./shared.js";
import {THEME_KEY,SKIN_KEY,APPEARANCE_EVENT} from './appearance.js';
import {transcribeAudio} from "./model.js";
import {CODEX_ORIGIN} from "./codex-local.js";
const B=globalThis.Bindai;
const q=new URLSearchParams(location.search), fixed=Number(q.get("tab"))||null;
const surface=location.pathname.endsWith("/pinned.html")?"pinned":
  ["window","sidebar","pip"].includes(q.get("surface"))?q.get("surface"):"popup";
const by=id=>document.getElementById(id);
document.body.dataset.surface=surface;
if(surface==="pip"||surface==="pinned")by("browser-tools").hidden=true;
if(surface==="pinned")by("browser-host-label").textContent="网页置顶";
if(surface==="window"){
  by("browser-window").hidden=true;
  by("browser-system-pin").hidden=!window.documentPictureInPicture?.requestWindow;
  by("browser-host-label").textContent="独立总结窗";
}
if(surface==="sidebar")by("browser-host-label").textContent="视频侧栏";

let port=null, serial=0, tabId=null, currentKey="", session="", generation=0, connecting=null;
const waiting=new Map();
const pinButton=by("browser-pin");
function showError(message){
  by("browser-error").textContent=message;
  by("browser-error").hidden=!message;
}
function request(method,args={},onDelta,onProgress){
  if(!port)return Promise.reject(new Error("扩展连接已关闭，请重新打开绊代酱。"));
  const id="h"+(++serial);
  return new Promise((resolve,reject)=>{
    waiting.set(id,{resolve,reject,onDelta,onProgress});
    try{port.postMessage({id,method,args});}
    catch(e){waiting.delete(id);reject(e);}
  });
}
function connect(){
  if(port)return Promise.resolve();
  if(connecting)return connecting;
  connecting=(async()=>{
    const next=chrome.runtime.connect({name:"bindai-mobile-v1"});
    port=next;
    next.onMessage.addListener(m=>{
      if(m.event==="librarychange"){
        window.dispatchEvent(new CustomEvent("librarychange",{detail:m.detail}));return;
      }
      if(m.event==="backgroundSummary"){
        window.dispatchEvent(new CustomEvent("bindai-background-summary",{detail:m.detail}));return;
      }
      const w=waiting.get(m.id);
      if(!w)return;
      if(typeof m.delta==="string"){w.onDelta?.(m.delta);return;}
      if(m.progress){w.onProgress?.(m.progress);return;}
      waiting.delete(m.id);
      if(m.error)w.reject(Object.assign(new Error(m.error),{code:m.code}));
      else w.resolve(m.result);
    });
    next.onDisconnect.addListener(()=>{
      if(port!==next)return;
      port=null;
      for(const w of waiting.values())w.reject(new Error("扩展连接已关闭，请重试。"));
      waiting.clear();
    });
    await request("browserContext",{tabId});
    if(session)await request("cancel",{session});
  })().finally(()=>connecting=null);
  return connecting;
}
async function getTab(){
  if(fixed)return chrome.tabs.get(fixed).catch(()=>null);
  return (await chrome.tabs.query({active:true,currentWindow:true}))[0]||null;
}
async function refreshVideo(){
  const epoch=++generation;
  const tab=await getTab();
  if(epoch!==generation)return;
  const v=B.parseWatch(tab?.url);
  if(tab?.id===tabId&&v?.key===currentKey)return;
  tabId=tab?.id??null;
  currentKey=v?.key;
  await connect();
  if(epoch!==generation)return;
  await request("browserContext",{tabId});
  if(epoch!==generation)return;
  const video=v?{aid:0,cid:0,bvid:v.site==="bilibili"&&v.id.startsWith("BV")?v.id:"",part:v.part,
    title:B.cleanTitle(tab.title,v.site)||v.id,url:v.url,selected:true}:null;
  window.BiliEmbedded.setVideo(video);
  await refreshPin();
}
function renderPinButton(state){
  pinButton.hidden=!state.available||surface==="pip";
  pinButton.setAttribute("aria-pressed",String(state.pinned));
  pinButton.textContent=state.pinned?"取消置顶":"置顶";
  pinButton.title=state.pinned?"关闭当前网页的置顶总结":"让总结保持在当前网页上方";
}
async function refreshPin(){
  if(surface==="pip")return;
  const epoch=generation;
  const state=await request("pagePinStatus");
  if(epoch===generation)renderPinButton(state);
}
function download(blob,filename){
  const safe=String(filename||"绊代酱总结").replace(/[\\/:*?"<>|\u0000-\u001f]/g," ").slice(0,130);
  const href=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=href;a.download=safe;a.click();
  setTimeout(()=>URL.revokeObjectURL(href),8000);
}
function readLocalText(){
  return new Promise((resolve,reject)=>{
    const f=document.createElement("input");f.type="file";f.accept=".srt,.vtt,.txt,text/plain,text/vtt";
    f.addEventListener("cancel",()=>reject(new Error("已取消导入。")),{once:true});
    f.addEventListener("change",async()=>{
      const item=f.files?.[0];
      try{
        if(!item)throw new Error("没有选择原文文件。");
        if(item.size>1_500_000)throw new Error("原文文件过大，请分段。");
        const raw=await item.text();
        const cues=B.importedCues(raw);
        resolve({text:B.cueLines(cues).join("\n")||raw});
      }catch(e){reject(e);}
    },{once:true});
    try{f.showPicker();}catch{f.click();}
  });
}
let pendingAudio=null;
const dialog=by("browser-audio"),audioStatus=by("browser-audio-status"),audioFile=by("browser-audio-file"),audioSubmit=by("browser-audio-submit");
function offerAudio(video,onProgress){
  if(pendingAudio)pendingAudio.cancel();
  return new Promise((resolve,reject)=>{
    const signal=new AbortController();
    let settled=false;
    const fail=msg=>{if(settled)return;settled=true;signal.abort();pendingAudio=null;if(dialog.open)dialog.close();reject(new Error(msg));};
    pendingAudio={video,onProgress,signal,resolve:result=>{
      if(settled)return;settled=true;pendingAudio=null;if(dialog.open)dialog.close();resolve(result);
    },cancel:()=>fail("已取消音频转写。"),fail};
    audioFile.value="";audioStatus.textContent="";audioSubmit.disabled=false;
    dialog.showModal();
  });
}
dialog.addEventListener("close",()=>pendingAudio?.cancel());
by("browser-audio-cancel").addEventListener("click",()=>pendingAudio?.cancel());
audioSubmit.addEventListener("click",async()=>{
  const work=pendingAudio,file=audioFile.files?.[0],videoKey=currentKey;
  if(!work||!file){audioStatus.textContent="请先选择音频文件。";return;}
  audioSubmit.disabled=true;audioStatus.textContent="正在转写音频…";
  try{
    const key="bindai.settings.v1";
    const cfg={...B.defaults,...(await chrome.storage.local.get(key))[key]};
    const rows=await transcribeAudio(file,cfg,work.signal.signal,msg=>{audioStatus.textContent=msg;work.onProgress?.({message:msg});});
    if(videoKey!==currentKey)throw new Error("视频已切换，不能把转写保存到另一条视频。");
    work.resolve({...work.video,transcript:B.cueLines(rows).join("\n"),needsTranscription:false,
      sourceMode:"cloud-asr",asrProvider:cfg.asrProvider,asrModel:cfg.asrModel});
  }catch(e){if(pendingAudio===work)audioStatus.textContent=e.message;}
  finally{audioSubmit.disabled=false;}
});
function authorize(method,args){
  const {originPattern}=B.hostConfig(args.baseUrl);
  const origins=[originPattern];
  if(method==="cloudAsrSettings"&&args.provider==="dashscope")origins.push("https://*.aliyuncs.com/*");
  return chrome.permissions.request({origins}).then(ok=>{
    if(!ok)throw new Error("未授予服务域名权限，设置未保存。");
  });
}
async function handle(method,args,onDelta,onProgress){
  if(method==="clipboard")return {text:""}; // Passive native clipboard probes are not used on desktop.
  if(method==="import")return readLocalText();
  if(method==="copyText"){
    await navigator.clipboard.writeText(String(args.text||""));return {ok:true};
  }
  if(method==="shareText"){
    if(!navigator.share)throw new Error("此浏览器没有系统分享，可复制或导出。");
    await navigator.share({title:args.title||"绊代酱",text:String(args.text||"")});return {ok:true};
  }
  if(method==="exportText"){
    download(new Blob([String(args.text||"")],{type:"text/plain;charset=utf-8"}),args.filename||"绊代酱总结.md");return {saved:true};
  }
  if(method==="exportZip"){
    const {exportZip}=await import("./mobile/export.js");
    download(new Blob([exportZip(args.files||[])],{type:"application/zip"}),args.filename||"绊代酱学习记录.zip");return {saved:true};
  }
  if(method==="cloudTranscribeVideo"){
    await connect();
    const result=await request("autoTranscribeVideo",args,undefined,onProgress);
    return result||offerAudio(args.video,onProgress);
  }
  if(method==="codexModels"||(method==="settings"&&args.protocol==="codex")){
    if(!await chrome.permissions.request({origins:[CODEX_ORIGIN]}))throw new Error("未授权访问本机 Codex。");
  }else if(method==="switchModelRoute"&&args.kind==="codex"){
    if(!await chrome.permissions.request({origins:[CODEX_ORIGIN]}))throw new Error("未授权访问本机 Codex。");
  }else if(method==="settings"||method==="cloudAsrSettings"||method==="switchModelRoute")await authorize(method,args);
  if(method==="cancel"){
    session=String(args.session||"");
    pendingAudio?.cancel();
  }
  await connect();
  const result=await request(method,args,onDelta,onProgress);
  if(method==="exportAiDiagnostics"){
    if(!result.records?.length)return {empty:true};
    download(new Blob([JSON.stringify(result.records,null,2)],{type:"application/json;charset=utf-8"}),"bindai-diagnostics.json");
    return {saved:true};
  }
  return result;
}
let boot={};
function toApp(msg){window.AndroidBridge?.onmessage?.({data:JSON.stringify(msg)});}
window.AndroidBridge={
  onmessage:null,getBootstrap:()=>JSON.stringify(boot),
  postMessage(raw){
    let m;
    try{m=JSON.parse(raw);}catch{return;}
    const id=m.id;
    void handle(m.method,m.args||{},delta=>toApp({id,delta}),progress=>toApp({id,progress})).then(
      result=>toApp({id,result}),
      error=>toApp({id,error:error?.message||"操作没有完成。",code:error?.code})
    );
  }
};
window.BiliEmbedded={
  setVideo(video){window.__biliVideo=video;window.dispatchEvent(new CustomEvent("bili-video",{detail:video}));},
  requestSummary(){window.__biliRequestSummary=true;window.dispatchEvent(new Event("bili-request-summary"));},
  openSettings(){window.__biliOpenSettings=true;window.dispatchEvent(new Event("bili-open-settings"));},
  settingsChanged(){window.dispatchEvent(new Event("bili-settings-changed"));}
};

by("browser-window").addEventListener("click",()=>void handle("openSummaryWindow",{}).catch(e=>showError(e.message)));
pinButton.addEventListener("click",async()=>{
  if(pinButton.disabled||!currentKey)return;
  const epoch=generation;
  const enabled=pinButton.getAttribute("aria-pressed")!=="true";
  pinButton.disabled=true;
  showError("");
  try{
    const state=await handle("setPagePin",{key:currentKey,enabled});
    if(epoch!==generation)return;
    renderPinButton(state);
    if(enabled&&surface==="popup"&&!fixed)window.close();
  }catch(e){
    if(epoch!==generation)return;
    showError(e.message||"无法切换网页置顶。");
    await refreshPin().catch(()=>{});
  }finally{pinButton.disabled=false;}
});
by("browser-options").addEventListener("click",()=>void chrome.runtime.openOptionsPage());
by("browser-system-pin").addEventListener("click",async()=>{
  try {
    const api=window.documentPictureInPicture;
    if(!api?.requestWindow)throw new Error("这个浏览器不支持悬浮置顶。");
    const pip=await api.requestWindow({width:510,height:560});
    const frame=pip.document.createElement("iframe");
    frame.style.cssText="border:0;width:100%;height:100%;display:block";
    frame.src=chrome.runtime.getURL("mobile/index.html")+"?surface=pip"+(tabId?"&tab="+tabId:"");
    frame.title="绊代酱悬浮总结窗";
    pip.document.body.style.cssText="margin:0;width:100vw;height:100vh;background:#f5f7fc";
    pip.document.body.replaceChildren(frame);
  }catch{showError("无法悬浮置顶。仍可使用独立总结窗。");}
});
chrome.tabs.onUpdated.addListener((id,change)=>{
  if(surface!=="pinned"&&id===tabId&&(change.url||change.status==="complete"))void refreshVideo().catch(e=>showError(e.message));
});
chrome.tabs.onActivated.addListener(()=>{if(!fixed)void refreshVideo().catch(e=>showError(e.message));});
chrome.tabs.onRemoved.addListener(id=>{if(id===tabId)void refreshVideo().catch(e=>showError(e.message));});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area==='local'&&changes['bindai.mobile.web.v1']){
    const prefs=changes['bindai.mobile.web.v1'].newValue||{};
    for(const key of [THEME_KEY,SKIN_KEY])if(typeof prefs[key]==='string'&&localStorage.getItem(key)!==prefs[key])localStorage.setItem(key,prefs[key]);
    window.dispatchEvent(new Event(APPEARANCE_EVENT));
  }
  // The separate settings page can update the provider; the mobile settings UI also refreshes its own state.
  if(area==="local"&&changes["bindai.settings.v1"]&&waiting.size===0){
    const change=changes['bindai.settings.v1'];
    const provider=value=>{const {theme,skin,...rest}=value||{};return JSON.stringify(rest);};
    if(provider(change.oldValue)!==provider(change.newValue))window.BiliEmbedded.settingsChanged();
  }
  if(area==="session"&&surface!=="pinned"&&changes["bindai.pin.tab.v1."+tabId]&&port)
    void refreshPin().catch(()=>{});
});
setInterval(()=>{if(port&&waiting.size>0)void request("keepAwake",{}).catch(()=>{});},18000);

try{
  await refreshVideo();
  await connect();
  boot=await request("bootstrap");
  window.__bindaiBootstrap=boot;
  for(const [k,v] of Object.entries(boot.web||{}))if(typeof v==="string")localStorage.setItem(k,v);
  await import("./mobile/app.js");
  if(surface==="pinned")by("browser-tools").hidden=false;
}catch(e){showError(e.message||"未能打开绊代酱总结窗。");}
