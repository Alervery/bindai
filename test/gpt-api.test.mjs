import test from "node:test";
import assert from "node:assert/strict";
import {gptEfforts,GPT_API_MODELS,archiveProfiles} from "../extension/gpt-api.js";
import {modelRequest} from "../extension/model.js";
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
