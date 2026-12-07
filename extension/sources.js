import "./shared.js";
const {fail,normalizeCues,toSeconds,trimText} = globalThis.Bindai;
const API = "https://api.bilibili.com";
const MIX = [46,47,18,2,53,8,23,32,15,50,10,31,58,3,45,35,27,43,5,49,33,9,42,19,29,28,14,39,12,38,41,13,37,48,7,16,24,55,40,61,26,17,0,1,60,51,30,4,22,25,54,21,56,59,6,63,57,62,11,36,20,34,44,52];
const shift = [7,12,17,22,5,9,14,20,4,11,16,23,6,10,15,21];
const K = Array.from({length:64}, (_,i)=>Math.floor(Math.abs(Math.sin(i+1))*4294967296)>>>0);
export function md5(value) {
  const bytes=new TextEncoder().encode(value);
  const mem=new Uint8Array(Math.ceil((bytes.length+9)/64)*64);
  mem.set(bytes);
  mem[bytes.length]=0x80;
  const v=new DataView(mem.buffer);
  v.setUint32(mem.length-8,bytes.length*8,true);
  v.setUint32(mem.length-4,Math.floor(bytes.length/536870912),true);
  let a0=0x67452301,b0=0xefcdab89,c0=0x98badcfe,d0=0x10325476;
  for(let k=0;k<mem.length;k+=64){
    let a=a0,b=b0,c=c0,d=d0;
    for(let i=0;i<64;i++){
      let f,g,round=i>>>4;
      if(round===0){f=(b&c)|(~b&d);g=i;}
      else if(round===1){f=(d&b)|(~d&c);g=(5*i+1)%16;}
      else if(round===2){f=b^c^d;g=(3*i+5)%16;}
      else{f=c^(b|~d);g=(7*i)%16;}
      const x=(a+f+K[i]+v.getUint32(k+4*g,true))|0, s=shift[round*4+i%4];
      [a,d,c,b]=[d,c,b,(b+((x<<s)|(x>>>(32-s))))|0];
    }
    a0=(a0+a)|0;b0=(b0+b)|0;c0=(c0+c)|0;d0=(d0+d)|0;
  }
  return [a0,b0,c0,d0].flatMap(n=>[0,8,16,24].map(s=>((n>>>s)&255).toString(16).padStart(2,"0"))).join("");
}
export function signWbi(params, img, sub, time=Math.floor(Date.now()/1000)) {
  const all=img+sub;
  if(!/^[0-9a-f]{64}$/i.test(all)) throw fail("bili_auth","未取得 B 站请求参数。");
  const mix=MIX.map(i=>all[i]).join("").slice(0,32);
  const data={...params,wts:time};
  const query=Object.keys(data).sort().map(k=>encodeURIComponent(k)+"="+encodeURIComponent(String(data[k]).replace(/[!'()*]/g,""))).join("&");
  return query+"&w_rid="+md5(query+mix);
}
async function jsonFetch(url, signal, withCookies=true, fetcher=fetch) {
  const s = signal ? AbortSignal.any([signal,AbortSignal.timeout(10500)]) : AbortSignal.timeout(10500);
  const r=await fetcher(url,{signal:s,credentials:withCookies?"include":"omit",redirect:"error",cache:"no-store"});
  if(!r.ok) throw fail("site_fetch","视频站点暂时无法读取（HTTP "+r.status+"）。");
  const raw=await r.text();
  if(raw.length>8_000_000) throw fail("too_long","视频站点返回的字幕超过可处理上限。");
  return JSON.parse(raw);
}
function biliError(code) {
  if(code===-101) return fail("login","B 站字幕接口提示需登录。请先核对网页右上角的登录状态。");
  if(code===-352 || code===-412) return fail("rate_limit","B 站暂时限制了字幕读取。请稍后重试，或导入已有字幕。");
  return fail("site_fetch","未能取得当前分 P 的字幕（B 站代码 "+code+"）。");
}
export function permittedBiliSubtitle(value) {
  try {
    const u=new URL(String(value).startsWith("//")?"https:"+value:value);
    if(u.protocol!=="https:" || u.username || u.password || u.port) return null;
    if(!["api.bilibili.com","www.bilibili.com"].includes(u.hostname)
      && !/(?:^|\.)(?:hdslb\.com|bilivideo\.com|bilivideo\.cn)$/i.test(u.hostname)) return null;
    return u.href;
  } catch { return null; }
}
const rankTrack = t => (/^(?:ai-)?zh(?:-|$)/i.test(t.lan || "") ? 30 : /^(?:ai-)?en(?:-|$)/i.test(t.lan || "") ? 10 : 0)
  + (/^ai-/i.test(t.lan || "") ? 0 : 2);
const verifiedBiliMetadata=new WeakSet();
async function biliMeta(video,page,signal,fetcher) {
  if(verifiedBiliMetadata.has(page)&&page.id===video.id&&page.part===video.part)return page;
  const param=video.id.startsWith("BV")?"bvid="+video.id:"aid="+video.id.slice(2);
  const r=await jsonFetch(API+"/x/web-interface/view?"+param,signal,true,fetcher);
  if(r.code!==0 || !r.data) throw biliError(r.code);
  if(video.id.startsWith("BV")?r.data.bvid!==video.id:Number(r.data.aid)!==Number(video.id.slice(2)))
    throw fail("identity","B 站返回的视频标识不匹配，已停止读取。请刷新原视频后重试。");
  const item=r.data.pages?.find(x=>Number(x.page)===video.part);
  if(!item && video.part!==1) throw fail("part","当前分 P 未找到，请等播放器加载完成。");
  const aid=Number(r.data.aid),cid=Number(item?.cid||r.data.cid);
  if(!Number.isSafeInteger(aid)||aid<=0||!Number.isSafeInteger(cid)||cid<=0) throw fail("part","没有拿到当前分 P 编号，请等待播放器加载后重试。");
  const result={...video,aid,cid,bvid:r.data.bvid,upMid:Number(r.data.owner?.mid)||null,title:trimText(r.data.title,400)||page?.title,
    partName:trimText(item?.part,220),duration:Number(item?.duration)||Number(r.data.duration)||page?.duration};
  verifiedBiliMetadata.add(result);return result;
}
async function wbiQuery(params,signal,fetcher) {
  const nav=await jsonFetch(API+"/x/web-interface/nav",signal,true,fetcher);
  const imageName=v=>typeof v==="string"?v.match(/\/([0-9a-f]{32})\.[a-z]+(?:\?|$)/i)?.[1]||"":"";
  return signWbi(params,imageName(nav.data?.wbi_img?.img_url),imageName(nav.data?.wbi_img?.sub_url));
}
function matchesBiliPlayer(video,data){
  if(data.aid!=null&&Number(data.aid)!==video.aid)return false;
  if(data.cid!=null&&Number(data.cid)!==video.cid)return false;
  if(data.bvid!=null&&data.bvid!==video.bvid)return false;
  const hasCaptions=data.subtitle?.subtitles?.length>0;
  return !hasCaptions||(Number(data.cid)===video.cid&&(Number(data.aid)===video.aid||data.bvid===video.bvid));
}
async function biliTracks(video, signal, fetcher) {
  const params={aid:video.aid,cid:video.cid};
  if(/^BV[0-9a-zA-Z]{10}$/.test(video.bvid || "")) params.bvid=video.bvid;
  const qp=new URLSearchParams(params);
  let error=null;
  // A successful WBI reply (including an empty list) is authoritative. Legacy v2 returned unrelated captions in the failing case.
  for (const path of ["/x/player/wbi/v2?"+qp]) {
    try {
      const r=await jsonFetch(API+path,signal,true,fetcher);
      if(r.code===0 && r.data) {
        if(!matchesBiliPlayer(video,r.data))throw fail("identity","字幕接口的视频或分 P 标识不匹配，已忽略字幕。");
        return r.data;
      }
      if (r.code===-352 || r.code===-412) throw biliError(r.code);
      error=biliError(r.code);
    } catch(e) {
      if(signal?.aborted || e.code==="rate_limit") throw e;
      error=e;
    }
  }
  if(error?.code==="login") throw error;
  try {
    const signed=await wbiQuery(params,signal,fetcher);
    const r=await jsonFetch(API+"/x/player/wbi/v2?"+signed,signal,true,fetcher);
    if(r.code===0 && r.data){
      if(!matchesBiliPlayer(video,r.data))throw fail("identity","字幕接口的视频或分 P 标识不匹配，已忽略字幕。");
      return r.data;
    }
    throw biliError(r.code);
  } catch(e) {
    if(signal?.aborted || e.code==="rate_limit" || e.code==="login") throw e;
    throw error || e;
  }
}
export async function readBilibili(video,page,signal,fetcher=fetch) {
  const v=await biliMeta(video,page,signal,fetcher);
  let data;
  try { data=await biliTracks(v,signal,fetcher); }
  catch(e) { if(signal?.aborted) throw e; return {video:v,cues:[],reason:e}; }
  if (data?.is_upower_exclusive && data?.is_upower_exclusive===true && !data.subtitle?.subtitles?.length) {
    return {video:v,cues:[],reason:fail("no_captions","当前账号没有可读取的字幕，请核对视频访问权限。")};
  }
  const candidates=[...(Array.isArray(data?.subtitle?.subtitles)?data.subtitle.subtitles:[])].filter(t=>t.is_lock!==true&&t.is_lock!==1).sort((a,b)=>rankTrack(b)-rankTrack(a)).slice(0,5);
  for(const track of candidates){
    const address=permittedBiliSubtitle(track.subtitle_url);
    if(!address)continue;
    try{
      const res=await jsonFetch(address,signal,false,fetcher);
      const rows=normalizeCues(Array.isArray(res.body)?res.body:[]);
      if(rows.length) return {video:v,cues:rows,caption:{kind:"site",label:"B 站字幕"+(track.lan_doc?" · "+trimText(track.lan_doc,40):""),language:trimText(track.lan,40)}};
    } catch(e){if(signal?.aborted||e.code==="too_long")throw e;}
  }
  const reason=fail(data?.need_login_subtitle?"login":"no_captions",data?.need_login_subtitle
    ? "B 站字幕接口提示需登录。请先核对网页右上角是否已有头像，或导入字幕。"
    : "B 站未提供当前分 P 的可用字幕。可导入字幕或转写文件。");
  return {video:v,cues:[],reason};
}
export async function biliOfficialSummary(video,signal,fetcher=fetch) {
  if(!/^BV[0-9a-zA-Z]{10}$/.test(video.bvid||"") || !video.cid || !video.aid) return null;
  try {
    const q=await wbiQuery({bvid:video.bvid,cid:video.cid,up_mid:video.upMid||0},signal,fetcher);
    const reply=await jsonFetch(API+"/x/web-interface/view/conclusion/get?"+q,signal,true,fetcher);
    const model=reply.data?.model_result;
    const summary=trimText(model?.summary,9000);
    if(reply.code!==0 || !summary) return null;
    const chapters=(Array.isArray(model.outline)?model.outline:[]).slice(0,24).flatMap(ch=>{
      const title=trimText(ch?.title,100), parts=Array.isArray(ch?.part_outline)?ch.part_outline:[];
      const notes=parts.map(p=>trimText(p?.content,450)).filter(Boolean).join("\n");
      if(!title||!notes)return [];
      const time=toSeconds(ch.timestamp ?? parts[0]?.timestamp);
      return [{title,summary:notes.slice(0,1250),time:time!=null&&(!video.duration||time<=video.duration)?time:null}];
    });
    return {summary,chapters,keyPoints:chapters.map(c=>c.title).slice(0,10)};
  } catch(e){if(signal?.aborted)throw e;return null;}
}
export function readYoutube(video,page){
  if(page?.changed) throw fail("changed","视频刚切换，请等新视频加载后重试。");
  const cues=normalizeCues(Array.isArray(page?.rows)?page.rows:[]);
  const v={...video,title:trimText(page?.title,400)||video.title,duration:Number(page?.duration)||null};
  if(cues.length) return {video:v,cues,caption:{kind:"site",label:trimText(page?.label,50)||"YouTube 字幕"}};
  return {video:v,cues:[],reason:fail("no_captions",page?.live
    ? "直播没有完整字幕。请等回放字幕生成后再试。"
    : page?.requiresLogin
      ? "当前 YouTube 页面要求登录或验证。请在视频页完成后重试，或导入已有字幕。"
      : page?.hasTrack
      ? "YouTube 有字幕，但没有返回可读取的文本。可展开视频原生的「显示字幕记录」再试，或导入字幕。"
      : "YouTube 未返回可用字幕。可展开视频原生的「显示字幕记录」再试，或导入字幕。")};
}
