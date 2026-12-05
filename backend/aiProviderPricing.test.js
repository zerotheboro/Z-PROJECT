import {it,expect,vi} from "vitest";
import {createVerifiedAIPricing,parseOfficialPricing} from "../aiProviderPricing.js";
const day=24*60*60_000,at=Date.UTC(2026,11,5),doc=(model="gpt-6-luna",input="0.1",output="0.5",write="0.125")=>`# Model\nModel ID: \`${model}\`\n## Pricing\n| Input | $${input} | 1M tokens |\n| Cached input | $0.01 | 1M tokens |\n| Cache writes | $${write} | 1M tokens |\n| Output | $${output} | 1M tokens |\n`;
const response=text=>new Response(text,{headers:{"content-type":"text/markdown"}});
it("verifies exact model/unit/rows and uses conservative cache-write input pricing",()=>{
 expect(parseOfficialPricing("gpt-6-luna",doc(),at)).toMatchObject({inputMicrousdPerToken:.125,outputMicrousdPerToken:.5,verifiedAt:at,pricingVerifiedUntil:at+day});
 expect(parseOfficialPricing("gpt-6.1-sol",doc("gpt-6.1-sol","2","10","2.5"),at)).toMatchObject({inputMicrousdPerToken:2.5,outputMicrousdPerToken:10});
});
it.each([doc().replace("gpt-6-luna","other"),doc().replaceAll("1M tokens","1K tokens"),doc()+"| Input | $0.1 | 1M tokens |\n",doc().replace("$0.5","$-0.5"),doc("gpt-6-luna","0.001","1"),"<html>Unknown pricing</html>",doc()+"x".repeat(66000)])("rejects unknown, changed, oversized or inconsistent pricing",text=>{
 expect(()=>parseOfficialPricing("gpt-6-luna",text,at)).toThrow();
});
it("refreshes centrally without environment expiry, deduplicates refreshes and sends no credentials or Profile data",async()=>{
 let now=at;const fetchImpl=vi.fn(async()=>response(doc())),prices=createVerifiedAIPricing({fetchImpl,now:()=>now});
 const values=await Promise.all(Array.from({length:20},()=>prices.get("gpt-6-luna")));expect(fetchImpl).toHaveBeenCalledOnce();expect(values.every(v=>v.sourceSha256===values[0].sourceSha256)).toBe(true);
 expect(fetchImpl.mock.calls[0][0]).toBe("https://developers.openai.com/api/docs/models/gpt-6-luna.md");expect(fetchImpl.mock.calls[0][1]).toMatchObject({method:"GET",credentials:"omit",redirect:"error",headers:{Accept:"text/markdown"}});expect(fetchImpl.mock.calls[0][1].body).toBeUndefined();
 now+=6*60*60_000;await prices.get("gpt-6-luna");expect(fetchImpl).toHaveBeenCalledTimes(2);expect(await prices.get("not-approved")).toBeNull();
});
it("permits only bounded cached network recovery and fails closed once verification is stale",async()=>{
 let now=at;const fetchImpl=vi.fn(async()=>response(doc())),prices=createVerifiedAIPricing({fetchImpl,now:()=>now});await prices.get("gpt-6-luna");
 now+=6*60*60_000;fetchImpl.mockRejectedValue(Error("Network unavailable"));expect((await prices.get("gpt-6-luna")).verifiedAt).toBe(at);const count=fetchImpl.mock.calls.length;await prices.get("gpt-6-luna");expect(fetchImpl).toHaveBeenCalledTimes(count);
 now=at+day+1;expect(await prices.get("gpt-6-luna")).toBeNull();
});
it("invalidates an earlier quote immediately if the source becomes ambiguous",async()=>{
 let now=at;const fetchImpl=vi.fn(async()=>response(doc())),prices=createVerifiedAIPricing({fetchImpl,now:()=>now});await prices.get("gpt-6-luna");now+=6*60*60_000;
 fetchImpl.mockResolvedValue(response(doc().replace("| Output |","| Unknown output |")));expect(await prices.get("gpt-6-luna")).toBeNull();expect(await prices.get("gpt-6-luna")).toBeNull();
});
it("automatically follows verified price changes; dispatch still has to fit its unchanged dollar reservation",async()=>{
 let now=at;const fetchImpl=vi.fn(async()=>response(doc())),prices=createVerifiedAIPricing({fetchImpl,now:()=>now});await prices.get("gpt-6-luna");now+=6*60*60_000;
 fetchImpl.mockResolvedValue(response(doc("gpt-6-luna","0.1","0.7")));expect((await prices.get("gpt-6-luna")).outputMicrousdPerToken).toBe(.7);
});
