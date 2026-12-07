import test from "node:test";
import assert from "node:assert/strict";
import {summaryOutputBudget,modelTimeoutMs} from "../extension/model-budget.js";
import {infer} from "../extension/model.js";
test("DeepSeek thinking receives its full default budget on the first attempt while explicit limits win",()=>{
 const normal={protocol:"deepseek",baseUrl:"https://api.deepseek.com",sendReasoning:false};
 const thinking={...normal,sendReasoning:true};
 assert.equal(summaryOutputBudget(normal,"none"),8192);
 assert.equal(summaryOutputBudget(normal,"none",true),65536);
 assert.equal(summaryOutputBudget(thinking,"high"),65536);
 assert.equal(summaryOutputBudget({...thinking,maxOutputTokens:12000},"high"),12000);
 assert.equal(summaryOutputBudget({...thinking,maxOutputTokens:0},"high"),65536);
 assert.equal(modelTimeoutMs({...thinking,effort:"high"}),300000);
 assert.equal(modelTimeoutMs({...normal,effort:"none"}),110000);
});
test("native DOM timeout code23 becomes a clear model_timeout error",async()=>{
 const fetchBefore=globalThis.fetch,chromeBefore=globalThis.chrome,timeoutBefore=AbortSignal.timeout;
 const timeout=new DOMException("signal timed out","TimeoutError");assert.equal(timeout.code,23);
 let deadline;
 try{
  globalThis.chrome={permissions:{contains:async()=>true}};
  AbortSignal.timeout=ms=>{deadline=ms;return AbortSignal.abort(timeout);};
  globalThis.fetch=async()=>{throw timeout;};
  await assert.rejects(infer({protocol:"chat",baseUrl:"https://api.deepseek.com",model:"deepseek-flash",
   apiKey:"fixture-only",sendReasoning:true,effort:"high"},"system","fixture"),e=>e.code==="model_timeout"&&/超时/.test(e.message));
  assert.equal(deadline,300000);
 }finally{globalThis.fetch=fetchBefore;globalThis.chrome=chromeBefore;AbortSignal.timeout=timeoutBefore;}
});
