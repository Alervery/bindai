import {ensureBiliMediaReferrer} from "./bili-media.js";
import "./shared.js";
const {fail}=globalThis.Bindai;
const MAX_AUDIO_BYTES=25_000_000;
const PLAY_URL="https://api.bilibili.com/x/player/playurl";
function mediaUrl(raw){
  try{
    const u=new URL(raw.startsWith("//")?"https:"+raw:raw);
    if(!/(?:^|\.)(?:bilivideo\.com|bilivideo\.cn|hdslb\.com)$/i.test(u.hostname)||
        u.username||u.password||!["","443","8082"].includes(u.port)||
        (u.port==="8082"&&!u.hostname.endsWith(".mcdn.bilivideo.cn")))return null;
    if(!["https:","http:"].includes(u.protocol))return null;
    u.protocol="https:";
    return u.href;
  }catch{return null;}
}
export async function downloadBiliAudio(ctx,video,signal,fromPage,fetcher=fetch,prepareMediaHeaders=ensureBiliMediaReferrer){
  const {aid,cid}=video;
  if(![aid,cid].every(n=>Number.isSafeInteger(n)&&n>0))throw fail("asr","没有取得当前分 P 的音轨编号。");
  const query=new URLSearchParams({avid:aid,cid,qn:32,fnval:16,fnver:0,fourk:0});
  const path="/x/player/playurl?"+query;
  const load=async()=>{
    const res=await fetcher(PLAY_URL+"?"+query,{credentials:"include",redirect:"error",
      signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
    if(!res.ok)return null;
    return await res.json();
  };
  let data=await load().catch(()=>null);
  signal.throwIfAborted();
  if(!data?.data?.dash?.audio?.length&&fromPage)
    data=(await fromPage(ctx.tab.id,path,ctx.video))||data;
  signal.throwIfAborted();
  if(data?.code===-101)throw fail("asr","B 站需要登录后才能读取当前音轨。");
  if(data?.code===-352||data?.code===-412)throw fail("asr","B 站暂时限制音轨读取，请稍后重试。");
  const tracks=(data?.code===0&&Array.isArray(data.data?.dash?.audio)?data.data.dash.audio:[])
    .filter(x=>!x.mimeType||x.mimeType==="audio/mp4")
    .sort((a,b)=>(Number(a.bandwidth)||Infinity)-(Number(b.bandwidth)||Infinity));
  const urls=[...new Set(tracks.flatMap(a=>{
    const backups=a.backupUrl||a.backup_url;
    return [a.baseUrl||a.base_url,...(Array.isArray(backups)?backups:[])].map(mediaUrl).filter(Boolean);
  }))].slice(0,8);
  if(!urls.length)throw fail("asr","B 站没有为当前分 P 返回可访问的独立音轨。");
  await prepareMediaHeaders();
  signal.throwIfAborted();
  let tooBig=false,forbidden=false;
  for(const url of urls){
    try{
      const res=await fetcher(url,{credentials:"omit",redirect:"error",
        signal:AbortSignal.any([signal,AbortSignal.timeout(60000)])});
      if(res.status===403)forbidden=true;
      if(!res.ok||!res.body||/^(text\/|application\/json)/i.test(res.headers.get("content-type")||"")){
        await res.body?.cancel();continue;
      }
      if(Number(res.headers.get("content-length"))>MAX_AUDIO_BYTES){
        tooBig=true;await res.body.cancel();continue;
      }
      const reader=res.body.getReader(), chunks=[];
      let size=0;
      try{
        while(true){
          const {done,value}=await reader.read();
          if(done)break;
          size+=value.byteLength;
          if(size>MAX_AUDIO_BYTES){tooBig=true;await reader.cancel();break;}
          chunks.push(value);
        }
      }finally{reader.releaseLock();}
      if(size>0&&size<=MAX_AUDIO_BYTES)return new File(chunks,"bilibili-"+cid+".m4a",{type:"audio/mp4"});
    }catch{signal.throwIfAborted();}
  }
  throw fail("asr",tooBig?"当前音轨超过扩展的 25 MB 转写上限。":forbidden?"B 站音轨服务器拒绝请求（403），请刷新当前视频后重试。":"B 站音轨下载失败，请检查当前视频能否播放，再重试。");
}
