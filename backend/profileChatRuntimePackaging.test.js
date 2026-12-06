import {it,expect} from "vitest";
import {readFile,mkdir,writeFile,mkdtemp,rm} from "node:fs/promises";
import {spawnSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {build} from "esbuild";
it("reproduces a source-only reader failure, then imports the real generated reader without credentials or Firestore calls",async()=>{
 const root=fileURLToPath(new URL("../",import.meta.url)),parent=path.join(root,".local-experiment-state");await mkdir(parent,{recursive:true});const target=await mkdtemp(path.join(parent,"context-runtime-test-")),seen=new Set();
 try{
  await writeFile(path.join(target,"package.json"),'{"type":"module"}');
  async function copy(relative){if(seen.has(relative)||relative.startsWith("dist-backend/"))return;seen.add(relative);const absolute=path.resolve(root,relative);if(!absolute.startsWith(root))throw Error("Unexpected dependency");const source=await readFile(absolute,"utf8"),out=path.join(target,relative);await mkdir(path.dirname(out),{recursive:true});await writeFile(out,source);
   for(const m of source.matchAll(/(?:from\s*|import\s*)["'](\.[^"']+)["']/g)){const next=path.relative(root,path.resolve(path.dirname(absolute),m[1])).replaceAll("\\","/");if(/\.(mjs|js)$/.test(next))await copy(next);}}
  await copy("scripts/profile-chat-records.mjs");
  const url=pathToFileURL(path.join(target,"scripts/profile-chat-records.mjs")).href;
  const probe=()=>{const result=spawnSync(process.execPath,["--input-type=module","-e",`try{const m=await import(${JSON.stringify(url)});console.log(JSON.stringify({reader:typeof m.createOwnProfileRecordReader}));}catch(e){console.log(JSON.stringify({code:e.code,missing:e.url?.endsWith('/profileChatHistory.js')}));}`],{env:process.env,encoding:"utf8",windowsHide:true,timeout:15000});if(result.error)throw result.error;expect(result.status).toBe(0);return JSON.parse(result.stdout.trim());};
  expect(probe()).toEqual({code:"ERR_MODULE_NOT_FOUND",missing:true});
  for(const name of ["profileChatHistory","profileChatGuidance"])await build({absWorkingDir:root,entryPoints:[`src/services/${name}.ts`],outfile:path.join(target,"dist-backend",`${name}.js`),bundle:true,platform:"node",format:"esm",target:"node22",packages:"external"});
  expect(probe()).toEqual({reader:"function"});
  const server=await readFile(path.join(root,"server.js"),"utf8"),main=server.slice(server.indexOf("if (entryFile === currentFile)"));expect(main.indexOf('await import("./scripts/build-profile-chat-history.mjs")')).toBeGreaterThan(0);expect(main.indexOf('await import("./scripts/build-profile-chat-history.mjs")')).toBeLessThan(main.indexOf("app.listen("));
  const manifest=JSON.parse(await readFile(path.join(root,"package.json"),"utf8"));expect(manifest.dependencies.esbuild).toBe("^0.25.12");expect(manifest.devDependencies.esbuild).toBeUndefined();
 }finally{const absolute=path.resolve(target);if(path.dirname(absolute)!==path.resolve(parent)||!path.basename(absolute).startsWith("context-runtime-test-"))throw Error("Unsafe test cleanup");await rm(absolute,{recursive:true,force:true});}
},30000);
