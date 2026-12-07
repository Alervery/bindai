import {geminiModel,isGeminiBase} from "./gemini-api.js";

export function summaryOutputBudget(settings, effort, thinkingRetry=false){
  if(Number.isSafeInteger(settings.maxOutputTokens)&&settings.maxOutputTokens>0)return settings.maxOutputTokens;
  const gemini=isGeminiBase(settings.baseUrl)&&geminiModel(settings.model);
  if(gemini?.outputLimit)return gemini.outputLimit;
  const deep=settings.protocol==="deepseek"||/^https:\/\/api\.deepseek\.com(?:\/v1)?\/?$/.test(settings.baseUrl||"");
  return deep&&(thinkingRetry||(settings.sendReasoning&&effort!=="none"))?65536:8192;
}
export function modelTimeoutMs(config){
  return config.sendReasoning&&config.effort!=="none"?300000:110000;
}
