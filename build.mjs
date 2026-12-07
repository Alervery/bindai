import {readFileSync,writeFileSync,readdirSync,existsSync,mkdirSync} from "node:fs";
import {resolve,join,dirname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const root=fileURLToPath(new URL(".",import.meta.url));
const extension=join(root,"extension");
const manifest=JSON.parse(readFileSync(join(extension,"manifest.json"),"utf8"));
if(manifest.manifest_version!==3)throw Error("Expected Manifest V3");
const pinResources=manifest.web_accessible_resources;
const videoHosts=["https://www.bilibili.com/*","https://bilibili.com/*","https://www.youtube.com/*","https://youtube.com/*"];
if(manifest.content_scripts||pinResources?.length!==1||pinResources[0].resources?.length!==1||
   pinResources[0].resources[0]!=="mobile/pinned.html"||pinResources[0].matches?.length!==videoHosts.length||
   !videoHosts.every(v=>pinResources[0].matches.includes(v)))
  throw Error("Only the guarded pinned panel may be exposed to supported video sites");
const mobile=spawnSync(process.execPath,[join(root,"build-mobile.mjs")],{stdio:"inherit"});
if(mobile.status!==0)throw Error("Mobile UI build failed");
writeFileSync(join(extension,"mobile/pinned.html"),readFileSync(join(extension,"mobile/index.html")));
const entries=new Set([
  manifest.background.service_worker,manifest.side_panel.default_path.split("?")[0],manifest.options_ui.page,manifest.action.default_popup,
  ...Object.values(manifest.icons)
]);
for(const path of entries)if(!existsSync(resolve(extension,path)))throw Error("Missing manifest entry "+path);
for(const name of ["panel.html","options.html","mobile/index.html","mobile/pinned.html"]){
  const html=readFileSync(join(extension,name),"utf8");
  for(const m of html.matchAll(/(?:src|href)="([^"]+)"/g))if(!existsSync(resolve(extension,dirname(name),m[1])))throw Error("Missing page resource "+m[1]);
}
const files=readdirSync(extension).sort();
for(const file of files.filter(x=>x.endsWith(".js"))){
  const t=spawnSync(process.execPath,["--check",join(extension,file)],{stdio:"inherit"});
  if(t.status!==0)throw Error("Syntax check failed: "+file);
}
const release=join(root,"release");
mkdirSync(release,{recursive:true});
const zip=join(release,"bindai-video-summary-"+manifest.version+"-edge-chrome.zip");
const py=process.env.BINDAI_PYTHON || (process.platform==="win32"?"python":"python3");
const build=spawnSync(py,["-m","zipfile","-c",zip,...files],{cwd:extension,stdio:"inherit"});
if(build.status!==0)throw build.error||Error("ZIP build failed");
const sha=createHash("sha256").update(readFileSync(zip)).digest("hex");
console.log(zip);
console.log("SHA-256 "+sha);
