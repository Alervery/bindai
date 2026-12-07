"""Isolated real browser client + public Android bundle. No real profiles or accounts."""
from pathlib import Path
import json,mimetypes,re,sys
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'tools'))
from screenshot_demo import STUDY
ORIGIN='https://bindai.test'
BRIDGE=r"""
const study=__STUDY__;
const snapshot={settings:{baseUrl:'',protocol:'chat',model:'',hasKey:false,sendReasoning:false},cloudAsr:{enabled:false,hasKey:false},records:[study],trash:[],libraryMode:'local',autoSummary:false,web:{},draft:{},appInfo:{versionName:'1.1.2',versionCode:3}};
window.fixtureCalls=[];window.fixtureSharingEnabled=false;window.fixtureCancelSharing=false;
const answer=({id,method,args},deliver)=>{fixtureCalls.push(method);let result={ok:true};
 if(method==='init'||method==='bootstrap')result=snapshot;
 if(method==='load')result={study,transcript:'Local fixture transcript',chat:[{role:'user',text:'Saved local question'}]};
 if(method==='pagePinStatus')result={available:false,pinned:false};
 if(method==='quotaCache')result={};
 if(method==='localSharingStatus'||method==='localSharingSet'){if(method==='localSharingSet'&&!window.fixtureCancelSharing)window.fixtureSharingEnabled=Boolean(args.enabled);result={enabled:window.fixtureSharingEnabled,installed:true,authorized:window.fixtureSharingEnabled,message:window.fixtureSharingEnabled?'已允许本机整合版共享学习库':'同机共享未开启'};}
 setTimeout(()=>deliver({id,result}),0);
};
const event={addListener(){}};
if(__DESKTOP__){
 const port={onMessage:{addListener(fn){this.receive=fn;}},onDisconnect:event,postMessage(msg){answer(msg,data=>this.onMessage.receive(data));}};
 window.chrome={runtime:{id:'fixture',getURL:path=>'https://bindai.test/'+path,getManifest:()=>({version:'1.5.2'}),connect:()=>port,openOptionsPage:async()=>{}},tabs:{get:async()=>({id:1,url:study.sourceUrl,title:study.title}),onUpdated:event,onActivated:event,onRemoved:event},storage:{onChanged:event},permissions:{contains:async()=>true,request:async()=>true}};
}else{
 window.AndroidBridge={postMessage(raw){answer(JSON.parse(raw),data=>AndroidBridge.onmessage?.({data:JSON.stringify(data)}));}};
}
""".replace('__STUDY__',json.dumps(STUDY,ensure_ascii=False))
def main():
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge')
  for kind in ['desktop','android']:
   context=browser.new_context(viewport={'width':520 if kind=='desktop' else 390,'height':780},color_scheme='dark')
   page=context.new_page();errors=[];remote=[];page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script(BRIDGE.replace('__DESKTOP__','true' if kind=='desktop' else 'false'))
   base=ROOT/'extension' if kind=='desktop' else ROOT/'android/standalone/mobile/native/app/src/main/assets/web'
   def route(req):
    if not req.request.url.startswith(ORIGIN+'/'):remote.append(req.request.url);return req.abort()
    name=urlsplit(req.request.url).path.lstrip('/')
    path=(base/name).resolve()
    assert path.is_relative_to(base.resolve())
    if not path.is_file():return req.fulfill(status=404)
    req.fulfill(body=path.read_bytes(),content_type=mimetypes.guess_type(path.name)[0] or 'application/octet-stream')
   page.route('**/*',route)
   page.goto(ORIGIN+('/mobile/index.html?surface=window&tab=1' if kind=='desktop' else '/index.html'))
   page.wait_for_load_state('networkidle')
   expect(page.locator('.mobile-shell')).to_be_visible()
   expect(page.locator('html')).to_have_attribute('data-theme','light')
   expect(page.locator('.mobile-shell.dark')).to_have_count(0)
   expect(page.locator('#browser-cloud')).to_have_count(0)
   if kind=='desktop':
    expect(page.locator('#browser-error')).to_be_hidden()
    portrait=page.locator('.m-embedded-portrait');expect(portrait).to_be_visible()
    box=portrait.bounding_box();image=portrait.locator('img').bounding_box();assert box and image and .25<box['height']/image['height']<.28
    page.screenshot(path=str(ROOT/'release/edge-portrait-default-light.png'))
    page.get_by_role('button',name='学习库',exact=True).click()
   else:page.get_by_role('button',name='打开学习库',exact=True).click()
   expect(page.locator('.m-cloud-sync')).to_have_count(0)
   page.get_by_role('button',name='打开记录：'+STUDY['title'],exact=True).click()
   expect(page.locator('.m-workspace')).to_contain_text('先理解，再记住')
   page.get_by_role('button',name='打开设置',exact=True).click()
   page.locator('.m-settings-row').filter(has_text='外观').click()
   expect(page.get_by_role('checkbox',name='猫娘版绊代酱',exact=True)).to_be_checked()
   page.get_by_role('button',name='夜间模式',exact=True).click()
   expect(page.locator('.mobile-shell')).to_have_class(re.compile(r'\bdark\b'))
   page.get_by_role('checkbox',name='猫娘版绊代酱',exact=True).check()
   expect(page.locator('.m-character-skin-preview img')).to_have_attribute('src','bindai-icon-catgirl.png')
   page.get_by_role('checkbox',name='猫娘版绊代酱',exact=True).uncheck()
   expect(page.locator('.m-character-skin-preview img')).to_have_attribute('src','bindai-icon.png')
   page.reload()
   page.get_by_role('button',name='打开设置',exact=True).click()
   page.locator('.m-settings-row').filter(has_text='外观').click()
   expect(page.get_by_role('checkbox',name='猫娘版绊代酱',exact=True)).not_to_be_checked()
   page.get_by_role('checkbox',name='猫娘版绊代酱',exact=True).check()
   expect(page.locator('.m-character-skin-preview img')).to_have_attribute('src','bindai-icon-catgirl.png')
   if kind=='android':
    page.reload();expect(page.locator('.mobile-shell')).to_be_visible()
    page.get_by_role('button',name='打开设置',exact=True).click()
    page.locator('.m-settings-row').filter(has_text='同机学习库共享').click()
    sharing=page.get_by_role('checkbox',name='开启同机学习库共享',exact=True)
    expect(sharing).not_to_be_checked();expect(sharing).to_be_enabled()
    page.evaluate('fixtureCancelSharing=true');sharing.click();expect(sharing).not_to_be_checked()
    page.evaluate('fixtureCancelSharing=false');sharing.click();expect(sharing).to_be_checked()
    sharing.click();expect(sharing).not_to_be_checked()
   assert not any(m in page.evaluate('fixtureCalls') for m in ['syncCloudNow','syncLibrary','pair','infer']),kind
   assert not remote,remote
   assert not errors,errors
   context.close();print(kind+': actual client startup, local record readback, theme/skin and no private-cloud UI or remote requests passed')
  browser.close()
if __name__=='__main__':main()
