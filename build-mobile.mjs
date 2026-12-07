import {createRequire} from "node:module";
import {existsSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {copySkinAssets} from './skin-assets.mjs';
const root=fileURLToPath(new URL(".",import.meta.url));
const local=join(root,"package.json");
const req=createRequire(local);
const esbuild=req("esbuild"),deps=dirname(dirname(req.resolve("react/package.json")));
const src=join(root,"mobile-src");
await esbuild.build({entryPoints:[join(src,"mobile/web/app.tsx")],bundle:true,minify:true,format:"iife",jsx:"automatic",
  target:["chrome116"],outfile:join(root,"extension/mobile/app.js"),nodePaths:[deps],alias:{"~":src},external:["*.png"],
  define:{"process.env.NODE_ENV":'"production"'},legalComments:"eof",logLevel:"warning"});
await esbuild.build({entryPoints:[join(src,"mobile/web/export-study.ts")],bundle:true,minify:true,format:"esm",target:["chrome116"],
  outfile:join(root,"extension/mobile/export.js"),nodePaths:[deps],alias:{"~":src},legalComments:"eof",logLevel:"warning"});
await esbuild.build({entryPoints:[join(src,"mobile/web/background-study.ts")],bundle:true,minify:true,format:"esm",target:["chrome116"],
  outfile:join(root,"extension/mobile/background-study.js"),nodePaths:[deps],alias:{"~":src},legalComments:"eof",logLevel:"warning"});
await copySkinAssets(join(root,'extension/mobile'));
console.log("Built the mobile study UI.");
