import { describe, expect, it } from "vitest";
import type { ProfileFact } from "./profileAssistantContext";
import { profileLearningSnapshot } from "./profileLearningSnapshot";
const fact = (sessionId: string, phase: "Lab" | "Verification" = "Lab"): ProfileFact => ({ id:`${sessionId}:${phase}`,label:`Abbreviation ${phase}`,value:phase==="Lab"?1:.5,unit:"ratio",correct:null,total:null,source:"legacy individual practice, not verified V2 evidence",date:null,definition:"Original task result",checkpoint:`manual:${sessionId}`,
  provenance:{kind:"individual-training",recordKind:"individual-training",sessionId,recordId:sessionId,methodId:"abbreviation",methodName:"Abbreviation",phase,subject:"Economics",topic:"PED"} });
describe("authorized Learning Snapshot presentation",()=>{
  it("deduplicates identical facts while preserving separate legitimate attempts",()=>{
    const a=fact("first"),b=fact("second"); const result=profileLearningSnapshot([a,a,b]);
    expect(result.facts).toHaveLength(2);expect(result.recent).toHaveLength(2);expect(result.methods).toEqual(["Abbreviation"]);
  });
  it("keeps Lab/Verification within their actual session, never averages scores or invents dates/counts",()=>{
    const result=profileLearningSnapshot([fact("first"),fact("first","Verification"),fact("second")]);
    expect(result.recent).toHaveLength(2);expect(result.recent[0].facts.map(f=>f.value)).toEqual([1,.5]);
    expect(result.recent.every(r=>r.date===null)).toBe(true);expect(result.facts.every(f=>f.correct===null&&f.total===null)).toBe(true);
  });
  it("preserves distinct observations even when their task values and method match",()=>{
    const a=fact("first"),b={...a,id:"another-recorded-observation"};expect(profileLearningSnapshot([a,b]).facts).toHaveLength(2);
  });
  it("separates qualified evidence, legacy practice, ratings and original observation counts",()=>{
    const qualified={...fact("qualified"),source:"qualified evidence",provenance:{...fact("qualified").provenance!,kind:"qualified-six-pillar" as const}};
    const rating={...fact("rating"),unit:"rating" as const,value:5,provenance:{...fact("rating").provenance!,kind:"personal-rating" as const}};
    const count:ProfileFact={id:"loaded-history-observations",label:"Task observations",unit:"count",value:10,date:null,source:"historical observations",definition:"Loaded history only"};
    const result=profileLearningSnapshot([fact("legacy"),qualified,rating,count]);
    expect(result.qualified).toBe(true);expect(result.recent.filter(r=>r.legacy)).toHaveLength(1);expect(result.observations?.value).toBe(10);
    expect(result.recent.flatMap(r=>r.facts).some(f=>f.unit==="rating")).toBe(false);
  });
  it("handles genuinely empty data without inventing progress or a best method",()=>{
    expect(profileLearningSnapshot([])).toMatchObject({recent:[],methods:[],qualified:false,review:undefined,observations:undefined});
  });
});
