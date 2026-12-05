import {it,expect} from "vitest";
import {spawnSync} from "node:child_process";
it("keeps the actual server alive after gzip trailing bytes, accepts valid compression and preserves the request limit",()=>{
  const child=spawnSync(process.execPath,["test-support/bodyParserSecurity.child.mjs"],{env:process.env,windowsHide:true,encoding:"utf8",timeout:20000});
  expect(child.status,child.stderr).toBe(0);expect(JSON.parse(child.stdout.trim())).toMatchObject({secureParser:"2.4.0",subsequentValidCompressedStatus:200,normalRequestLimitPreserved:413,providerCalls:0});
},20000);
