import assert from "node:assert/strict";
import {gzipSync} from "node:zlib";
import {once} from "node:events";
import {createRequire} from "node:module";
import {createRecommendationApp} from "../server.js";
const require=createRequire(import.meta.url);
const app=createRecommendationApp({openAIClient:{responses:{create(){throw Error("Provider forbidden");}}},logger:{info(){},warn(){},error(){}}});
app.post("/parser-security-echo",(req,res)=>res.json(req.body));
const server=app.listen(0,"127.0.0.1");await once(server,"listening");const url=`http://127.0.0.1:${server.address().port}/parser-security-echo`;
try{
  const valid=gzipSync(JSON.stringify({synthetic:true})),damaged=Buffer.concat([valid,Buffer.from("not-another-gzip-member")]);
  const malformed=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","Content-Encoding":"gzip"},body:damaged});await malformed.text();
  await new Promise(r=>setTimeout(r,150));
  const good=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json","Content-Encoding":"gzip"},body:valid});assert.equal(good.status,200);assert.deepEqual(await good.json(),{synthetic:true});
  const huge=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({text:"x".repeat(17000)})});assert.equal(huge.status,413);
  assert.equal(require("body-parser/package.json").version,"2.4.0");console.log(JSON.stringify({secureParser:"2.4.0",malformedStatus:malformed.status,subsequentValidCompressedStatus:good.status,normalRequestLimitPreserved:huge.status,providerCalls:0}));
}finally{server.closeAllConnections();await new Promise(done=>server.close(done));}
