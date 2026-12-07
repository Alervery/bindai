import assert from "node:assert/strict";
import test from "node:test";
import {GEMINI_API_BASE,GEMINI_API_MODELS} from "../extension/gemini-api.js";
import {saveGeminiProfile,savedApiChoices,selectModelRoute,validatedProvider} from "../extension/model-routes.js";
import {modelRequest,streamText} from "../extension/model.js";
import {summaryOutputBudget} from "../extension/model-budget.js";

const flash="gemini-3.8-flash",carbon="gemini-4-carbon",hydrogen="gemini-4-hydrogen",neon="gemini-4-neon";
const decision="gemini-decision-1";
const google={baseUrl:GEMINI_API_BASE,protocol:"chat",model:carbon,apiKey:"google-test-fixture",sendReasoning:true,effort:"medium"};
const deep={baseUrl:"https://api.deepseek.com",protocol:"chat",model:"deepseek-flash",apiKey:"deep-test",effort:"high",sendReasoning:true};
const codex={protocol:"codex",baseUrl:"http://127.0.0.1:48795",model:"gpt-6.1-sol",effort:"low",directProvider:deep,asrKey:"keep-asr"};

test("no retired Gemini preset, exact thinking levels, and no Decision 1 generation",()=>{
  assert.deepEqual(GEMINI_API_MODELS.map(m=>m.id),[carbon,hydrogen,neon,decision]);
  for(const m of GEMINI_API_MODELS){
    if(m.id===decision){
      assert.equal(m.efforts.length,0);
      assert.throws(()=>modelRequest({...google,model:m.id},"",""),/不支持总结/);
      continue;
    }
    assert.deepEqual(m.efforts,["low","medium","high",...([hydrogen,neon].includes(m.id)?["xhigh"]:[])]);
    for(const effort of m.efforts){
      const req=modelRequest({...google,model:"models/"+m.id,effort},"system","prompt",true);
      assert.equal(req.url,GEMINI_API_BASE+"/chat/completions");
      assert.equal(req.headers.authorization,"Bearer google-test-fixture");
      assert.equal(req.body.model,m.id);
      assert.equal(req.body.reasoning_effort,effort);
      assert.equal(req.body.stream,true);
    }
    assert.throws(()=>modelRequest({...google,model:m.id,effort:"none"},"",""),/不支持这个思考档位/);
  }
});

test("saving Google as a standby does not change Codex, another API or ASR",()=>{
  const saved=saveGeminiProfile(codex,{model:carbon,effort:"low",apiKey:"google-test-fixture"});
  assert.equal(saved.protocol,"codex");
  assert.equal(saved.model,"gpt-6.1-sol");
  assert.equal(saved.effort,"low");
  assert.equal(saved.asrKey,"keep-asr");
  assert.deepEqual(saved.directProvider,deep);
  const googleChoices=savedApiChoices(saved).filter(p=>p.baseUrl===GEMINI_API_BASE);
  assert.deepEqual(googleChoices.map(p=>[p.model,!!p.disabled]),[[carbon,false],[hydrogen,false],[neon,false],[decision,true]]);
  assert.throws(()=>selectModelRoute(saved,{kind:"api",baseUrl:GEMINI_API_BASE,model:decision}),/不支持总结/);
  assert.throws(()=>selectModelRoute(saved,{kind:"api",baseUrl:GEMINI_API_BASE,model:"not-in-preset"}),/未配置/);
  const active=selectModelRoute(saved,{kind:"api",baseUrl:GEMINI_API_BASE,model:neon});
  assert.equal(active.model,neon);
  assert.equal(active.apiKey,"google-test-fixture");
  assert.equal(active.sendReasoning,true);
  const next=saveGeminiProfile(active,{model:neon,effort:"xhigh",apiKey:""});
  const lower=selectModelRoute(next,{kind:"api",baseUrl:GEMINI_API_BASE,model:carbon});
  assert.equal(lower.model,carbon);
  assert.equal(lower.effort,"medium");
  assert.equal(next.providerProfiles.filter(x=>x.baseUrl===GEMINI_API_BASE).length,1);
  const restored=selectModelRoute(lower,{kind:"codex"});
  assert.equal(restored.model,"gpt-6.1-sol");
  assert.equal(restored.effort,"low");
});

test("a retired active profile keeps its key for explicit switch, never sends retirement requests",()=>{
  const old={...google,model:"models/"+flash,maxOutputTokens:60000};
  assert.throws(()=>modelRequest(old,"system","input"),/已移出总结模型/);
  assert.throws(()=>selectModelRoute(old,{kind:"api",baseUrl:GEMINI_API_BASE,model:old.model}),/已移出总结模型/);
  assert.deepEqual(savedApiChoices(old).map(p=>p.model),[carbon,hydrogen,neon,decision]);
  const next=selectModelRoute(old,{kind:"api",baseUrl:GEMINI_API_BASE,model:carbon});
  assert.equal(next.apiKey,old.apiKey);
  assert.equal(next.maxOutputTokens,32768);
  assert.equal(old.model,"models/"+flash);
});

test("Gemini limits reflect Google caps, and disabling thinking uses a supported default",()=>{
  assert.equal(summaryOutputBudget({...google,model:carbon},"high"),32768);
  assert.equal(summaryOutputBudget({...google,model:neon},"xhigh"),65536);
  assert.equal(summaryOutputBudget({...google,model:neon,maxOutputTokens:12345},"xhigh"),12345);
  assert.throws(()=>validatedProvider({...google,model:carbon,maxOutputTokens:65536}),/32768/);
  assert.equal(validatedProvider({...google,sendReasoning:false,effort:"none"}).effort,"medium");
  assert.throws(()=>validatedProvider({...google,protocol:"responses"}),/Chat Completions/);
});

test("only answer deltas, not Gemini thought summaries, become video summary text",async()=>{
  const response=new Response(
    'data: {"choices":[{"delta":{"reasoning_content":"hidden reasoning"}}]}\n\n'+
    'data: {"choices":[{"delta":{"content":"总结"}}]}\n\n'+
    'data: [DONE]\n\n',{headers:{"content-type":"text/event-stream"}});
  const chunks=[];
  assert.equal(await streamText(response,"chat",x=>chunks.push(x)),"总结");
  assert.deepEqual(chunks,["总结"]);
});
