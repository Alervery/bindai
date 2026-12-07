import test from "node:test";
import assert from "node:assert/strict";
import {downloadBiliAudio} from "../extension/bili-audio.js";
import {biliMediaRule} from "../extension/bili-media.js";
const json=value=>new Response(JSON.stringify(value),{headers:{"content-type":"application/json"}});
const ctx={tab:{id:1},video:{id:"BV1ab411c7dE",part:2}};
const video={aid:770,cid:102};
const audio=new Uint8Array([0,0,0,12,102,116,121,112,77,52,65,32]);
test("Bilibili referrer policy is scoped to this extension and existing CDN hosts, without copying cookies",()=>{
 const rule=biliMediaRule("fixture-extension");
 assert.deepEqual(rule.condition.initiatorDomains,["fixture-extension"]);
 assert.deepEqual(rule.condition.requestDomains,["bilivideo.com","bilivideo.cn","hdslb.com"]);
 assert.deepEqual(rule.condition.resourceTypes,["xmlhttprequest"]);
 assert.deepEqual(rule.action.requestHeaders,[{header:"referer",operation:"set",value:"https://www.bilibili.com/"}]);
});
test("audio download prepares the policy before fetching CDN and tries the returned backup after403",async()=>{
 let prepared=false;const requests=[];
 const fetcher=async(url,options)=>{
  const u=new URL(url);requests.push(u.hostname);
  if(u.hostname==="api.bilibili.com"){
   assert.equal(u.searchParams.get("cid"),"102");assert.equal(options.credentials,"include");
   return json({code:0,data:{dash:{audio:[{baseUrl:"https://first.bilivideo.com/a.m4s",backupUrl:["https://backup.bilivideo.com/a.m4s"]}]}}});
  }
  assert.equal(prepared,true);assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");
  if(u.hostname==="first.bilivideo.com")return new Response("blocked",{status:403});
  return new Response(audio,{headers:{"content-type":"audio/mp4","content-length":String(audio.length)}});
 };
 const file=await downloadBiliAudio(ctx,video,new AbortController().signal,null,fetcher,async()=>{prepared=true;});
 assert.equal(file.name,"bilibili-102.m4a");assert.equal(file.size,audio.length);
 assert.deepEqual(requests,["api.bilibili.com","first.bilivideo.com","backup.bilivideo.com"]);
});
test("403, advertised oversize and cancellation preserve the specific cause without sending audio onward",async()=>{
 const play=()=>json({code:0,data:{dash:{audio:[{baseUrl:"https://cdn.bilivideo.com/a.m4s"}]}}});
 for(const [response,message] of [
  [()=>new Response("denied",{status:403}),/403/],
  [()=>new Response(audio,{headers:{"content-length":"25000001"}}),/25 MB/]
 ]){
  await assert.rejects(downloadBiliAudio(ctx,video,new AbortController().signal,null,async u=>u.includes("api.bilibili.com")?play():response(),async()=>{}),message);
 }
 const control=new AbortController();let cdn=0;
 await assert.rejects(downloadBiliAudio(ctx,video,control.signal,null,async u=>{if(!u.includes("api.bilibili.com"))cdn++;return play();},async()=>control.abort()),/abort/i);
 assert.equal(cdn,0);
});
