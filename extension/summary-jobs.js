import "./shared.js";
import {createSummary,AiTrace,selectSummaryTemplate} from "./mobile/background-study.js";
const B=globalThis.Bindai;
const PREFIX="bindai.summary.job.v1.";
const MAX_RECENT=12;
export function summaryJobs({readInput,requestModel,save,notify,diagnose}){
  const active=new Map(), recent=new Map();
  let heartbeat;
  const storage=chrome.storage.session;
  function trim(){
    const keys=[...recent.values()].sort((a,b)=>b.updated-a.updated)
      .filter(s=>!active.has(s.key)).slice(MAX_RECENT).map(s=>s.key);
    for(const key of keys)recent.delete(key);
    if(keys.length)void storage.remove(keys.map(k=>PREFIX+k)).catch(()=>{});
  }
  void storage.get(null).then(all=>{
    for(const [key,s] of Object.entries(all))if(key.startsWith(PREFIX)&&s?.key&&!recent.has(s.key))recent.set(s.key,s);
    trim();
  }).catch(()=>{});
  function publish(job,force=false){
    if(force)clearTimeout(job.timer);
    else if(job.timer)return;
    else{
      job.timer=setTimeout(()=>publish(job,true),160);
      return;
    }
    job.timer=null;
    const {original,...progress}=job.progress||{};
    const snap={...job.state,progress:{...progress,text:(progress.text||"").slice(0,300_000)},updated:Date.now(),revision:++job.revision};
    job.latest=snap;
    recent.set(snap.key,snap);
    // Keep the latest stream visible across MV3 worker suspension, without storing provider secrets or raw input.
    void storage.set({[PREFIX+snap.key]:snap}).catch(()=>{});
    notify(snap);
  }
  async function state(key){
    const current=active.get(key);
    if(current)return current.latest;
    const last=recent.get(key)||(await storage.get(PREFIX+key))[PREFIX+key];
    if(active.has(key))return active.get(key).latest;
    if(last?.state==="running")return {...last,state:"failed",message:"扩展后台已中断。已保留生成的文字，可点击重新生成。"};
    return last||null;
  }
  function stop(key){
    const job=active.get(key);
    if(job&&!job.committing)job.controller.abort(B.fail("CANCELLED","已停止生成，可点击重新生成。"));
    return Boolean(job&&!job.committing);
  }
  function start(ctx,cfg,options){
    const key=ctx.video.key, running=active.get(key);
    if(running)return running.latest;
    if(active.size>=3)throw B.fail("BUSY","已有 3 个视频正在处理，请等其中一个完成。");
    const job={
      controller:new AbortController(),timer:null,revision:0,committing:false,
      state:{id:crypto.randomUUID(),key,url:ctx.video.url,state:"running",message:"正在读取平台字幕与视频资料…",preferred:options.preferred},
      progress:{title:ctx.video.title,text:"",url:ctx.video.url},
    };
    active.set(key,job);
    if(!heartbeat)heartbeat=setInterval(()=>{void chrome.runtime.getPlatformInfo().catch(()=>{});},15000);
    publish(job,true);
    const {signal}=job.controller;
    const setStatus=message=>{if(!signal.aborted){job.state.message=message;publish(job);}};
    void (async()=>{
      try{
        const input=await readInput(ctx,cfg,signal,setStatus);
        signal.throwIfAborted();
        if(input.transcript.trim().length<(input.sourceMode?.startsWith("cloud-asr")?1:30))
          throw B.fail("NO_TEXT","可读原文太短，无法生成总结。");
        job.progress={title:input.title,text:"",url:input.url};
        const selectedTemplate=selectSummaryTemplate(options.library);
        const result=await createSummary(input,{
          settings:options.settings,token:job.state.id,preferred:options.preferred,effort:options.effort,selectedTemplate,
          active:()=>!signal.aborted,setStatus,
          update:fn=>{if(!signal.aborted){job.progress=fn(job.progress);publish(job);}},
          call:(method,args,delta)=>requestModel(cfg,args,signal,delta),
          aiTrace:(feature,title,sourceUrl)=>new AiTrace({feature,title,sourceUrl,model:cfg.model,protocol:cfg.protocol},async record=>diagnose(record),()=>{}),
        });
        signal.throwIfAborted();
        if(!result)throw B.fail("UNAVAILABLE","没有取得完整的总结。");
        job.committing=true;
        const recordId=await save(result.created,input.transcript);
        Object.assign(job.state,{state:"done",recordId,message:""});
        job.progress=null;
      }catch(e){
        const error=signal.aborted?signal.reason:e;
        Object.assign(job.state,{state:signal.aborted?"cancelled":"failed",
          message:(error?.code||error?.message?.startsWith("全文总结失败"))?error.message:"处理未完成，请稍后重试。",
          code:error?.code||""});
      }finally{
        publish(job,true);
        active.delete(key);
        trim();
        if(!active.size){clearInterval(heartbeat);heartbeat=undefined;}
      }
    })();
    return job.latest;
  }
  return {state,start,stop};
}
