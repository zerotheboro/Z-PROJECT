import {it,expect,vi} from "vitest";
import {createOwnProfileRecordReader} from "../scripts/profile-chat-records.mjs";
it("reuses permission-enforced owner reads for a fresh account without a parent document or manufactured history",async()=>{
  const fetchImpl=vi.fn(async(url,init={})=>url.includes(":runQuery")?{ok:true,status:200,text:async()=>"[]"}:{ok:false,status:404});
  const read=createOwnProfileRecordReader({normalProjectId:"normal-project",allowDemo:false,allowMissingOwnerDocument:true,fetchImpl});
  const summary=await read("fresh",{uid:"fresh",namespace:"normal-project",token:"verified-user-token",loadedHistory:{manualIds:[],assessmentIds:[]}});
  expect(summary.state.status).toBe("empty");expect(summary.facts.filter(f=>f.unit==="ratio")).toEqual([]);expect(summary.facts.find(f=>f.id==="loaded-history-observations").value).toBe(0);expect(summary.state.acceptedEvidence).toBe("not-enabled");
  for(const[url,init]of fetchImpl.mock.calls){expect(url).toContain("/users/fresh");expect(url).not.toMatch(/127\.0\.0\.1|accepted|cumulative/);expect(init.headers.Authorization).toBe("Bearer verified-user-token");}
});
it("rejects other owners and demo namespaces before any record read",async()=>{
  const fetchImpl=vi.fn(),read=createOwnProfileRecordReader({normalProjectId:"normal-project",allowDemo:false,fetchImpl});
  await expect(read("a",{uid:"b",namespace:"normal-project",token:"token"})).rejects.toThrow("Verified owner");await expect(read("a",{uid:"a",namespace:"demo-edulience-phase2a",token:"token"})).rejects.toThrow("Verified owner");expect(fetchImpl).not.toHaveBeenCalled();
});
