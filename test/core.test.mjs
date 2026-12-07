import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import "../extension/shared.js";
import {md5,signWbi,permittedBiliSubtitle,readBilibili,biliOfficialSummary,readYoutube} from "../extension/sources.js";
import {modelRequest,extractModelText} from "../extension/model.js";
const B=globalThis.Bindai;
const bv="BV1ab411c7dE";
const video=B.parseWatch("https://www.bilibili.com/video/"+bv+"?p=2");
const response=data=>new Response(JSON.stringify(data),{headers:{"content-type":"application/json"}});
test("identity binds each Bilibili part and YouTube video, not tracking parameters",()=>{
  assert.equal(video.key,"b:"+bv+":2");
  assert.equal(B.parseWatch(video.url+"&spm_id_from=10.2").key,video.key);
  assert.notEqual(B.parseWatch("https://www.bilibili.com/video/"+bv).key,video.key);
  assert.equal(B.parseWatch("https://www.youtube.com/watch?v=H14bBuluwB8&list=PLfoo&t=25").key,"y:H14bBuluwB8");
  for(const url of ["https://www.bilibili.com.evil.example/video/"+bv,"https://www.bilibili.com/video/"+bv+"?p=-1",
    "https://www.bilibili.com/video/"+bv+"/wrong","https://www.youtube.com/watch?v=bad","http://www.youtube.com/watch?v=H14bBuluwB8"])assert.equal(B.parseWatch(url),null);
});
test("timestamped and plain imported captions preserve their actual timings",()=>{
  const srt="1\r\n00:00:03,600 --> 00:00:06,800\r\n<i>问题 &amp; 答案</i>\r\n\r\n2\r\n00:01:05,250 --> 00:01:10,100\r\n接下来的例子。";
  const c=B.importedCues(srt);
  assert.deepEqual(c.map(v=>[v.time,v.text]),[[3.6,"问题 & 答案"],[65.25,"接下来的例子。"]]);
  assert.equal(B.importedCues("WEBVTT\n\n00:12.250 --> 00:16.100 align:start\n带时间的字幕。")[0].time,12.25);
  assert.equal(B.importedCues("[01:02] 口播原话。")[0].time,62);
  assert.equal(B.importedCues("纯文本，没有时间点。")[0].time,null);
  assert.equal(B.timeLabel(3723.4),"01:02:03");
});
test("AI output only links time points with evidence, including time zero",()=>{
  const cues=[{time:0,text:"开场。"},{time:14.3,text:"实验结果。"}];
  const r=B.parseModelOutput(JSON.stringify({summary:"结果",keyPoints:["确认了结果"],chapters:[
    {title:"实验",summary:"实验结果",time:"00:16"},{title:"开场",summary:"开场",time:"00:00"},{title:"超界",summary:"不可定位",time:"01:20"}
  ]}),cues);
  assert.deepEqual(r.chapters.map(c=>c.time),[14.3,0,null]);
  assert.throws(()=>B.parseModelOutput("没有结构",cues),e=>e.code==="bad_model");
  const local=B.excerptSummary(cues);
  assert.equal(local.chapters[0].time,0);
  assert.match(local.summary,/实验结果/);
});
test("chapter preview and long inputs do not invent or drop text",()=>{
  const lines=["第一句","长内容".repeat(9999),"最后一句"];
  const packs=B.batchLines(lines,1000);
  assert.equal(packs.join("").replace(/\n/g,""),lines.join(""));
  assert.ok(packs.every(p=>p.length<=1000));
  assert.throws(()=>B.normalizeCues([{text:"字".repeat(B.LIMIT+1)}]),e=>e.code==="too_long");
});
test("WBI signing and Bilibili caption host validation",()=>{
  for(const x of ["","abc","绊代酱","s".repeat(90)])assert.equal(md5(x),createHash("md5").update(x).digest("hex"));
  const q=signWbi({z:"we!i",a:1},"7cd084941338484aae1ad9425b84077c","4932caff0ff746eab6f01bf08b70ac45",1702204169);
  assert.match(q,/^a=1&wts=1702204169&z=wei&w_rid=[a-f0-9]{32}$/);
  assert.equal(permittedBiliSubtitle("//aisubtitle.hdslb.com/x"),"https://aisubtitle.hdslb.com/x");
  assert.equal(permittedBiliSubtitle("https://hdslb.com.evil.test/x"),null);
  assert.equal(permittedBiliSubtitle("https://a@aisubtitle.hdslb.com/x"),null);
});
test("Bilibili uses selected CID and separates page cookies from subtitle CDN",async()=>{
  const request=[];
  const fetcher=async (u,o)=>{
    const url=new URL(u);request.push([url,o.credentials]);
    if(url.pathname.endsWith("/view"))return response({code:0,data:{bvid:bv,aid:90,cid:901,title:"双分 P",owner:{mid:5},pages:[{page:1,cid:901},{page:2,cid:902,duration:100,part:"第二集"}]}});
    if(url.pathname.endsWith("/v2"))return response({code:0,data:{aid:90,cid:902,bvid:bv,subtitle:{subtitles:[
      {lan:"en",subtitle_url:"//aisubtitle.hdslb.com/en"},
      {lan:"zh-CN",subtitle_url:"//aisubtitle.hdslb.com/zh"}
    ]}}});
    if(url.pathname==="/zh")return response({body:[{from:28.25,to:29.5,content:"第二集字幕"}]});
    throw new Error("Unexpected request "+url.pathname);
  };
  const r=await readBilibili(video,{},null,fetcher);
  assert.equal(r.video.cid,902);assert.equal(r.video.upMid,5);
  assert.equal(request[1][0].searchParams.get("cid"),"902");
  assert.equal(request[1][1],"include");
  assert.equal(request[2][1],"omit");
  assert.deepEqual(r.cues,[{time:28.25,end:29.5,text:"第二集字幕"}]);
});
test("Bilibili restriction and missing captions are surfaced, no guesses",async()=>{
  const meta=()=>response({code:0,data:{aid:90,cid:902,bvid:bv,pages:[{page:2,cid:902}]}});
  const r=await readBilibili(video,{aid:90,cid:902},null,async u=>u.includes("/view?")?meta():response({code:-352}));
  assert.equal(r.reason.code,"rate_limit");
  assert.deepEqual(r.cues,[]);
  const m=await readBilibili(video,{aid:90,cid:902},null,async u=>u.includes("/view?")?meta():response({code:0,data:{subtitle:{subtitles:[]},need_login_subtitle:true}}));
  assert.match(m.reason.message,/登录/);
});
test("official Bilibili summary preserves provenance and valid chapter times",async()=>{
  const r=await biliOfficialSummary({...video,bvid:bv,cid:902,aid:90,upMid:5,duration:100},null,async u=>{
    const url=new URL(u);
    if(url.pathname.endsWith("/nav"))return response({code:-101,data:{wbi_img:{
      img_url:"https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png",
      sub_url:"https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png"
    }}});
    assert.equal(url.searchParams.get("up_mid"),"5");
    assert.ok(url.searchParams.get("w_rid"));
    return response({code:0,data:{model_result:{summary:"官方摘要",outline:[
      {title:"有效",timestamp:24,part_outline:[{content:"重点"}]},
      {title:"过期",timestamp:234,part_outline:[{content:"越界不链接"}]}
    ]}}});
  });
  assert.equal(r.summary,"官方摘要");assert.deepEqual(r.chapters.map(ch=>ch.time),[24,null]);
});
test("YouTube does not accept a previous video and exposes no-caption state",()=>{
  const y=B.parseWatch("https://www.youtube.com/watch?v=H14bBuluwB8");
  assert.throws(()=>readYoutube(y,{changed:true}),e=>e.code==="changed");
  assert.equal(readYoutube(y,{rows:[],hasTrack:true}).reason.code,"no_captions");
  const ready=readYoutube(y,{title:"标题 - YouTube",rows:[{time:2.04,text:"Text"}],label:"YouTube 字幕记录"});
  assert.equal(ready.cues[0].time,2.04);
});
test("model endpoint and key shape stay provider-specific",()=>{
  const a=modelRequest({baseUrl:"https://api.deepseek.com",model:"test",protocol:"chat",apiKey:"fixture"},"system","data");
  assert.equal(a.url,"https://api.deepseek.com/chat/completions");
  assert.equal(a.headers.authorization,"Bearer fixture");assert.equal(a.body.thinking.type,"disabled");
  const b=modelRequest({baseUrl:"https://api.example.test/v1",model:"test",protocol:"responses",apiKey:"fixture"},"system","data");
  assert.equal(b.body.store,false);
  const c=modelRequest({baseUrl:"https://api.anthropic.com/v1",model:"test",protocol:"anthropic",apiKey:"fixture"},"system","data");
  assert.equal(c.headers["x-api-key"],"fixture");assert.equal(c.headers.authorization,undefined);
  assert.throws(()=>B.hostConfig("http://other.test:8000"),e=>e.code==="settings");
  assert.equal(B.hostConfig("http://127.0.0.1:11434/v1/").originPattern,"http://127.0.0.1/*");
  assert.throws(()=>extractModelText({status:"incomplete"},"responses"),e=>e.code==="output_limit");
});

test("encrypted mobile settings decode locally and preserve the selected provider",async()=>{
  const {decodeMobileConfig,mapMobileSettings}=await import("../extension/mobile-import.js");
  const enc=new TextEncoder(), code="0123456789abcdef01234567", salt=new Uint8Array(16),iv=new Uint8Array(12);
  const secret=await crypto.subtle.importKey("raw",enc.encode(code),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:210000},secret,{name:"AES-GCM",length:256},false,["encrypt"]);
  const payload={provider:{protocol:"deepseek",baseUrl:"https://api.deepseek.com",model:"fixture-model",apiKey:"fixture",sendReasoning:true},
    asr:{provider:"dashscope",baseUrl:"https://dashscope.aliyuncs.com/api/v1",model:"paraformer-v2",enabled:true,apiKey:"test-asr"},
    effort:"low",maxOutputTokens:8192,web:{"mobile-theme":"dark"}};
  const data=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode("bindai-edge-migration:v1")},key,enc.encode(JSON.stringify(payload)));
  const b64=v=>Buffer.from(v).toString("base64");
  const envelope=JSON.stringify({version:1,salt:b64(salt),iv:b64(iv),data:b64(data)});
  const mapped=mapMobileSettings(await decodeMobileConfig(envelope,code));
  assert.equal(mapped.protocol,"chat");assert.equal(mapped.model,"fixture-model");
  assert.equal(mapped.asrProvider,"dashscope");assert.equal(mapped.asrEnabled,true);assert.equal(mapped.theme,"dark");
  assert.equal(modelRequest(mapped,"","").body.reasoning_effort,"low");
  assert.equal(modelRequest(mapped,"","").body.max_tokens,8192);
  assert.ok(!Object.hasOwn(mapped,"cookies"));
  await assert.rejects(decodeMobileConfig(envelope,"0123456789abcdef01234568"),e=>e.code==="import");
});

test("DashScope transfer sends service authorization only to the API and keeps timestamps",async()=>{
  const {dashscopeTranscribe}=await import("../extension/dashscope-asr.js");
  const calls=[];
  const response=x=>new Response(JSON.stringify(x));
  const f=async (address,init)=>{
    const u=new URL(address);
    calls.push(u.pathname);
    if(u.hostname==="dashscope.aliyuncs.com")assert.equal(init.headers.authorization,"Bearer test");
    else assert.equal(init.headers,undefined);
    assert.equal(init.credentials,"omit");assert.equal(init.redirect,"error");
    if(u.pathname.endsWith("/uploads"))return response({data:{upload_host:"https://bucket.oss-cn-beijing.aliyuncs.com",upload_dir:"tmp/x",oss_access_key_id:"fixture",policy:"policy",signature:"sig"}});
    if(u.hostname==="bucket.oss-cn-beijing.aliyuncs.com"){assert.ok(init.body.get("file"));return new Response(null,{status:204});}
    if(u.pathname.endsWith("/transcription")){assert.equal(init.headers["X-DashScope-Async"],"enable");return response({output:{task_id:"fixture-id"}});}
    if(u.pathname.endsWith("/tasks/fixture-id"))return response({output:{task_status:"SUCCEEDED",results:[{subtask_status:"SUCCEEDED",transcription_url:"https://results.oss-cn-beijing.aliyuncs.com/output"}]}});
    if(u.pathname==="/output")return response({transcripts:[{channel_id:0,sentences:[{begin_time:4200,end_time:6400,text:"转写原文。"}]}]});
    throw Error("unexpected route");
  };
  const config={asrBaseUrl:"https://dashscope.aliyuncs.com/api/v1",asrKey:"test",asrModel:"paraformer-v2"};
  const file=new File(["example"],"test.wav");
  const rows=await dashscopeTranscribe(file,config,null,()=>{},f);
  assert.deepEqual(rows,[{time:4.2,end:6.4,text:"转写原文。"}]);assert.equal(calls.length,5);
  await assert.rejects(dashscopeTranscribe(file,config,null,()=>{},async()=>response({data:{upload_host:"https://oss-cn-beijing.aliyuncs.com.evil.test",upload_dir:"tmp",oss_access_key_id:"fixture",policy:"policy",signature:"sig"}})),e=>e.code==="asr");
});


test("Bilibili empty WBI captions never fall through to unrelated legacy trial captions",async()=>{
 const calls=[];
 const r=await readBilibili(video,{aid:999,cid:888,title:"stale page"},null,async u=>{
  const url=new URL(u);calls.push(url.pathname);
  if(url.pathname.endsWith("/view"))return response({code:0,data:{aid:90,bvid:bv,cid:901,pages:[{page:2,cid:902}]}});
  if(url.pathname==="/x/player/wbi/v2"){
   assert.equal(url.searchParams.get("cid"),"902");
   return response({code:0,data:{aid:90,cid:902,bvid:bv,subtitle:{subtitles:[]}}});
  }
  throw Error("Legacy captions must not be requested after authoritative empty result");
 });
 assert.equal(r.video.cid,902);assert.equal(r.reason.code,"no_captions");assert.deepEqual(r.cues,[]);
 assert.deepEqual(calls,["/x/web-interface/view","/x/player/wbi/v2"]);
});
test("Bilibili refuses captions for another part and never reads their body",async()=>{
 let subtitles=0;
 const r=await readBilibili(video,{},null,async u=>{
  const url=new URL(u);
  if(url.pathname.endsWith("/view"))return response({code:0,data:{aid:90,bvid:bv,cid:901,pages:[{page:2,cid:902}]}});
  if(url.pathname.endsWith("/nav"))return response({data:{wbi_img:{}}});
  if(url.pathname.endsWith("/v2"))return response({code:0,data:{aid:90,cid:901,bvid:bv,subtitle:{subtitles:[{lan:"zh-CN",subtitle_url:"https://aisubtitle.hdslb.com/wrong"}]}}});
  subtitles++;throw Error("Wrong caption body must never be read");
 });
 assert.equal(r.reason.code,"identity");assert.equal(subtitles,0);assert.deepEqual(r.cues,[]);
});
test("Bilibili locked captions are not used as real video text",async()=>{
 let bodies=0;
 const r=await readBilibili(video,{},null,async u=>{
  if(u.includes("/view?"))return response({code:0,data:{aid:90,bvid:bv,pages:[{page:2,cid:902}]}});
  if(u.includes("/v2?"))return response({code:0,data:{aid:90,cid:902,bvid:bv,subtitle:{subtitles:[{lan:"ai-zh",is_lock:true,subtitle_url:"https://aisubtitle.hdslb.com/trial"}]}}});
  bodies++;throw Error("Locked caption body must not be read");
 });
 assert.equal(r.reason.code,"no_captions");assert.equal(bodies,0);
});
