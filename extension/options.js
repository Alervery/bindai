import {THEME_KEY,SKIN_KEY,themeMode,skinMode,skinAsset} from "./appearance.js";
import {archiveProfiles,gptServiceTier,supportsGptFast,supportsGptUltrafast} from "./gpt-api.js";
import {apiRouteLabel,savedApiRoutes,savedApiChoices,selectModelRoute,saveGeminiProfile,validatedProvider} from "./model-routes.js";
import {GEMINI_API_BASE,GEMINI_API_MODELS,RETIRED_GEMINI_HINT,geminiModel,geminiEffortLabel,isGeminiBase,isRetiredGemini} from "./gemini-api.js";
import {CODEX_ORIGIN,requireCodexFast} from "./codex-local.js";
import {decodeMobileConfig,mapMobileSettings} from "./mobile-import.js";
(() => {
  const B=globalThis.Bindai;
  const key="bindai.settings.v1";
  const form=document.getElementById("options-form");
  const status=document.getElementById("options-status");
  const appearanceTheme=document.getElementById('appearance-theme');
  const appearanceSkin=document.getElementById('appearance-catgirl');
  const appearanceStatus=document.getElementById('appearance-status');
  const prefKey='bindai.mobile.web.v1';
  function renderAppearance(cfg){
    appearanceTheme.value=themeMode(cfg.theme);
    appearanceSkin.checked=skinMode(cfg.skin)==='catgirl';
    document.documentElement.dataset.theme=appearanceTheme.value;
    document.getElementById('appearance-preview').src=skinAsset('mobile/bindai-icon.png',cfg.skin);
    document.querySelector('[data-bindai-avatar]').src=skinAsset('mobile/bindai-icon.png',cfg.skin);
  }
  async function saveAppearance(){
    appearanceTheme.disabled=appearanceSkin.disabled=true;
    appearanceStatus.textContent='';
    try{
      const stored=await chrome.storage.local.get([key,prefKey]);
      const appearance={theme:themeMode(appearanceTheme.value),skin:appearanceSkin.checked?'catgirl':'original'};
      const next={...B.defaults,...stored[key],...appearance};
      const web={...stored[prefKey],[THEME_KEY]:appearance.theme,[SKIN_KEY]:appearance.skin};
      await chrome.storage.local.set({[key]:next,[prefKey]:web});
      current={...current,...appearance};renderAppearance(current);
      appearanceStatus.textContent='外观设置已保存。';
    }catch{appearanceStatus.textContent='外观设置未保存，请重试。';}
    finally{appearanceTheme.disabled=appearanceSkin.disabled=false;}
  }
  appearanceTheme.addEventListener('change',saveAppearance);
  appearanceSkin.addEventListener('change',saveAppearance);
  const save=document.getElementById("save");
  let current={...B.defaults};
  const routeButtons=document.getElementById("model-route-buttons");
  const routeStatus=document.getElementById("model-route-status");
  const geminiForm=document.getElementById("gemini-form");
  const geminiPicker=document.getElementById("gemini-model");
  const geminiEffort=document.getElementById("gemini-effort");
  const geminiKey=document.getElementById("gemini-key");
  const geminiSave=document.getElementById("save-gemini");
  const geminiStatus=document.getElementById("gemini-status");
  let routeBusy=false;
  function renderModelRoutes(config){
    const cards=savedApiChoices(config).filter(p=>p.baseUrl!==config.baseUrl||
      (isGeminiBase(p.baseUrl)&&p.model!==config.model));
    document.getElementById("active-model-route").textContent=
      isRetiredGemini(config.baseUrl,config.model)?RETIRED_GEMINI_HINT+" 可以沿用原密钥。":
        "当前："+(config.protocol==="codex"?"本机 Codex":"API")+" · "+(config.model||"未配置");
    routeButtons.replaceChildren();
    const add=(label,kind,profile)=>{
      const button=document.createElement("button");
      button.type="button";
      button.className="secondary";
      button.textContent=label+(profile?.disabled?" · 不支持总结":"");
      button.disabled=routeBusy||!!profile?.disabled;
      if(profile?.reason)button.title=profile.reason;
      button.addEventListener("click",()=>void switchRoute(kind,profile?.baseUrl,profile?.model));
      routeButtons.append(button);
    };
    if(config.protocol!=="codex")add("使用本机 Codex","codex");
    for(const card of cards)add(apiRouteLabel(card),"api",card);
    if(config.protocol==="codex"&&!cards.length){
      const link=document.createElement("a");
      link.href="#model-api-settings";
      link.textContent="添加 DeepSeek 或其他 API";
      routeButtons.append(link);
    }
  }
  async function switchRoute(kind,baseUrl,model){
    if(routeBusy||save.disabled)return;
    routeBusy=true;
    save.disabled=true;
    for(const button of routeButtons.querySelectorAll("button"))button.disabled=true;
    routeStatus.textContent="";
    try{
      const origin=kind==="codex"?CODEX_ORIGIN:B.hostConfig(baseUrl).originPattern;
      if(!await chrome.permissions.request({origins:[origin]}))
        throw B.fail("settings","未授予服务域名权限，未切换模型。");
      const stored={...B.defaults,...(await chrome.storage.local.get(key))[key]};
      const next=selectModelRoute(stored,{kind,baseUrl,model});
      await chrome.storage.local.set({[key]:next});
      current=next;
      render(next);
      renderGemini(next);
      routeStatus.textContent="已切换到 "+(kind==="codex"?"本机 Codex":next.model);
    }catch(e){
      routeStatus.textContent=e.code?e.message:"切换失败，请重试。";
    }finally{
      routeBusy=false;
      save.disabled=false;
      renderModelRoutes(current);
    }
  }
  for(const model of GEMINI_API_MODELS){
    const option=new Option(model.label+(model.efforts.length?"":" · 不支持总结"),model.id);
    option.disabled=!model.efforts.length;
    geminiPicker.add(option);
  }
  function updateGeminiEfforts(preferred){
    const model=geminiModel(geminiPicker.value);
    geminiEffort.replaceChildren(...model.efforts.map(level=>new Option(geminiEffortLabel(level),level)));
    geminiEffort.value=model.efforts.includes(preferred)?preferred:model.defaultEffort;
  }
  function renderGemini(config){
    const stored=savedApiRoutes(config).find(p=>isGeminiBase(p.baseUrl));
    const selection=geminiModel(stored?.model);
    geminiPicker.value=selection?.efforts.length?selection.id:GEMINI_API_MODELS[0].id;
    updateGeminiEfforts(stored?.effort);
    geminiKey.placeholder=stored?.apiKey?"已保存，留空不更换":"填入你的 Google Gemini API 密钥";
    geminiSave.textContent=isGeminiBase(config.baseUrl)?"保存当前 Gemini 设置":"保存 Gemini 备用接口";
  }
  geminiPicker.addEventListener("change",()=>updateGeminiEfforts(geminiEffort.value));
  geminiForm.addEventListener("submit",async event=>{
    event.preventDefault();
    if(geminiSave.disabled||routeBusy)return;
    geminiSave.disabled=true;
    geminiStatus.textContent="";
    try{
      const {originPattern}=B.hostConfig(GEMINI_API_BASE);
      if(!await chrome.permissions.request({origins:[originPattern]}))
        throw B.fail("settings","未授予 Google Gemini API 的站点权限，设置未保存。");
      const stored={...B.defaults,...(await chrome.storage.local.get(key))[key]};
      current=saveGeminiProfile(stored,{model:geminiPicker.value,effort:geminiEffort.value,apiKey:geminiKey.value});
      await chrome.storage.local.set({[key]:current});
      geminiKey.value="";
      render(current);renderModelRoutes(current);renderGemini(current);
      geminiStatus.textContent="Gemini 配置已保存到当前浏览器。";
    }catch(e){geminiStatus.textContent=e.code?e.message:"Gemini 设置未保存。";}
    finally{geminiSave.disabled=false;}
  });
  const importBtn=document.getElementById("import-mobile");
  const profileBtn=document.getElementById("import-model-profile");
  profileBtn.disabled=true;
  profileBtn.addEventListener("click",async()=>{
    const file=document.getElementById("mobile-file").files[0];
    if(!file||file.size>76000){mobileStatus.textContent="请选择有效的加密迁移文件。";return;}
    profileBtn.disabled=true;
    try{
      const fields=mapMobileSettings(await decodeMobileConfig(await file.text(),mobileCode.value));
      current={...(await chrome.storage.local.get(key))[key]};
      current.providerProfiles=archiveProfiles(current,fields);
      await chrome.storage.local.set({[key]:current});
      renderModelRoutes(current);
      mobileCode.value="";
      mobileStatus.textContent="备用模型接口已保存；当前模型、转写和学习库保持原样。打开绊代酱设置即可选择 GPT_API。";
    }catch(e){mobileStatus.textContent=e.code?e.message:"备用模型接口未保存。";}
    finally{profileBtn.disabled=false;}
  });
  const mobileStatus=document.getElementById("mobile-status");
  const mobileCode=document.getElementById("mobile-code");
  importBtn.disabled=true;
  importBtn.addEventListener("click",async()=>{
    const file=document.getElementById("mobile-file").files[0];
    if(!file){mobileStatus.textContent="请先选择加密迁移文件。";return;}
    if(file.size>76000){mobileStatus.textContent="迁移文件过大。";return;}
    importBtn.disabled=true;mobileStatus.classList.remove("error");
    try{
      const fields=mapMobileSettings(await decodeMobileConfig(await file.text(),mobileCode.value));
      render(fields);
      mobileCode.value="";
      mobileStatus.textContent="手机版设置已填入，核对后点下方「保存设置」。";
    }catch(e){
      mobileStatus.textContent=e.code?e.message:"无法读取迁移文件。";
      mobileStatus.classList.add("error");
    }finally{importBtn.disabled=false;}
  });
  const checkBtn=document.getElementById("check-bili-login");
  const biliStatus=document.getElementById("bili-login-status");
  checkBtn.addEventListener("click",async()=>{
    checkBtn.disabled=true;biliStatus.hidden=false;biliStatus.textContent="正在检查当前 Edge 的 B 站会话…";
    try{
      const reply=await chrome.runtime.sendMessage({type:"bindai:check-bili-login"});
      biliStatus.textContent=reply?.message||"暂时无法检查，请看 B 站网页右上角的登录状态。";
    }catch{biliStatus.textContent="扩展已更新，请在扩展管理页点「重新加载」后再试。";}
    finally{checkBtn.disabled=false;}
  });
  const text=name=>String(form.elements[name].value||"").trim();
  function updateSpeed(){
    const profile={protocol:text("protocol"),baseUrl:text("baseUrl"),model:text("model"),gptServiceTier:text("gptServiceTier")};
    document.getElementById("codex-speed").hidden=profile.protocol!=="codex";
    document.getElementById("gpt-speed").hidden=!supportsGptFast(profile);
    const select=form.elements.gptServiceTier;
    select.querySelector('option[value="ultrafast"]').disabled=!supportsGptUltrafast(profile);
    select.value=gptServiceTier(profile);
  }
  for(const field of ["protocol","model","baseUrl"])form.elements[field].addEventListener("input",()=>{
    if(field==="baseUrl")form.elements.gptServiceTier.value="default";
    updateSpeed();
  });
  function message(value,error=false){status.textContent=value;status.classList.toggle("error",error);}
  function render(cfg) {
    for(const [k,v] of Object.entries(cfg))if(form.elements[k]){
      if(form.elements[k].type==="checkbox")form.elements[k].checked=Boolean(v);
      else form.elements[k].value=v;
    }
    form.elements.gptServiceTier.value=gptServiceTier(cfg);
    updateSpeed();
    renderAppearance(cfg);
  }
  save.disabled=true;
  chrome.storage.local.get([key,prefKey]).then(values=>{
    const web=values[prefKey]||{};
    current={...B.defaults,...values[key],...(web[THEME_KEY]?{theme:themeMode(web[THEME_KEY])}:{}),...(web[SKIN_KEY]?{skin:skinMode(web[SKIN_KEY])}:{})};render(current);renderModelRoutes(current);renderGemini(current);geminiSave.disabled=false;
  }).catch(()=>message("无法读取扩展设置。",true)).finally(()=>{save.disabled=false;importBtn.disabled=false;profileBtn.disabled=false;});
  form.addEventListener("submit",async event=>{
    event.preventDefault();message("");
    try {
      const next={...current,
        engine:text("engine"),protocol:text("protocol"),baseUrl:text("baseUrl"),model:text("model"),
        apiKey:text("apiKey"),extraPrompt:text("extraPrompt"),
        theme:themeMode(appearanceTheme.value),skin:appearanceSkin.checked?"catgirl":"original",
        sendReasoning:form.elements.sendReasoning.checked,effort:text("effort"),
        gptServiceTier:text("gptServiceTier"),
        maxOutputTokens:Number(text("maxOutputTokens")||0),
        asrProvider:text("asrProvider"),asrEnabled:form.elements.asrEnabled.checked,
        asrBaseUrl:text("asrBaseUrl"),asrModel:text("asrModel"),asrKey:text("asrKey")
      };
      if(next.protocol==="codex"){
        if(current.protocol!=="codex")throw B.fail("settings","请在绊代酱弹窗 → 设置 → AI 设置选择 Codex 模型和档位。");
        for(const k of ["protocol","baseUrl","model","apiKey","sendReasoning","effort","maxOutputTokens","engine"])next[k]=current[k];
        next.codexFast=form.elements.codexFast.checked;
      }
      if(current.directProvider)next.directProvider=current.directProvider;
      const origins=new Set();
      if(next.baseUrl)next.baseUrl=B.hostConfig(next.baseUrl).base;
      Object.assign(next,validatedProvider(next));
      next.gptServiceTier=gptServiceTier(next);
      if(next.asrBaseUrl)next.asrBaseUrl=B.hostConfig(next.asrBaseUrl).base;
      if(next.apiKey&&next.apiKey===current.apiKey&&current.baseUrl&&new URL(current.baseUrl).origin!==new URL(next.baseUrl||current.baseUrl).origin)
        throw B.fail("settings","你改了模型服务域名。请同时替换或清空原密钥。");
      if(next.asrKey&&next.asrKey===current.asrKey&&current.asrBaseUrl&&new URL(current.asrBaseUrl).origin!==new URL(next.asrBaseUrl||current.asrBaseUrl).origin)
        throw B.fail("settings","你改了转写服务域名。请同时替换或清空原密钥。");
      if(next.engine==="ai" || (next.engine!=="local"&&(next.model||next.apiKey))){
        if(!next.model||!next.baseUrl)throw B.fail("settings","请填写模型名称和服务地址。");
        const {originPattern}=B.hostConfig(next.baseUrl);
        if(!next.apiKey&&!["localhost","127.0.0.1"].includes(new URL(next.baseUrl).hostname))throw B.fail("settings","远程模型服务需要 API 密钥。");
        origins.add(originPattern);
      }
      if(next.asrBaseUrl&&next.asrEnabled){
        if(next.asrProvider==="dashscope"){
          const host=new URL(next.asrBaseUrl).hostname;
          if(!/^dashscope(?:-intl)?\.aliyuncs\.com$/.test(host)&&!host.endsWith(".maas.aliyuncs.com"))
            throw B.fail("settings","百炼转写请使用官方 DashScope 或业务空间域名。");
          // DashScope returns its signed upload and result URLs on Aliyun OSS hosts.
          origins.add("https://*.aliyuncs.com/*");
        }
        if(!next.asrModel)throw B.fail("settings","请填写转写模型。");
        if(!next.asrKey&&!["localhost","127.0.0.1"].includes(new URL(next.asrBaseUrl).hostname))throw B.fail("settings","远程转写服务需要 API 密钥。");
        origins.add(B.hostConfig(next.asrBaseUrl).originPattern);
      }
      save.disabled=true;
      // Call directly in this click turn; the browser asks only for the selected origins.
      const granted=origins.size?await chrome.permissions.request({origins:[...origins]}):true;
      if(!granted){message("没有授予服务访问权限，设置未保存。",true);return;}
      if(next.protocol==="codex"&&next.codexFast)await requireCodexFast(next.model);
      next.providerProfiles=archiveProfiles(current,next);
      await chrome.storage.local.set({[key]:next});
      current=next;render(next);renderModelRoutes(next);renderGemini(next);message("设置已保存。");
    }catch(e){message(e.code?e.message:"设置未保存，请检查地址和浏览器授权。",true);}
    finally{save.disabled=false;}
  });
})();
