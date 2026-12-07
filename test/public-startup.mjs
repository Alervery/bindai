import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('../extension/manifest.json',import.meta.url)));
const network=[],alarms=[],listeners=new Map(),store={};
const clone=value=>structuredClone(value);
const extensionId='abcdefghijklmnopabcdefghijklmnop';
const root='chrome-extension://'+extensionId+'/';
function api(path=[]){return new Proxy(function(...args){
 const name=path.join('.');
 if(name==='runtime.getURL')return root+(args[0]||'');
 if(name==='runtime.getManifest')return manifest;
 if(name.endsWith('.addListener')){const event=path.slice(0,-1).join('.');listeners.set(event,[...(listeners.get(event)||[]),args[0]]);return;}
 if(name==='storage.local.get'){
  const keys=args[0];
  return Promise.resolve(clone(keys===null?store:Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(key=>[key,store[key]]))));
 }
 if(name==='storage.local.set'){Object.assign(store,clone(args[0]));return Promise.resolve();}
 if(name==='storage.local.remove'){for(const key of Array.isArray(args[0])?args[0]:[args[0]])delete store[key];return Promise.resolve();}
 if(path[0]==='alarms')alarms.push(name);
 return Promise.resolve({});
},{get:(_,key)=>key==='then'?undefined:path.join('.')==='runtime'&&key==='id'?extensionId:api([...path,String(key)])});}
globalThis.chrome=api();
globalThis.fetch=async url=>{network.push(String(url));throw Error('Unexpected network during local-only operation');};
await import('../extension/worker.js');
await new Promise(resolve=>setTimeout(resolve,0));
assert.equal(globalThis.Bindai.defaults.apiKey,'');
assert.equal(globalThis.Bindai.defaults.baseUrl,'');
assert.equal(globalThis.Bindai.defaults.model,'');
assert.equal(globalThis.Bindai.defaults.skin,'catgirl');
assert.deepEqual(network,[]);

// Simulate upgrading an existing profile, including stale sync settings.
const id='00000000-0000-4000-8000-000000000001';
const record={study:{id,title:'Local fixture',summary:'Original local summary',createdAt:'2026-12-07T00:00:00Z',sourceUrl:'https://www.bilibili.com/video/BV1ab411c7dE/',model:'fixture-model',effort:'low'},transcript:'Original transcript',chat:[{role:'user',text:'Saved question'}],revision:3};
const config={protocol:'chat',baseUrl:'https://api.example.test/v1',model:'fixture-model',apiKey:'fixture-key-never-real',asrKey:'fixture-asr-never-real'};
const draft={title:'Retained draft',transcript:'Draft text'};
const legacy={enabled:true,base:'http://localhost:18994',token:'fixture-legacy-token'};
Object.assign(store,{['bindai.mobile.study.v1.'+id]:clone(record),'bindai.settings.v1':clone(config),'bindai.mobile.draft.v1':clone(draft),'bindai.cloud.config.v1':clone(legacy)});
for(const name of ['runtime.onStartup','runtime.onInstalled'])for(const callback of listeners.get(name)||[])await callback({reason:'update'});
await new Promise(resolve=>setTimeout(resolve,0));
const waiting=new Map();let receive,sequence=0;
const port={name:'bindai-mobile-v1',sender:{id:extensionId,url:root+'mobile/index.html'},onMessage:{addListener(fn){receive=fn;}},onDisconnect:{addListener(){}},postMessage(message){const request=waiting.get(message.id);if(!request)return;waiting.delete(message.id);message.error?request.reject(Object.assign(new Error(message.error),{code:message.code})):request.resolve(message.result);}};
for(const connect of listeners.get('runtime.onConnect')||[])connect(port);
assert.equal(typeof receive,'function');
const call=(method,args={})=>new Promise((resolve,reject)=>{const requestId=String(++sequence);waiting.set(requestId,{resolve,reject});receive({id:requestId,method,args});});
const initial=await call('init');assert.equal(initial.libraryMode,'local');assert.equal(initial.records[0].id,id);
const loaded=await call('load',{id});assert.deepEqual(loaded.study,record.study);assert.equal(loaded.transcript,record.transcript);assert.deepEqual(loaded.chat,record.chat);
assert.deepEqual(store['bindai.settings.v1'],config);assert.deepEqual(store['bindai.mobile.draft.v1'],draft);
await call('cancel',{session:'local-test'});
await call('save',{session:'local-test',study:{...record.study,summary:'Edited locally'},transcript:record.transcript});
await call('chat',{session:'local-test',id,messages:[...record.chat,{role:'assistant',text:'Local answer'}]});
const edited=await call('load',{id});assert.equal(edited.study.summary,'Edited locally');assert.equal(edited.transcript,record.transcript);assert.equal(edited.chat.length,2);
await call('recordAction',{id,action:'trash'});assert.equal((await call('init')).trash[0].id,id);
await call('recordAction',{id,action:'restore'});assert.equal((await call('init')).records[0].id,id);
await assert.rejects(call('syncCloudNow'),error=>error.code==='UNAVAILABLE');
const mainListener=listeners.get('runtime.onMessage')[0];
const rejected=await new Promise(resolve=>mainListener({type:'bindai:cloud-pair',base:legacy.base,code:'fixture-pairing-code'},{id:extensionId,url:root+'options.html'},resolve));
assert.equal(rejected.ok,false);assert.equal(rejected.code,'unknown');
assert.deepEqual(store['bindai.cloud.config.v1'],legacy);assert.deepEqual(store['bindai.settings.v1'],config);assert.deepEqual(store['bindai.mobile.draft.v1'],draft);
assert.deepEqual(alarms,[]);assert.deepEqual(network,[]);assert.ok(!manifest.permissions.includes('alarms'));
console.log('PASS fresh startup, existing local record/chat/draft/config retention, local writes and trash restore; legacy sync messages rejected with zero network requests or sync alarms');
