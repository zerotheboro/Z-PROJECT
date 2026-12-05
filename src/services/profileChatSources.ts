import type { ProfileFact } from "./profileAssistantContext";

export type ProfileSourceKind = "test-me" | "individual-training" | "qualified-six-pillar" | "edulience-suggestion" | "personal-rating" | "historical-observations";
export type ProfileFactProvenance = {
  kind: ProfileSourceKind; recordKind?: "test-me" | "individual-training";
  recordId?: string | null; sessionId?: string | null; methodId?: string | null; methodName?: string | null;
  subject?: string | null; topic?: string | null; phase?: "Lab" | "Verification" | "Baseline" | "Personal rating";
  snapshot?: boolean;
};
export const profileSourceNames: Record<ProfileSourceKind, string> = {
  "test-me": "Test Me assessment", "individual-training": "Individual Training", "qualified-six-pillar": "Qualified six-pillar evidence",
  "edulience-suggestion": "Previous Edulience Suggestion", "personal-rating": "Personal rating", "historical-observations": "Historical Task observations"
};
export const profileSessionElementId = (checkpoint: string) => `profile-session-${encodeURIComponent(checkpoint)}`;
export function profileSessionHref(checkpoint: string) {
  return /^(manual|assessment):[^/\u0000-\u001f]{1,128}$/.test(checkpoint) ? `#/training/profile?session=${encodeURIComponent(checkpoint)}` : undefined;
}
export type ProfileSourceCitation = { key: string; label: string; href?: string };
export function profileSourceCitations(facts: readonly ProfileFact[]): ProfileSourceCitation[] {
  const groups = new Map<string, { facts: ProfileFact[]; phases: Set<string> }>();
  for (const fact of facts) {
    const p = fact.provenance;
    const key = p ? JSON.stringify([p.kind, fact.checkpoint ?? p.recordId ?? "snapshot", p.methodId ?? ""]) : fact.id;
    if (!groups.has(key)) groups.set(key, { facts: [], phases: new Set() });
    groups.get(key)!.facts.push(fact);
    if (p?.phase) groups.get(key)!.phases.add(p.phase);
  }
  return [...groups].map(([key, { facts: rows, phases }]) => {
    const fact = rows[0];
    const p = fact.provenance;
    const date = fact.date ? new Date(fact.date).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "Date not recorded";
    const sharedContext = rows.every(f => f.provenance?.subject === p?.subject && f.provenance?.topic === p?.topic);
    const context = sharedContext ? [p?.subject, p?.topic].filter(Boolean).join(" · ") : [...new Set(rows.map(f => [f.provenance?.subject, f.provenance?.topic].filter(Boolean).length ? `${f.provenance?.phase ?? f.label}: ${[f.provenance?.subject, f.provenance?.topic].filter(Boolean).join(" / ")}` : "").filter(Boolean))].join("; ");
    const label = p ? [profileSourceNames[p.kind], p.kind === "personal-rating" && p.recordKind ? profileSourceNames[p.recordKind] : null, p.snapshot ? "latest snapshot" : null, p.methodName, context, date, [...phases].join(" + ")].filter(Boolean).join(" · ")
      : [fact.source, fact.label, date].join(" · ");
    const href = fact.checkpoint ? profileSessionHref(fact.checkpoint) : fact.href === "#/training/profile" || fact.href === "#/library#AI-recommendation" ? fact.href : undefined;
    return { key, label, ...(href ? { href } : {}) };
  });
}
