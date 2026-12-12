import "./shared.js";
const B=globalThis.Bindai;
export const CODEX_BASE="http://127.0.0.1:48795";
export const CODEX_ORIGIN="http://127.0.0.1/*";
async function post(path,data,signal){
  if(!await chrome.permissions.contains({origins:[CODEX_ORIGIN]}))
    throw B.fail("permission","请在绊代酱设置里授权访问本机 Codex。");
  let response;
  try{
    const timeout=AbortSignal.timeout(220000);
    response=await fetch(CODEX_BASE+path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(data),credentials:"omit",redirect:"error",cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout});
  }catch(e){
    if(signal?.aborted)throw signal.reason;
    throw B.fail("codex_connection","连接不到本机 Codex 代理，请先启动代理并保持 Codex 登录。");
  }
  if(!response.ok){
    let info;
    try{info=await response.json();}catch{}
    throw B.fail("codex_request",info?.message||"本机 Codex 代理返回 HTTP "+response.status+"。");
  }
  return response;
}
export async function codexModels(signal){
  const {models,fastSupported}=await (await post("/models",{},signal)).json();
  if(!Array.isArray(models)||!models.length)throw B.fail("codex_request","没有读到本机可选模型。");
  return models.map(row=>({...row,supportsFast:fastSupported===true&&row.supportsFast===true}));
}
export async function requireCodexFast(model,signal){
  const selected=(await codexModels(signal)).find(row=>row.id===model);
  if(!selected?.supportsFast)
    throw B.fail("codex_request","本机 Codex 代理或所选模型不支持 Fast。请更新代理或关闭 Fast。");
}
export async function invokeCodex(config,system,user,signal,onDelta){
  const fast=config.codexFast===true;
  if(fast)await requireCodexFast(config.model,signal);
  const res=await post("/summarize",{model:config.model,effort:config.effort,fast,prompt:system+"\n\n"+user},signal);
  const reader=res.body.getReader(), decoder=new TextDecoder();
  let buf="",answer="",completed=false;
  function take(line){
    if(!line.startsWith("data: "))return;
    const d=JSON.parse(line.slice(6));
    if(d.type==="error")throw B.fail("codex_request",d.message||"本机 Codex 请求未完成。");
    if(d.type==="response.output_text.delta"&&typeof d.delta==="string"){
      answer+=d.delta;
      if(answer.length>100000)throw B.fail("output_limit","模型返回的正文过长。");
      onDelta?.(d.delta);
    }
    if(d.type==="response.completed"){
      if(d.response?.model!==config.model||d.response?.reasoning?.effort!==config.effort)
        throw B.fail("codex_mismatch","Codex 实际模型或档位与所选不符，未保存总结。");
      if(fast&&d.response.service_tier!=="priority")
        throw B.fail("codex_mismatch","本机 Codex 未确认本次使用 Fast，未保存总结。");
      completed=true;
    }
  }
  try{
    for(;;){
      const v=await reader.read();
      if(v.done)break;
      buf+=decoder.decode(v.value,{stream:true});
      if(buf.length>2_000_000)throw B.fail("codex_request","本机 Codex 流格式不正确。");
      const lines=buf.split(/\r?\n/);buf=lines.pop();for(const line of lines)take(line);
    }
    take(buf+decoder.decode());
    if(!completed||!answer.trim())throw B.fail("codex_request","本机 Codex 未返回完整正文，未保存总结。");
    return answer.trim();
  }finally{try{await reader.cancel();}catch{}}
}
