import test from "node:test";
import assert from "node:assert/strict";
import {gptEfforts,GPT_API_MODELS,archiveProfiles} from "../extension/gpt-api.js";
import {modelRequest} from "../extension/model.js";
import {selectModelRoute} from "../extension/model-routes.js";
import {invokeCodex} from "../extension/codex-local.js";
test("GPT_API retains the four real IDs and sends every supported reasoning effort",()=>{
 for(const model of GPT_API_MODELS)for(const effort of gptEfforts(model))for(const protocol of ["responses","chat"]){
  const r=modelRequest({baseUrl:"https://api.openai.com/v1",model,protocol,apiKey:"fixture-secret",sendReasoning:true,effort},"system","Only OK");
  assert.equal(r.body.model,model);
  assert.equal(protocol==="responses"?r.body.reasoning.effort:r.body.reasoning_effort,effort);
  assert.ok(!JSON.stringify(r.body).includes("fixture-secret"));
 }
 for(const model of ["gpt-6.1-sol","gpt-6-astra"])
  assert.throws(()=>modelRequest({baseUrl:"https://api.openai.com/v1",model,protocol:"responses",apiKey:"fixture-secret",sendReasoning:true,effort:"none"},"","text"));
});
test("adding GPT_API archives the previous provider and retains a single profile per base",()=>{
 const old={baseUrl:"https://api.deepseek.com",protocol:"chat",model:"deepseek-flash",apiKey:"old",asrKey:"asr-secret",cloudToken:"private"};
 const gpt={baseUrl:"https://api.openai.com/v1",protocol:"responses",model:"gpt-6.1-sol",apiKey:"gpt",effort:"max"};
 const rows=archiveProfiles(old,gpt);
 assert.equal(rows.length,2);assert.equal(rows[0].model,old.model);
 assert.ok(rows.every(p=>!p.asrKey&&!p.cloudToken));
 const updated=archiveProfiles({...gpt,providerProfiles:rows},{...gpt,model:"gpt-6-luna",effort:"xhigh"});
 assert.equal(updated.length,2);assert.equal(updated.at(-1).model,"gpt-6-luna");assert.equal(old.model,"deepseek-flash");
});

test("GPT acceleration is opt-in, model-aware and independent of reasoning",()=>{
  const config={baseUrl:"https://api.openai.com/v1",protocol:"responses",model:"gpt-6.1-sol",
    apiKey:"fixture",effort:"max",sendReasoning:true};
  const body=changes=>modelRequest({...config,...changes},"s","u").body;
  for(const gptServiceTier of [undefined,"default","invalid",true])assert.ok(!("service_tier" in body({gptServiceTier})));
  for(const protocol of ["chat","responses"])for(const model of GPT_API_MODELS){
    const request=body({protocol,model,gptServiceTier:"priority"});
    assert.equal(request.service_tier,"priority");
    assert.equal(request.reasoning?.effort??request.reasoning_effort,"max");
  }
  for(const model of ["gpt-6.1-sol","gpt-6-astra","gpt-6.2-sol","gpt-6.2-astra"]){
    assert.equal(body({baseUrl:"https://compatible.example/v1",model,gptServiceTier:"ultrafast"}).service_tier,"ultrafast");
  }
  for(const changes of [{model:"gpt-6.1-terra"},{model:"gpt-6-luna"},{protocol:"chat"}])
    assert.ok(!("service_tier" in body({...changes,gptServiceTier:"ultrafast"})));
  for(const changes of [{model:"other"},{protocol:"anthropic"},{baseUrl:"https://api.deepseek.com",protocol:"chat"},
      {baseUrl:"https://generativelanguage.googleapis.com/v1beta/openai",protocol:"chat"}])
    assert.ok(!("service_tier" in body({...changes,gptServiceTier:"priority"})));
});

test("API speed survives a round trip through Codex and another provider",()=>{
  const gpt={baseUrl:"https://api.openai.com/v1",model:"gpt-6.1-sol",apiKey:"fixture",
    protocol:"responses",effort:"high",gptServiceTier:"ultrafast",codexFast:true};
  const other={baseUrl:"https://api.deepseek.com",protocol:"chat",model:"deepseek-flash",apiKey:"other"};
  const codex=selectModelRoute({...gpt,providerProfiles:[other]},{kind:"codex"});
  const deep=selectModelRoute(codex,{kind:"api",baseUrl:other.baseUrl});
  assert.equal(deep.gptServiceTier,"default");
  const restored=selectModelRoute(deep,{kind:"api",baseUrl:gpt.baseUrl});
  assert.equal(restored.gptServiceTier,"ultrafast");
  assert.equal(restored.effort,"high");
  assert.equal(selectModelRoute(restored,{kind:"codex"}).codexFast,true);
});

test("Codex Fast checks bridge and model capability before sending a prompt",async t=>{
  const config={model:"gpt-6.1-sol",effort:"low"};
  const originalChrome=globalThis.chrome;
  t.after(()=>{if(originalChrome===undefined)delete globalThis.chrome;else globalThis.chrome=originalChrome;});
  globalThis.chrome={permissions:{contains:async()=>true}};
  let fastSupported=false,supportsFast=true,reported;
  const requests=[];
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    if(url.endsWith("/models"))return Response.json({fastSupported,models:[{id:config.model,supportsFast}]});
    assert.ok(url.endsWith("/summarize"));
    requests.push(JSON.parse(options.body));
    const response={model:config.model,reasoning:{effort:config.effort},service_tier:reported};
    return new Response([{type:"response.output_text.delta",delta:"OK"},{type:"response.completed",response}]
      .map(event=>"data: "+JSON.stringify(event)+"\n").join(""));
  });
  const run=codexFast=>invokeCodex({...config,codexFast},"system","summary");
  assert.equal(await run(undefined),"OK");
  assert.equal(requests[0].fast,false);
  await assert.rejects(run(true),/不支持 Fast/);
  fastSupported=true;
  supportsFast=false;
  await assert.rejects(run(true),/不支持 Fast/);
  assert.equal(requests.length,1);
  supportsFast=true;
  reported="priority";
  assert.equal(await run(true),"OK");
  assert.equal(requests[1].fast,true);
  reported="default";
  await assert.rejects(run(true),/未确认/);
  assert.equal(await run(false),"OK");
  assert.equal(requests.at(-1).fast,false);
});
