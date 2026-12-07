"""Render real application bundles with fictional demo data, without user/browser storage."""
import argparse,json,zipfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
TITLE='演示：把复杂知识，变成自己的学习笔记'
SUMMARY='''## 先理解，再记住

一段视频可以变成一份可复习的学习资料。先抓住核心问题，再沿着原文寻找解释，最后用自己的话回答。

### 这段内容讲了什么？

- **明确问题**：用一句话说清自己希望理解的内容。
- **拆成步骤**：把大主题拆成三个能够回答的小问题。
- **主动回忆**：关掉原文，尝试回答，再回去核对。

### 从观看，到真正掌握

> 记住结论之前，先想清楚它解决了什么问题。

把章节、原文和问答放在一起，可以随时回到证据。闪记卡适合复习，行动清单帮助把理解变成练习。

### 今天就能做的小练习

挑一段已经看过的视频，写下三个问题。用自己的话回答，每个答案都标出对应的原文位置。

*本页为虚构演示内容，用于展示界面。*
'''
STUDY={'id':'00000000-0000-4000-8000-000000000001','title':TITLE,'summary':SUMMARY,'chapters':[{'title':'用问题开始学习','summary':'明确一个可以回答的问题。','time':0},{'title':'建立知识结构','summary':'拆成三个小问题，再回看原文。','time':75}], 'mindmap':[{'topic':'主动学习','points':['提出问题','回看证据','主动回忆'],'time':0}], 'flashcards':[{'question':'看完视频后，如何检查自己是否理解？','answer':'关掉原文，用自己的话回答三个问题，再回看核对。','difficulty':'简单','kind':'理解','time':75}], 'createdAt':'2026-12-07T00:00:00Z','sourceUrl':'https://www.bilibili.com/video/BV1ab411c7dE/','sourceId':'bilibili:770:101','effort':'medium','model':'演示模型','coverUrl':'bindai-library-banner-catgirl.png','quickTake':{'answer':'把视频变成可提问、可回看的学习资料。','evidence':'演示资料','time':0}}
SCRIPT=r"""
const record=__STUDY__;
const settings={baseUrl:'https://api.example.com/v1',protocol:'chat',model:'演示模型',hasKey:true,sendReasoning:true,effort:'medium'};
window.__biliVideo={aid:770,cid:101,bvid:'BV1ab411c7dE',part:1,title:record.title,selected:true,url:record.sourceUrl};
window.fixtureCalls=[];
window.AndroidBridge={postMessage(raw){const {id,method,args}=JSON.parse(raw);fixtureCalls.push(method);let result={ok:true};
if(method==='init')result={settings,cloudAsr:{enabled:false,hasKey:false},records:[record],trash:[],libraryMode:'local',autoSummary:false,draft:{},appInfo:{versionName:'1.1.1',versionCode:2},shareText:'',biliLoggedIn:false};
if(method==='load')result={study:record,transcript:'[00:00] 演示原文：用问题开始学习。\n[01:15] 演示原文：回看证据，主动回忆。',chat:[]};
if(method==='quotaCache')result={};
if(method==='clipboardOffer')result={};
setTimeout(()=>AndroidBridge.onmessage?.({data:JSON.stringify({id,result})}),5);}};
window.BiliEmbedded={setVideo(v){window.__biliVideo=v;window.dispatchEvent(new CustomEvent('bili-video',{detail:v}));},openSettings(){window.dispatchEvent(new Event('bili-open-settings'));},settingsChanged(){}};
""".replace('__STUDY__',json.dumps(STUDY,ensure_ascii=False))
def main(embedded):
 with zipfile.ZipFile(embedded) as z:emb={Path(n).name:z.read(n) for n in z.namelist() if n.startswith('assets/bindai-web/')}
 base={p.name:p.read_bytes() for p in (ROOT/'extension/mobile').glob('bindai-*.png')}
 clients={'desktop':({**base,**{p.name:p.read_bytes() for p in (ROOT/'extension/mobile').glob('app.*')}},1120,760),'mobile':({p.name:p.read_bytes() for p in (ROOT/'android/standalone/mobile/native/app/src/main/assets/web').glob('*') if p.is_file()},390,844),'embedded':({**base,**emb},390,844)}
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge')
  for name,(files,w,h) in clients.items():
   context=browser.new_context(viewport={'width':w,'height':h},device_scale_factor=2,color_scheme='light');page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.add_init_script(SCRIPT)
   html='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><div id="root"></div><script src="app.js"></script>'
   def route(req):
    n=req.request.url.rsplit('/',1)[-1]
    if n=='index.html':return req.fulfill(body=html,content_type='text/html')
    if n in files:return req.fulfill(body=files[n],content_type='text/css' if n.endswith('.css') else 'image/png' if n.endswith('.png') else 'application/javascript')
    return req.fulfill(status=404)
   page.route('https://demo.bindai.invalid/**',route);page.goto('https://demo.bindai.invalid/index.html')
   if name=='desktop':
    page.get_by_role('button',name='学习库',exact=True).click()
    page.get_by_role('button',name='打开记录：'+TITLE,exact=True).click()
    expect(page.locator('.m-workspace')).to_contain_text('先理解，再记住')
   elif name=='mobile':expect(page.locator('body')).to_contain_text('变成自己的。')
   else:expect(page.locator('img[data-bindai-art]')).not_to_have_count(0)
   expect(page.locator('html')).to_have_attribute('data-skin','catgirl')
   page.wait_for_function("Array.from(document.querySelectorAll('img[data-bindai-art]')).every(i=>i.complete&&i.naturalWidth>0&&i.getAttribute('src').includes('-catgirl.png'))")
   page.evaluate('document.fonts.ready');page.screenshot(path=str(ROOT/'docs/images'/(name+'-catgirl.png')))
   assert not any(x in page.evaluate('fixtureCalls') for x in ['infer','save','cloudTranscribeVideo']),name
   assert not errors,errors;context.close();print(name,'safe demo captured')
  browser.close()
if __name__=='__main__':
 cli=argparse.ArgumentParser();cli.add_argument('--embedded-bundle',type=Path,required=True);args=cli.parse_args();main(args.embedded_bundle)
