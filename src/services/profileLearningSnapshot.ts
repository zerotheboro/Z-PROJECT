import type { ProfileFact } from "./profileAssistantContext";
import { profileSourceNames } from "./profileChatSources";
export function profileFactSourceLabel(f: ProfileFact): string {
  return f.provenance ? profileSourceNames[f.provenance.kind] : /individual|manual|practice/i.test(f.source) ? "Individual Training" : /test.me|baseline/i.test(f.source) ? "Test Me assessment" : /qualified/i.test(f.source) ? "Qualified evidence" : "Saved learning result";
}

/** Presentation only. Never averages tasks, creates dates or diagnoses mastery. */
export function profileLearningSnapshot(facts: readonly ProfileFact[]) {
  const unique = new Map<string, ProfileFact>();
  for (const f of facts) {
    const p = f.provenance;
    const identity = p?.sessionId || p?.recordId ? [p.kind,p.recordKind,p.recordId,p.sessionId,p.methodId,p.phase,p.subject,p.topic] : [f.id,f.source];
    const key = JSON.stringify([identity,f.id,f.label,f.value,f.correct,f.total,f.date,f.unit]);
    if (!unique.has(key)) unique.set(key,f);
  }
  const rows = [...unique.values()];
  const sessions = new Map<string, { label: string; method: string | null; date: string | null; facts: ProfileFact[]; legacy: boolean }>();
  for (const f of rows) {
    if (f.unit !== "ratio") continue;
    const p = f.provenance, identity = p?.sessionId ?? p?.recordId ?? f.checkpoint;
    // Without session identity, do not join similar-looking historical attempts.
    const key = JSON.stringify([p?.kind,p?.recordKind,identity ?? f.id,p?.methodId,p?.subject,p?.topic]);
    if (!sessions.has(key)) sessions.set(key,{label:p?.snapshot ? "Latest Test Me snapshot" : profileFactSourceLabel(f), method:p?.methodName ?? null, date:f.date, facts:[],legacy:/legacy|not verified/i.test(f.source)});
    sessions.get(key)!.facts.push(f);
  }
  const recent = [...sessions.values()].sort((a,b) => (b.date ? Date.parse(b.date) : -Infinity) - (a.date ? Date.parse(a.date) : -Infinity)).slice(0,3);
  return { facts: rows, recent, methods: [...new Set([...sessions.values()].map(r=>r.method).filter((v): v is string=>Boolean(v)))].slice(0,5),
    observations: rows.find(f=>["loaded-history-observations","observations"].includes(f.id) && f.unit==="count"),
    review: recent.flatMap(r=>r.facts).find(f=>f.value!==null && f.value<1),
    qualified: rows.some(f=>f.provenance?.kind==="qualified-six-pillar") };
}
