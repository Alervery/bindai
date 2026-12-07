import assert from "node:assert/strict";
import test from "node:test";
import {isOfficialDeepSeek,parseDeepSeekBalance,summaryAccount,isBeijingParaformer} from "../extension/provider-account.js";
import {GEMINI_API_BASE} from "../extension/gemini-api.js";

test("provider billing follows the active authenticated endpoint, not the label or model",()=>{
  const summary=(baseUrl,protocol="chat",model="deepseek-flash")=>summaryAccount({baseUrl,protocol,model});
  assert.equal(summary("https://api.deepseek.com/v1/").balance,"deepseek");
  assert.equal(summary("https://proxy.example/v1","deepseek").balance,undefined);
  assert.equal(summary(GEMINI_API_BASE).title,"Gemini 用量与账单");
  assert.match(summary(GEMINI_API_BASE).href,/^https:\/\/aistudio\.google\.com\//);
  assert.equal(summary("https://api.openai.com/v1","responses").title,"OpenAI 用量与账单");
  assert.equal(summary("https://api.anthropic.com/v1","anthropic").title,"Claude 用量与账单");
  assert.equal(summary("http://127.0.0.1:48795","codex").title,"本机 Codex 用量");
  for(const addr of ["https://api.deepseek.com.evil.example","https://foo@api.deepseek.com",
    "http://api.deepseek.com","https://api.deepseek.com:444/","https://api.deepseek.com/v2","https://api.deepseek.com/?k=fixture"])
    assert.equal(!!isOfficialDeepSeek({baseUrl:addr,protocol:"deepseek"}),false,addr);
});

test("official balance parsing keeps decimal values and rejects malformed records without inventing a zero",()=>{
  const balance={is_available:true,balance_infos:[{currency:"CNY",total_balance:"19.30",granted_balance:"0.02",topped_up_balance:"19.28"}]};
  assert.deepEqual(parseDeepSeekBalance(balance,42),{available:true,checkedAt:42,source:"deepseek-api",
    rows:[{currency:"CNY",total:"19.30",granted:"0.02",paid:"19.28"}]});
  assert.throws(()=>parseDeepSeekBalance({...balance,balance_infos:[]},42),/有效余额/);
  balance.balance_infos[0].total_balance="bogus";
  assert.throws(()=>parseDeepSeekBalance(balance,42),/格式/);
});

test("the Ali quota applies to the Beijing model and official hostname only",()=>{
  const quota=baseUrl=>!!isBeijingParaformer({provider:"dashscope",model:"paraformer-v2",baseUrl});
  assert.equal(quota("https://dashscope.aliyuncs.com/api/v1"),true);
  assert.equal(quota("https://fixture.cn-beijing.maas.aliyuncs.com/api/v1"),true);
  assert.equal(quota("https://dashscope-intl.aliyuncs.com/api/v1"),false);
  assert.equal(quota("https://bailian.example/dashscope.aliyuncs.com"),false);
});
