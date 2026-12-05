import { it, expect } from "vitest";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { createResearchApp, createResearchStore, SYNTHETIC_PASSWORD } from "../local-experiment/server.mjs";
import * as catalog from "../local-experiment/catalog";

it("a Day-21 immediate result cannot unlock retention before Day 28, including after restart", async () => {
  const start = Date.UTC(2026,11,4), DAY = 86400000;
  const directory = await mkdtemp(path.join(os.tmpdir(), "edulience-readonly-readiness-"));
  const store = await createResearchStore(directory, { now: () => start });
  let app;
  const server = createServer((req,res) => app(req,res)); server.listen(0,"127.0.0.1"); await once(server,"listening");
  const origin = `http://127.0.0.1:${server.address().port}`;
  app = createResearchApp({store,catalog,origin});
  const call = async (tail,cookie="",body) => {
    const r = await fetch(`${origin}/api/research/${tail}`, {method:body === undefined ? "GET":"POST",headers:{Origin:origin,Cookie:cookie,"Content-Type":"application/json"},...(body === undefined?{}:{body:JSON.stringify(body)})});
    return {status:r.status,body:await r.json(),cookie:r.headers.get("set-cookie")?.split(";")[0]};
  };
  try {
    const login = await call("login","",{alias:"synth-24",password:SYNTHETIC_PASSWORD});
    const researcher = (await call("login","",{alias:"researcher",password:SYNTHETIC_PASSWORD})).cookie;
    // Synthetic fixture setup only, in a fresh temporary store. No running
    // experiment data, questions, assignments or accepted evidence are changed.
    await store.run(state => { const p = state.participants[login.body.uid]; Object.assign(p,{enrolled:true,consent:true,baseline:{at:start,correct:0,total:20},group:"A"});
      p.topics["2.1"]={encounters:[{slot:1,completedAt:start+DAY},{slot:4,completedAt:start+20*DAY}],immediate:null,delayed:null}; return {write:true}; });
    expect((await call("clock",researcher,{day:21})).status).toBe(200);
    const forms = catalog.candidateForms("2.1"), answers = qs => Object.fromEntries(qs.map(q=>[q.id,q.correct]));
    const event = (action,qs) => call("event",login.cookie,{requestId:randomUUID(),action,topicId:"2.1",answers:answers(qs)});
    const immediate = await event("immediate",forms.immediate); expect(immediate.status).toBe(200);
    expect(immediate.body.participant.retention[0].opensAt).toBe(start+27*DAY);
    await call("clock",researcher,{day:27,minute:1439});
    expect((await event("delayed",forms.delayed)).status).toBe(409);
    const restored = await createResearchStore(directory,{now:()=>start}); app=createResearchApp({store:restored,catalog,origin});
    expect((await event("delayed",forms.delayed)).status).toBe(409);
    await call("clock",researcher,{day:28});
    const delayed = await event("delayed",forms.delayed); expect(delayed.status).toBe(200);
    expect(delayed.body.participant.topics["2.1"].delayed.validForGainClaims).toBe(false);
  } finally {server.closeAllConnections();await new Promise(done=>server.close(done));}
},15000);
