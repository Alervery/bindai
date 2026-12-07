import "./shared.js";
const RULE_ID=6143;
let ready;

export function biliMediaRule(extensionId){
  return {
    id:RULE_ID,priority:1,
    action:{type:"modifyHeaders",requestHeaders:[
      {header:"referer",operation:"set",value:"https://www.bilibili.com/"}
    ]},
    condition:{initiatorDomains:[extensionId],
      requestDomains:["bilivideo.com","bilivideo.cn","hdslb.com"],resourceTypes:["xmlhttprequest"]}
  };
}

export async function ensureBiliMediaReferrer(){
  if(!globalThis.chrome?.declarativeNetRequest?.updateSessionRules||!chrome.runtime?.id)
    throw globalThis.Bindai.fail("asr","音轨请求权限尚未启用，请重新加载绊代酱扩展后重试。");
  if(!ready)ready=chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds:[RULE_ID],addRules:[biliMediaRule(chrome.runtime.id)]
  }).catch(()=>{
    ready=null;
    throw globalThis.Bindai.fail("asr","无法设置 B 站音轨来源标头，请重新加载扩展后重试。");
  });
  await ready;
}
