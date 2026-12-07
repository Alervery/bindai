import "./shared.js";
const B=globalThis.Bindai;
function error(message){return B.fail("asr",message);}
function safeOss(value){
  try{
    const u=new URL(value);
    if(u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&
      /^(?:[a-z0-9-]+\.)?oss(?:-[a-z0-9-]+)?\.aliyuncs\.com$/i.test(u.hostname))return u;
  }catch{}
  throw error("百炼返回的文件地址不是可识别的阿里云 OSS 地址。");
}
function wait(ms,signal){
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    const stop=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
    signal.addEventListener("abort",stop,{once:true});
  });
}
export function parseDashScopeTranscript(reply){
  const rows=[];
  for(const track of Array.isArray(reply?.transcripts)?reply.transcripts:[]){
    if(Number(track.channel_id||0)!==0)continue;
    if(Array.isArray(track.sentences)&&track.sentences.length){
      for(const s of track.sentences)rows.push({text:s?.text,
        time:s?.begin_time!=null?Number(s.begin_time)/1000:null,
        end:s?.end_time!=null?Number(s.end_time)/1000:null});
    }else if(track.text){rows.push({text:track.text,time:null});}
  }
  return B.normalizeCues(rows);
}
export async function dashscopeTranscribe(file,config,parentSignal,onProgress=()=>{},fetcher=fetch,delay=wait){
  const {base}=B.hostConfig(config.asrBaseUrl);
  const host=new URL(base).hostname;
  if(!/^dashscope(?:-intl)?\.aliyuncs\.com$/.test(host)&&!host.endsWith(".maas.aliyuncs.com"))
    throw error("百炼转写请使用官方 DashScope 或业务空间域名。");
  const limit=AbortSignal.timeout(12*60*1000);
  const signal=parentSignal?AbortSignal.any([parentSignal,limit]):limit;
  const auth={authorization:"Bearer "+config.asrKey,"content-type":"application/json"};
  const request=(url,init={})=>fetcher(url,{...init,signal,credentials:"omit",redirect:"error",cache:"no-store"});
  const json=async(url,init)=>{
    const r=await request(url,init);
    if(!r.ok)throw error("百炼转写服务返回 HTTP "+r.status+"。");
    const value=await r.json();
    if(value?.code||value?.error)throw error("百炼没有接受此次请求。请检查转写模型、密钥和额度。");
    return value;
  };
  try{
    onProgress("正在准备百炼临时上传…");
    const policy=(await json(base+"/uploads?action=getPolicy&model="+encodeURIComponent(config.asrModel),{headers:auth})).data;
    if(!policy||!policy.policy||!policy.signature||!policy.oss_access_key_id||!(/^[a-zA-Z0-9_./-]{1,500}$/).test(policy.upload_dir)||policy.upload_dir.includes(".."))
      throw error("百炼未返回完整的上传策略。");
    const upload=safeOss(policy.upload_host);
    if(file.size>Number(policy.max_file_size_mb||25)*1024*1024)throw error("音频超过百炼当前模型的上传限制。");
    const ext=(file.name.match(/\.[a-z0-9]{1,8}$/i)?.[0]||".wav").toLowerCase();
    const object=policy.upload_dir.replace(/\/+$/,"")+"/"+crypto.randomUUID()+ext;
    const fields={
      OSSAccessKeyId:policy.oss_access_key_id,policy:policy.policy,Signature:policy.signature,key:object,
      "x-oss-object-acl":policy.x_oss_object_acl||"private",
      "x-oss-forbid-overwrite":policy.x_oss_forbid_overwrite||"true",success_action_status:"200"
    };
    const form=new FormData();
    for(const [k,v] of Object.entries(fields))form.append(k,String(v));
    form.append("file",file,file.name);
    onProgress("正在上传音频到百炼临时存储…");
    const uploadResult=await request(upload,{method:"POST",body:form});
    if(!uploadResult.ok)throw error("百炼临时上传失败（HTTP "+uploadResult.status+"）。");
    const parameters={channel_id:[0]};
    if(config.asrModel.startsWith("paraformer"))parameters.timestamp_alignment_enabled=true;
    const submit=await json(base+"/services/audio/asr/transcription",{
      method:"POST",headers:{...auth,"X-DashScope-Async":"enable","X-DashScope-OssResourceResolve":"enable"},
      body:JSON.stringify({model:config.asrModel,input:{file_urls:["oss://"+object]},parameters})
    });
    const id=submit.output?.task_id;
    if(typeof id!=="string"||!/^[A-Za-z0-9_-]{1,200}$/.test(id))throw error("百炼未返回有效的任务编号。");
    for(let n=0;n<240;n++){
      onProgress("百炼正在转写（已等待 "+(n*3)+" 秒）…");
      const output=(await json(base+"/tasks/"+id,{headers:auth})).output;
      const status=output?.task_status;
      if(status==="SUCCEEDED"){
        const job=output.results?.find(x=>x.subtask_status==="SUCCEEDED"&&x.transcription_url);
        if(!job)throw error("百炼没有生成可用的音频转写结果。");
        const rows=parseDashScopeTranscript(await json(safeOss(job.transcription_url)));
        if(!rows.length)throw error("百炼转写未返回讲话文字。");
        return rows;
      }
      if(!["PENDING","RUNNING"].includes(status))throw error("百炼转写未完成，任务状态："+(status==="FAILED"?"失败":status==="CANCELED"?"已取消":"未知")+"。");
      await delay(3000,signal);
    }
    throw error("等待百炼转写超时；已提交的云端任务可能继续。");
  }catch(e){
    if(parentSignal?.aborted)throw parentSignal.reason;
    if(e.code)throw e;
    if(limit.aborted)throw error("等待百炼转写超时；已提交的云端任务可能继续。");
    throw error("无法连接百炼或读取其响应，请检查服务授权和网络。");
  }
}
