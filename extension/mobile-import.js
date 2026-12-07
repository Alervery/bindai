import "./shared.js";
const B=globalThis.Bindai;
const enc=new TextEncoder();
const decoder=new TextDecoder("utf-8",{fatal:true});
const base64=value=>{
  if(typeof value!=="string"||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))throw B.fail("import","迁移文件格式无效。");
  return Uint8Array.from(atob(value),c=>c.charCodeAt(0));
};
export async function decodeMobileConfig(contents,code){
  code=String(code||"").trim().toLowerCase();
  if(!/^[0-9a-f]{24}$/.test(code))throw B.fail("import","请输入 24 位迁移码。");
  if(typeof contents!=="string"||contents.length>76000)throw B.fail("import","迁移文件大小不正确。");
  let packed;
  try{packed=JSON.parse(contents);}catch{throw B.fail("import","无法读取迁移文件。");}
  if(packed?.version!==1)throw B.fail("import","不支持此迁移文件版本。");
  const salt=base64(packed.salt), iv=base64(packed.iv), data=base64(packed.data);
  if(salt.length!==16||iv.length!==12||data.length<32||data.length>50000)throw B.fail("import","迁移文件格式无效。");
  const secret=await crypto.subtle.importKey("raw",enc.encode(code),"PBKDF2",false,["deriveKey"]);
  const key=await crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt,iterations:210000},secret,{name:"AES-GCM",length:256},false,["decrypt"]);
  let bytes;
  try{
    bytes=new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:enc.encode("bindai-edge-migration:v1")},key,data));
    return JSON.parse(decoder.decode(bytes));
  }catch{throw B.fail("import","迁移码不匹配，或迁移文件已损坏。");}
  finally{if(bytes)bytes.fill(0);}
}
export function mapMobileSettings(payload){
  const provider=payload?.provider, web=payload?.web||{}, asr=payload?.asr;
  const protocol=provider?.protocol==="deepseek"?"chat":provider?.protocol;
  const model=B.trimText(provider?.model,180), apiKey=B.trimText(provider?.apiKey,4096);
  if(!model||!["chat","responses","anthropic"].includes(protocol)||/[\r\n]/.test(apiKey))
    throw B.fail("import","手机版的模型配置不完整，无法导入。");
  const baseUrl=B.hostConfig(provider.baseUrl).base;
  const selected={
    engine:"auto",protocol,baseUrl,model,apiKey,
    extraPrompt:B.trimText(payload.promptOverride||web["mobile-summary-prompt"],1200),
    sendReasoning:provider.sendReasoning===true,
    effort:["none","low","medium","high","xhigh","max"].includes(payload.effort)?payload.effort:"none",
    maxOutputTokens:Number.isSafeInteger(payload.maxOutputTokens)&&payload.maxOutputTokens>=0&&payload.maxOutputTokens<=1000000?payload.maxOutputTokens:0
  };
  const theme=web["mobile-theme"];
  if(["light","dark","auto"].includes(theme))selected.theme=theme;
  if(asr?.baseUrl && asr?.model){
    const kind=asr.provider||"custom";
    if(!["groq","custom","dashscope","deepgram","elevenlabs"].includes(kind))throw B.fail("import","浏览器版不支持该转写协议。");
    const asrKey=B.trimText(asr.apiKey,4096);
    if(/[\r\n]/.test(asrKey))throw B.fail("import","手机版的转写配置格式不正确。");
    Object.assign(selected,{asrProvider:kind,asrBaseUrl:B.hostConfig(asr.baseUrl).base,asrModel:B.trimText(asr.model,180),asrKey,asrEnabled:asr.enabled===true});
  }
  return selected;
}
