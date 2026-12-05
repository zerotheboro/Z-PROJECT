// One server-side pricing verifier, shared by backend AI services. No SDK,
// credentials, student records, inference or operator-maintained expiry flags.
import {createHash} from "node:crypto";
const SOURCES=Object.freeze({
  "gpt-6-luna":{url:"https://developers.openai.com/api/docs/models/gpt-6-luna.md"},
  "gpt-6.1-sol":{url:"https://developers.openai.com/api/docs/models/gpt-6.1-sol.md"}
});
const REFRESH_MS=6*60*60_000,MAX_AGE_MS=24*60*60_000,BACKOFF_MS=5*60_000,MAX_BYTES=64*1024;
export function parseOfficialPricing(model,markdown,at=Date.now()) {
  const source=SOURCES[model];if(!source||typeof markdown!=="string"||Buffer.byteLength(markdown)>MAX_BYTES||!Number.isSafeInteger(at))throw Error("Unconfirmed pricing source");
  const ids=[...markdown.matchAll(/^Model ID: `([^`]+)`\s*$/gm)];if(ids.length!==1||ids[0][1]!==model)throw Error("Pricing model mismatch");
  const prices={};for(const label of ["Input","Cached input","Cache writes","Output"]){
    const rows=[...markdown.matchAll(new RegExp("^\\|\\s*"+label+"\\s*\\|\\s*\\$([0-9]+(?:\\.[0-9]+)?)\\s*\\|\\s*1M tokens\\s*\\|\\s*$","gm"))];
    if(rows.length!==1||!Number.isFinite(Number(rows[0][1]))||Number(rows[0][1])<=0||Number(rows[0][1])>Number.MAX_SAFE_INTEGER)throw Error("Unconfirmed pricing table");prices[label]=Number(rows[0][1]);
  }
  const input=Math.max(prices.Input,prices["Cache writes"]);
  if(prices["Cached input"]>prices.Input)throw Error("Inconsistent pricing table");
  return Object.freeze({model,source:source.url,sourceSha256:createHash("sha256").update(markdown).digest("hex"),verifiedAt:at,pricingVerifiedUntil:at+MAX_AGE_MS,inputMicrousdPerToken:input,outputMicrousdPerToken:prices.Output});
}
async function boundedMarkdown(response) {
  if(!/^text\/(markdown|plain)(?:;|$)/i.test(response.headers.get("content-type")??"")||Number(response.headers.get("content-length")??0)>MAX_BYTES)throw Error("Unconfirmed pricing document");
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{for(;;){const{value,done}=await reader.read();if(done)break;bytes+=value.length;if(bytes>MAX_BYTES)throw Error("Pricing document too large");chunks.push(Buffer.from(value));}}finally{await reader.cancel();}
  return Buffer.concat(chunks).toString("utf8");
}
export function createVerifiedAIPricing({fetchImpl=fetch,now=Date.now}={}) {
  const cache=new Map();
  return {async get(model){
    if(!SOURCES[model])return null;
    const state=cache.get(model)??{quote:null,checkedAt:-Infinity,failed:false,inflight:null};cache.set(model,state);
    const valid=()=>state.quote&&state.quote.verifiedAt<=now()&&state.quote.pricingVerifiedUntil>now()?state.quote:null;
    if(valid()&&now()-state.quote.verifiedAt<REFRESH_MS)return valid();
    if(state.inflight)return state.inflight;
    if(state.failed&&now()-state.checkedAt<BACKOFF_MS)return valid();
    state.inflight=(async()=>{
      state.checkedAt=now();let response;
      try{response=await fetchImpl(SOURCES[model].url,{method:"GET",headers:{Accept:"text/markdown"},credentials:"omit",redirect:"error",signal:AbortSignal.timeout(5000)});}catch{state.failed=true;return valid();}
      if(!response.ok){state.failed=true;if(response.status>=400&&response.status<500)state.quote=null;return valid();}
      try{state.quote=parseOfficialPricing(model,await boundedMarkdown(response),now());state.failed=false;return valid();}
      catch{state.quote=null;state.failed=true;return null;}
    })();
    try{return await state.inflight;}finally{state.inflight=null;}
  }};
}
