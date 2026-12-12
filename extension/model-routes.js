import "./shared.js";
import {archiveProfiles,modelProfile,gptServiceTier} from "./gpt-api.js";
import {DEFAULT_CODEX_MODEL} from "./codex-defaults.js";
import {CODEX_BASE} from "./codex-local.js";
import {GEMINI_API_BASE,GEMINI_API_MODELS,GEMINI_DECISION_HINT,RETIRED_GEMINI_HINT,geminiModel,isGeminiBase,isRetiredGemini} from "./gemini-api.js";

const B=globalThis.Bindai;
const efforts=new Set(["none","low","medium","high","xhigh","max"]);
const apiProtocols=new Set(["chat","deepseek","responses","anthropic"]);

export function savedApiRoutes(config){
  const routes=new Map();
  for(const profile of [config.protocol==="codex"?config.directProvider:config,...(config.providerProfiles||[])]){
    if(!profile?.model||!apiProtocols.has(profile.protocol))continue;
    try{
      const {base}=B.hostConfig(profile.baseUrl);
      const local=["localhost","127.0.0.1"].includes(new URL(base).hostname);
      if(!profile.apiKey&&!local)continue;
      if(!routes.has(base))routes.set(base,{...modelProfile(profile),baseUrl:base});
    }catch{}
  }
  return [...routes.values()];
}

export function apiRouteLabel(profile){
  const host=new URL(profile.baseUrl).hostname;
  if(isGeminiBase(profile.baseUrl))return "Gemini API · "+(geminiModel(profile.model)?.label||profile.model);
  const provider={"api.deepseek.com":"DeepSeek","api.openai.com":"OpenAI","api.anthropic.com":"Claude"}[host]||host;
  return provider+" API · "+profile.model;
}

export function savedApiChoices(config){
  return savedApiRoutes(config).flatMap(profile=>{
    if(!isGeminiBase(profile.baseUrl))return [profile];
    const presets=GEMINI_API_MODELS.map(model=>({...profile,model:model.id,
      ...(model.efforts.length?{}:{disabled:true,reason:GEMINI_DECISION_HINT})}));
    return geminiModel(profile.model)||isRetiredGemini(profile.baseUrl,profile.model)?presets:[profile,...presets];
  });
}

// Google cannot disable thinking on these text models. Never silently
// replace an explicitly selected, unsupported effort with a different one.
export function validatedProvider(profile){
  if(!isGeminiBase(profile.baseUrl))return profile;
  if(isRetiredGemini(profile.baseUrl,profile.model))throw B.fail("settings",RETIRED_GEMINI_HINT);
  const model=geminiModel(profile.model);
  if(!model)return profile;
  if(!model.efforts.length)throw B.fail("settings",model.label+" "+GEMINI_DECISION_HINT+"。");
  if(profile.protocol!=="chat")throw B.fail("settings","此 Gemini API 需要使用 Chat Completions 协议。");
  const effort=profile.sendReasoning?profile.effort:model.defaultEffort;
  if(!model.efforts.includes(effort))throw B.fail("settings",model.label+" 不支持这个思考档位，请重新选择。");
  if(profile.maxOutputTokens>model.outputLimit)
    throw B.fail("settings",model.label+" 的输出额度上限为 "+model.outputLimit+"。");
  return {...profile,baseUrl:GEMINI_API_BASE,model:model.id,effort,sendReasoning:true};
}

export function saveGeminiProfile(config,{model,effort,apiKey}){
  const entry=geminiModel(model);
  if(!entry)throw B.fail("settings","请选择 Gemini API 预设中的模型。");
  const saved=savedApiRoutes(config).find(p=>isGeminiBase(p.baseUrl));
  const provided=B.trimText(apiKey,4096);
  if(/[\r\n]/.test(provided))throw B.fail("settings","Gemini API 密钥格式不正确。");
  const secret=provided||saved?.apiKey;
  if(!secret)throw B.fail("settings","请填写 Google Gemini API 密钥。");
  const profile=validatedProvider({baseUrl:GEMINI_API_BASE,protocol:"chat",model:entry.id,
    apiKey:secret,effort,sendReasoning:true,maxOutputTokens:Math.min(saved?.maxOutputTokens||0,entry.outputLimit||0)});
  const next={...config,providerProfiles:archiveProfiles(config,profile)};
  // Adding a standby profile keeps the current selection; editing the active
  // Google profile keeps both the current and archived Google key consistent.
  if(isGeminiBase(config.baseUrl)&&config.protocol!=="codex")Object.assign(next,profile,{directProvider:profile});
  return next;
}

function codexPreference(config){
  const saved=config.protocol==="codex"?config:config.codexPreference;
  return {
    model:saved?.model||DEFAULT_CODEX_MODEL,
    effort:efforts.has(saved?.effort)?saved.effort:"low",
  };
}

export function selectModelRoute(config,{kind,baseUrl,model}){
  const codex=codexPreference(config);
  if(kind==="codex"){
    if(config.protocol==="codex"&&config.engine!=="local")return config;
    const direct=config.protocol==="codex"?config.directProvider:modelProfile(config);
    return {...config,...codex,protocol:"codex",baseUrl:CODEX_BASE,
      apiKey:"",maxOutputTokens:0,sendReasoning:true,engine:"auto",
      directProvider:direct,codexPreference:codex};
  }
  if(kind!=="api")throw B.fail("settings","请选择一个总结模型。");
  const selected=savedApiRoutes(config).find(p=>p.baseUrl===baseUrl);
  if(!selected)throw B.fail("settings","这个 API 配置不可用，请先保存接口设置。");
  let profile={...selected,protocol:selected.protocol==="deepseek"?"chat":selected.protocol,
    apiKey:selected.apiKey||"",effort:selected.effort||"none",sendReasoning:!!selected.sendReasoning,
    maxOutputTokens:selected.maxOutputTokens||0};
  if(isGeminiBase(selected.baseUrl)&&model!==undefined){
    const entry=geminiModel(model);
    if(entry)profile={...profile,model:entry.id,effort:entry.efforts.includes(profile.effort)?profile.effort:entry.defaultEffort,
      sendReasoning:true,maxOutputTokens:Math.min(profile.maxOutputTokens,entry.outputLimit||0)};
    else if(model!==selected.model)throw B.fail("settings","这个 Gemini 模型未配置。");
  }
  profile=validatedProvider(profile);
  return {...config,...profile,gptServiceTier:gptServiceTier(profile),engine:"auto",directProvider:profile,codexPreference:codex,
    providerProfiles:archiveProfiles(config,profile)};
}
