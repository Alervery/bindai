import {geminiModel,isGeminiBase,isRetiredGemini} from "./gemini-api.js";

function httpsEndpoint(base) {
  try {
    const url=new URL(base);
    return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&!url.search&&!url.hash?url:null;
  } catch {return null;}
}
export function isOfficialDeepSeek(profile) {
  const url=httpsEndpoint(profile.baseUrl);
  return ["deepseek","chat"].includes(profile.protocol)&&url?.hostname==="api.deepseek.com"&&
    /^(?:\/v1)?\/*$/.test(url.pathname);
}
export function summaryAccount(profile) {
  if(profile.protocol==="codex")return {title:"本机 Codex 用量",
    hint:"使用电脑上的 Codex 登录。用量由登录账号决定，不是 API 充值余额；请在 Codex 中查看。"};
  const host=httpsEndpoint(profile.baseUrl)?.hostname;
  if(isOfficialDeepSeek(profile))return {title:"DeepSeek 可用余额",balance:"deepseek"};
  if(host==="generativelanguage.googleapis.com")return {title:"Gemini 用量与账单",href:"https://aistudio.google.com/usage",
    link:"打开 Google AI Studio",hint:"普通 Gemini API 密钥不能读取账单余额。请到 AI Studio 选择此密钥对应的项目，查看用量、限额和账单。"};
  if(host==="api.openai.com")return {title:"OpenAI 用量与账单",href:"https://platform.openai.com/settings/organization/billing/overview",
    link:"打开 OpenAI 账单",hint:"普通推理密钥不能读取组织余额。请登录此密钥所属的 OpenAI 组织查看。"};
  if(host==="api.anthropic.com")return {title:"Claude 用量与账单",href:"https://platform.claude.com/cost",
    link:"打开 Claude 控制台",hint:"用量和成本接口需要管理权限。请登录此密钥所属的 Claude 组织查看账单。"};
  return {title:host?"接口用量 · "+host:"接口用量",hint:"自定义接口没有通用余额查询。请到实际服务商的控制台查看。"};
}
export function summaryModelLabel(profile) {
  if(profile.protocol==="codex")return "本机 Codex · "+profile.model;
  if(isRetiredGemini(profile.baseUrl,profile.model))return "Gemini 3.8 Flash（已移除）";
  const host=httpsEndpoint(profile.baseUrl)?.hostname;
  const name=isGeminiBase(profile.baseUrl)?"Gemini":
    ({"api.deepseek.com":"DeepSeek","api.openai.com":"OpenAI","api.anthropic.com":"Claude"}[host]||host);
  return (name?name+" API":"API")+" · "+(isGeminiBase(profile.baseUrl)?geminiModel(profile.model)?.label||profile.model:profile.model);
}
export const ALIYUN_QUOTA_URL="https://bailian.console.aliyun.com/cn-beijing/costing-balance/free-quota?model=paraformer-v2";
export const ALIYUN_FUNDS_URL="https://usercenter2.aliyun.com/";
export function isBeijingParaformer(profile) {
  const host=httpsEndpoint(profile.baseUrl)?.hostname;
  return profile.provider==="dashscope"&&profile.model==="paraformer-v2"&&
    (host==="dashscope.aliyuncs.com"||host?.endsWith(".cn-beijing.maas.aliyuncs.com"));
}
export function parseDeepSeekBalance(result,checkedAt) {
  if(typeof result?.is_available!=="boolean"||!Array.isArray(result.balance_infos)||
      !result.balance_infos.length||result.balance_infos.length>4)throw new Error("DeepSeek 未返回有效余额。");
  function amount(value) {
    if(typeof value!=="string"||!/^\d{1,24}(?:\.\d{1,12})?$/.test(value))throw new Error("DeepSeek 返回的余额格式不正确。");
    return value;
  }
  const rows=result.balance_infos.map(b=>{
    if(!["CNY","USD"].includes(b?.currency))throw new Error("DeepSeek 返回了未知币种。");
    return {currency:b.currency,total:amount(b.total_balance),granted:amount(b.granted_balance),paid:amount(b.topped_up_balance)};
  });
  return {checkedAt,available:result.is_available,rows,source:"deepseek-api"};
}
