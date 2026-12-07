import {skinMode} from "./appearance.js";
import "./shared.js";
import {pageProbe,biliPageApi,seekPageVideo} from "./page-probe.js";
import {readBilibili,readYoutube,biliOfficialSummary} from "./sources.js";
import {summarizeAI,answerQuestion} from "./model.js";
import {installMobileBridge} from "./mobile-host.js";
import {installPagePins} from "./page-pins.js";

const B=globalThis.Bindai;
const CONFIG="bindai.settings.v1";
const PREFIX="bindai.record.v1.";
const jobs=new Map(), transient=new Map(), questions=new Map();
let storageQueue=Promise.resolve();
const root=chrome.runtime.getURL("");
function quiet(p){if(p&&typeof p.catch==="function")p.catch(()=>{});}
quiet(chrome.storage.local.setAccessLevel?.({accessLevel:"TRUSTED_CONTEXTS"}));
function characterIcon(config){return chrome.action.setIcon({path:skinMode(config?.skin)==='catgirl'?'mobile/bindai-icon-catgirl.png':{'16':'assets/icon-16.png','32':'assets/icon-32.png'}});}
quiet(chrome.storage.local.get(CONFIG).then(values=>characterIcon(values[CONFIG])));

function configurePanel(){
  quiet(chrome.sidePanel?.setPanelBehavior?.({openPanelOnActionClick:false}));
}
chrome.runtime.onInstalled.addListener(configurePanel);
chrome.runtime.onStartup.addListener(configurePanel);
async function settings(){
  const values=await chrome.storage.local.get(CONFIG);
  return {...B.defaults,...values[CONFIG]};
}
function broadcast(tabId,key){
  const payload={type:"bindai:update",tabId,key};
  quiet(chrome.runtime.sendMessage(payload));
}
function keyOf(video){return PREFIX+video.key;}
async function readRecord(video){
  const key=keyOf(video);
  return (await chrome.storage.local.get(key))[key]||null;
}
function storeRecord(record){
  const task=storageQueue.catch(()=>{}).then(async()=>{
    const all=await chrome.storage.local.get(null);
    const key=keyOf(record.video);
    const saved=Object.entries(all).filter(([k])=>k.startsWith(PREFIX)&&k!==key).sort((a,b)=>(a[1]?.updated||0)-(b[1]?.updated||0));
    const size=value=>new TextEncoder().encode(JSON.stringify(value)).byteLength;
    let used=saved.reduce((sum,[k,v])=>sum+k.length+size(v),key.length+size(record));
    const remove=[];
    while(saved.length>=48 || (saved.length && used>7_500_000)){
      const [k,v]=saved.shift();
      remove.push(k);
      used-=k.length+size(v);
    }
    if(remove.length)await chrome.storage.local.remove(remove);
    await chrome.storage.local.set({[key]:record});
  });
  storageQueue=task;
  return task;
}
function configureReady(cfg){
  try {
    const {base}=B.hostConfig(cfg.baseUrl);
    return Boolean(B.trimText(cfg.model,180) && (cfg.apiKey || ["127.0.0.1","localhost"].includes(new URL(base).hostname)));
  }catch{return false;}
}
function isTrustedPage(sender) {
  return sender.id===chrome.runtime.id && typeof sender.url==="string"
    && /^(?:panel|options)\.html(?:[?#]|$)/.test(sender.url.slice(root.length)) && sender.url.startsWith(root);
}
async function tabContext(message,sender){
  if(!isTrustedPage(sender))throw B.fail("access","请在绊代酱侧栏操作。");
  const id=Number(message.tabId);
  if(!Number.isInteger(id)||id<0)throw B.fail("tab","请先打开 B 站或 YouTube 视频。");
  const tab=await chrome.tabs.get(id);
  const video=B.parseWatch(tab.url);
  if(!video)throw B.fail("tab","当前不是受支持的视频播放页。");
  if(message.key && message.key!==video.key)throw B.fail("changed","已切换视频，请重新操作。");
  const title=B.cleanTitle(message.title||tab.title,video.site);
  return {tab,video:{...video,title}};
}
async function stateFor(ctx){
  const {video,tab}=ctx;
  const cfg=await settings();
  const record=await readRecord(video);
  const job=jobs.get(tab.id);
  const status=transient.get(tab.id);
  const active=job?.key===video.key ? {busy:true,phase:job.phase} : null;
  const recent=status?.key===video.key ? status : null;
  return {video:{...video,title:record?.video?.title||video.title},record,
    busy:!!active,phase:active?.phase || "",error:!active?recent?.error||null:null,
    preferences:{theme:cfg.theme,
      model:configureReady(cfg)?cfg.model:"",asr:!!cfg.asrBaseUrl}};
}
function assertNotAborted(signal){if(signal.aborted)throw signal.reason;}
async function probe(tabId,video,mode){
  const frames=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},world:"MAIN",func:pageProbe,args:[video,mode]});
  return frames[0]?.result||{};
}
function phase(tabId,job,text){
  if(jobs.get(tabId)!==job)return;
  job.phase=text;
  broadcast(tabId,job.key);
}
async function pageBili(tabId,path,video){
  try{
    const [frame]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},world:"MAIN",func:biliPageApi,args:[path,video||null]});
    return frame?.result||null;
  }catch{return null;}
}
async function biliLogin(tabId,video){
  const r=await pageBili(tabId,"/x/web-interface/nav",video);
  return r?.code===0&&r.data?.isLogin===true?"signed-in":r?.code===-101?"signed-out":"unknown";
}
async function checkOpenBiliLogin(sender){
  if(!isTrustedPage(sender))throw B.fail("access","请在扩展设置中检查 B 站登录。");
  const tabs=await chrome.tabs.query({url:["https://www.bilibili.com/*","https://bilibili.com/*"]});
  const tab=tabs.sort((a,b)=>Number(b.active)-Number(a.active)||(b.lastAccessed||0)-(a.lastAccessed||0))[0];
  if(!tab)return {message:"请先在这个 Edge 浏览器中打开一个 B 站页面。"};
  const status=await biliLogin(tab.id);
  return {status,message:status==="signed-in"?"当前 Edge 的 B 站网页已登录。若某条视频没有可读字幕，通常不需要重登。"
    :status==="signed-out"?"当前 Edge 的 B 站网页未登录。请在 B 站网页登录，再刷新视频页。"
    :"暂时无法从 B 站确认登录状态。请看 B 站网页右上角是否显示头像。"};
}
async function retryBiliFromPage(ctx,pulled,signal){
  if(pulled.cues.length||pulled.reason?.code!=="login")return pulled;
  const status=await biliLogin(ctx.tab.id,ctx.video);
  if(status==="signed-out"){
    return {...pulled,reason:B.fail("login","当前 Edge 的 B 站网页未登录。请在 B 站网页登录后重试，或导入字幕。")};
  }
  if(status!=="signed-in")return pulled;
  const pageFetch=async(url,options)=>{
    const u=new URL(url);
    if(u.origin!=="https://api.bilibili.com")return fetch(url,options);
    assertNotAborted(signal);
    const data=await pageBili(ctx.tab.id,u.pathname+u.search,ctx.video);
    if(!data)throw B.fail("site_fetch","页面字幕接口未返回。");
    return new Response(JSON.stringify(data));
  };
  const retry=await readBilibili(ctx.video,pulled.video,signal,pageFetch);
  if(retry.cues.length||!["login","no_captions"].includes(retry.reason?.code))return retry;
  return {...retry,reason:B.fail("no_captions","当前 Edge 已登录 B 站，但这条视频没有返回可读字幕。可导入字幕或转写文件。")};
}
async function produce(ctx,job,provided,providedKind){
  const {tab,video}=ctx;
  const signal=job.controller.signal;
  const cfg=await settings();
  let pulled, page={};
  try{if(video.site==="youtube")page=await probe(tab.id,video,!provided?"captions":"meta");}catch{}
  assertNotAborted(signal);
  if(page.changed)throw B.fail("changed","视频刚切换，请等新视频加载后重试。");
  if(provided){
    pulled={video:{...video,title:B.cleanTitle(page.title||video.title,video.site),duration:Number(page.duration)||null},cues:provided,
      caption:providedKind==="asr"?{kind:"asr",label:"文件转写"}:{kind:"import",label:"导入字幕"}};
  }else if(video.site==="youtube"){
    pulled=readYoutube(video,page);
  }else{
    pulled=await retryBiliFromPage(ctx,await readBilibili(video,page,signal),signal);
  }
  assertNotAborted(signal);
  const selected={...pulled.video,title:B.cleanTitle(pulled.video.title||video.title,video.site)||video.id};
  const cues=pulled.cues;
  const useAI=cfg.engine==="ai" || (cfg.engine!=="local"&&configureReady(cfg));
  let result,source;
  if(useAI&&cues.length){
    result=await summarizeAI(selected,cues,cfg,signal,text=>phase(tab.id,job,text));
    source={kind:"ai",label:"AI 总结 · "+cfg.model,input:pulled.caption?.label||"视频字幕"};
  }else{
    // Use the platform summary when available; never mistake a site error for a result.
    if(!provided&&selected.site==="bilibili"&&cfg.engine!=="local"&&pulled.reason?.code!=="rate_limit"){
      phase(tab.id,job,"正在查看 B 站是否已有 AI 总结…");
      result=await biliOfficialSummary(selected,signal);
      if(result) source={kind:"official",label:"B 站官方 AI 总结",input:pulled.caption?.label||""};
    }
    if(!result&&cues.length){
      phase(tab.id,job,"正在提取字幕要点…");
      result=B.excerptSummary(cues);
      source={kind:"extract",label:"字幕提要",input:pulled.caption?.label||"视频字幕"};
    }
  }
  if(!result) throw pulled.reason||B.fail("no_captions","没有可用字幕。可在侧栏导入字幕或转写文件。");
  assertNotAborted(signal);
  const current=await chrome.tabs.get(tab.id);
  if(B.parseWatch(current.url)?.key!==video.key)throw B.fail("changed","视频已切换。");
  assertNotAborted(signal);
  const record={video:selected,source,result,cues,updated:Date.now()};
  await storeRecord(record);
  if(jobs.get(tab.id)===job)transient.delete(tab.id);
}
async function start(ctx,message){
  const {tab,video}=ctx;
  const current=jobs.get(tab.id);
  if(current?.key===video.key)return stateFor(ctx);
  let provided=null,kind=null;
  if(typeof message.transcript==="string"){
    provided=B.importedCues(message.transcript);
    if(!provided.length)throw B.fail("no_captions","导入的字幕为空。");
  }else if(Array.isArray(message.asrRows)){
    provided=B.normalizeCues(message.asrRows);
    if(!provided.length)throw B.fail("no_captions","转写的字幕为空。");
    kind="asr";
  }
  if(!provided&&!message.force&&await readRecord(video))return stateFor(ctx);
  const recheck=jobs.get(tab.id);
  if(recheck?.key===video.key)return stateFor(ctx);
  recheck?.controller.abort(B.fail("changed","视频已切换。"));
  const job={key:video.key,controller:new AbortController(),phase:"正在读取当前视频的字幕…"};
  jobs.set(tab.id,job);
  transient.delete(tab.id);
  broadcast(tab.id,video.key);
  void produce(ctx,job,provided,kind).catch(e=>{
    if(jobs.get(tab.id)!==job)return;
    const own=typeof e?.code==="string"&&typeof e.message==="string";
    transient.set(tab.id,{key:video.key,error:{
      code:own?e.code:"failed",
      message:own?e.message:"未能读取或总结当前视频。可稍后重试，或导入字幕。"
    }});
  }).finally(()=>{
    if(jobs.get(tab.id)===job){
      jobs.delete(tab.id);
      broadcast(tab.id,video.key);
    }
  });
  return stateFor(ctx);
}
async function cancel(ctx){
  const job=jobs.get(ctx.tab.id);
  if(job?.key===ctx.video.key)job.controller.abort(B.fail("cancelled","已停止本次总结。"));
  return {cancelled:!!job};
}
async function seek(ctx,time){
  const target=B.toSeconds(time);
  if(target==null)throw B.fail("seek","时间点不可用。");
  let reply;
  try{
    const [frame]=await chrome.scripting.executeScript({target:{tabId:ctx.tab.id,frameIds:[0]},
      world:"ISOLATED",func:seekPageVideo,args:[ctx.video,target]});
    reply=frame?.result;
  }catch{}
  if(!reply?.ok)throw B.fail("seek",reply?.message||"播放器还没准备好，请等视频加载后再试。");
  return reply;
}
async function ask(ctx,message){
  const question=B.trimText(message.question,1800);
  if(!question)throw B.fail("ask","请输入要问的问题。");
  const cfg=await settings();
  if(!configureReady(cfg))throw B.fail("settings","请先在设置中配置模型，再使用 AI 对话。");
  const record=await readRecord(ctx.video);
  if(!record?.cues?.length)throw B.fail("no_captions","当前结果没有原文。请导入字幕后再问。");
  const entry={key:ctx.video.key,controller:new AbortController()};
  questions.get(ctx.tab.id)?.controller.abort(B.fail("cancelled","已取消上一条提问。"));
  questions.set(ctx.tab.id,entry);
  try{
    const answer=await answerQuestion(record,question,cfg,entry.controller.signal);
    if(B.parseWatch((await chrome.tabs.get(ctx.tab.id)).url)?.key!==ctx.video.key)throw B.fail("changed","视频已切换。");
    return {answer};
  }finally{
    if(questions.get(ctx.tab.id)===entry)questions.delete(ctx.tab.id);
  }
}
chrome.tabs.onUpdated.addListener((id,changes)=>{
  if(!changes.url)return;
  const key=B.parseWatch(changes.url)?.key;
  const job=jobs.get(id);
  if(job&&key!==job.key){jobs.delete(id);job.controller.abort(B.fail("changed","视频已切换。"));}
  const q=questions.get(id);
  if(q&&key!==q.key){questions.delete(id);q.controller.abort(B.fail("changed","视频已切换。"));}
  if(transient.get(id)?.key!==key)transient.delete(id);
});
chrome.storage.onChanged.addListener((changes,area)=>{
  if(area!=="local" || !changes[CONFIG])return;
  if(changes[CONFIG].oldValue?.skin!==changes[CONFIG].newValue?.skin)quiet(characterIcon(changes[CONFIG].newValue));
  quiet(chrome.tabs.query({url:["https://www.bilibili.com/*","https://www.youtube.com/*","https://bilibili.com/*","https://youtube.com/*"]}).then(tabs=>{
    for(const tab of tabs)if(tab.id&&B.parseWatch(tab.url))broadcast(tab.id,null);
  }));
});
chrome.tabs.onRemoved.addListener(id=>{
  jobs.get(id)?.controller.abort(B.fail("changed","标签页已关闭。"));jobs.delete(id);
  questions.get(id)?.controller.abort(B.fail("changed","标签页已关闭。"));questions.delete(id);transient.delete(id);
});
function publicError(e){
  return {ok:false,code:typeof e?.code==="string"?e.code:"failed",
    message:typeof e?.code==="string"?e.message:"操作没有完成，请刷新视频页后重试。"};
}
chrome.runtime.onMessage.addListener((message,sender,send)=>{
  if(!message || typeof message.type!=="string" || !message.type.startsWith("bindai:") || message.type==="bindai:update")return;
  if(!isTrustedPage(sender)){send(publicError(B.fail("access","请在绊代酱侧栏操作。")));return;}
  void (async()=>{
    if(message.type==="bindai:options"){
      await chrome.runtime.openOptionsPage();
      return {};
    }
    if(message.type==="bindai:check-bili-login")return checkOpenBiliLogin(sender);
    if(message.type==="bindai:library"){
      if(!isTrustedPage(sender))throw B.fail("access","请在扩展侧栏中打开记录。");
      const all=await chrome.storage.local.get(null);
      return {items:Object.entries(all).filter(([k])=>k.startsWith(PREFIX)).map(([,r])=>({
        video:r.video,source:r.source,updated:r.updated
      })).sort((a,b)=>b.updated-a.updated)};
    }
    if(!["bindai:get","bindai:start","bindai:cancel","bindai:jump","bindai:ask"].includes(message.type))throw B.fail("unknown","当前操作不受支持。");
    const ctx=await tabContext(message,sender);
    if(message.type==="bindai:get")return stateFor(ctx);
    if(message.type==="bindai:start")return start(ctx,message);
    if(message.type==="bindai:cancel")return cancel(ctx);
    if(message.type==="bindai:jump")return seek(ctx,message.time);
    if(message.type==="bindai:ask")return ask(ctx,message);
    throw B.fail("unknown","当前操作不受支持。");
  })().then(value=>send({ok:true,...value}),error=>send(publicError(error)));
  return true;
});

installMobileBridge({settings,probe,biliLogin,retryBiliFromPage,seek,pageBili});
installPagePins();
