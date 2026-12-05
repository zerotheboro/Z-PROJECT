import { useEffect, useRef, useState } from "react";
import MultipleChoiceRunner from "../src/quiz/engines/shared/MultipleChoiceRunner";
import { getMethodName } from "../src/quiz/methodRegistry";
import EconomicsReadingPassage from "../src/quiz/economics9708/EconomicsReadingPassage";
import type { EconomicsLearningPassage } from "../src/quiz/economics9708/learningPassages";
import type { MultipleChoiceQuestion } from "../src/quiz/methodEngineTypes";
import type { TrainingMethodId } from "../src/quiz/type";
import ResearchLab from "./ResearchLab";
import "../src/index.scss";
import "../src/quiz/TrainingExperience.scss";
import "./style.css";
type Topic = { id: string; title: string };
type Suggestion = { status: string; recommendation?: { methodId: TrainingMethodId; objectiveLabel: string; explanation: string }; researchExplanation?: string };
type Active = { id: string; methodId: TrainingMethodId | null; labCompleted: boolean; suggestion: Suggestion | null };
type Participant = { uid: string; consent: boolean; enrolled: boolean; baseline: unknown; group: "A" | "B" | null; withdrawn: boolean; complete: boolean; accessRestricted: boolean; day: number; now: number;
  topics: Record<string, { active?: Active; encounters: unknown[]; immediate: unknown; delayed: unknown }>;
  recommendations: { topicId: string; result: Suggestion }[];
  schedule: { slot: number; topicId: string; encounter: number; opensDay: number; closesDay: number; available: boolean; completed: boolean; missed: boolean }[];
  retention: { topicId: string; opensAt: number; completed: boolean }[];
  reward: { code: string; cash: string; premium: string } | null; missingData: string[]; rewardEligibility: string };
type Me = { role: "researcher" | "participant"; participant?: Participant };
type Check = { action: "baseline" | "mini" | "immediate" | "delayed"; topicId?: string };
async function api<T>(tail: string, body?: unknown): Promise<T> {
  const response = await fetch(`/api/research/${tail}`, { method: body === undefined ? "GET" : "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const value = await response.json(); if (!response.ok) throw new Error(value.error ?? "Private research request failed"); return value;
}
function Questions({ questions, onComplete, title }: { questions: MultipleChoiceQuestion[]; title: string; onComplete: (answers: Record<string, string>) => Promise<void> }) {
  const [index, setIndex] = useState(0), [answers, setAnswers] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const q = questions[index]; if (!q) return <p role="status">No candidate questions available.</p>;
  return <section className="research-card assessment-stage"><h2>{title}</h2><p>Candidate form · synthetic rehearsal only. No validated learning-gain claim.</p>
    <MultipleChoiceRunner key={q.id} question={q} selectedAnswer={answers[q.id]} onSelect={option => setAnswers(old => ({ ...old, [q.id]: option }))}
      onBack={() => setIndex(i => i - 1)} backDisabled={index === 0 || busy} nextLabel={index + 1 === questions.length ? "Finish check" : "Next"}
      onNext={() => { if (busy) return; if (index + 1 < questions.length) setIndex(i => i + 1); else { setBusy(true); void onComplete(answers).catch(e => setError(e.message)).finally(() => setBusy(false)); } }}
      progress={{ questions, answers, id: title, label: title }} />{busy && <p role="status">Saving answers…</p>}{error && <p role="alert">{error}</p>}
  </section>;
}
function Study({ participant: p, topic, active, event, openMini }: { participant: Participant; topic: Topic; active: Active; event: (body: Record<string, unknown>) => Promise<void>; openMini: () => void }) {
  const [material, setMaterial] = useState<{ passages: EconomicsLearningPassage[]; practice?: MultipleChoiceQuestion[]; referenceSteps: string[] } | null>(null);
  const [lab, setLab] = useState(false), [error, setError] = useState("");
  useEffect(() => { let cancelled = false; void api<typeof material>("material", { topicId: topic.id }).then(data => { if (!cancelled) setMaterial(data); }).catch(e => { if (!cancelled) setError(e.message); }); return () => { cancelled = true; }; }, [topic.id, active.id]);
  const act = (body: Record<string, unknown>) => { void event(body).catch(e => setError(e.message)); };
  return <section className="research-card"><h2>{topic.title} · encounter {(p.topics[topic.id]?.encounters.length ?? 0) + 1}</h2>
    <p>Aim for about 30 minutes, including common questions. Elapsed time is recorded; it does not prove attention.</p>{error && <p role="alert">{error}</p>}
    {active.labCompleted ? <button onClick={openMini}>Open common mini-questions</button> : !material ? <p role="status">Loading assigned material…</p>
      : lab && p.group === "A" && active.methodId ? <ResearchLab method={active.methodId} title={topic.title} passages={material.passages} questions={material.practice ?? []} referenceSteps={material.referenceSteps}
        onComplete={result => act({ action: "lab-complete", topicId: topic.id, result })} />
        : <><p>{p.group === "B" ? "Study this material as you normally would." : `Assigned method: ${getMethodName(active.methodId!)}. Read the common material, then begin the method activity.`}</p>
          <article className="economics-reading-article">{material.passages.map(passage => <EconomicsReadingPassage key={passage.objectiveId} passage={passage} showDiagram />)}</article>
          {p.group === "B" && <label>Your notes (optional; not saved)<textarea placeholder="Your own study notes" /></label>}
          <button onClick={() => p.group === "B" ? act({ action: "reading-complete", topicId: topic.id }) : setLab(true)}>{p.group === "B" ? "I'm Ready" : "Begin assigned method"}</button></>}
    <button onClick={() => act({ action: "decline", topicId: topic.id })}>Decline this activity</button>
  </section>;
}
export default function App() {
  const [me, setMe] = useState<Me | null>(null), [topics, setTopics] = useState<Topic[]>([]), [alias, setAlias] = useState("synth-01"), [password, setPassword] = useState("");
  const [error, setError] = useState(""), [busy, setBusy] = useState(false), [page, setPage] = useState("home"), [consent, setConsent] = useState(false);
  const [dashboard, setDashboard] = useState<{ day: number; participants: Participant[] } | null>(null), [clockDay, setClockDay] = useState(2), [clockMinute, setClockMinute] = useState(0);
  const [assessment, setAssessment] = useState<(Check & { questions: MultipleChoiceQuestion[] }) | null>(null), [outside, setOutside] = useState(false);
  const epoch = useRef(0), pending = useRef(new Map<string, string>());
  async function load() {
    const version = epoch.current, value = await api<Me>("me");
    const data = value.role === "participant" ? await api<{ topics: Topic[] }>("catalog") : await api<{ day: number; participants: Participant[] }>("dashboard");
    if (version !== epoch.current) return; setMe(value); if ("topics" in data) setTopics(data.topics); else setDashboard(data);
  }
  useEffect(() => { void load().catch(() => {}); return () => { epoch.current++; }; }, []);
  async function run(operation: () => Promise<unknown>) { if (busy) return; setBusy(true); setError(""); try { await operation(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function event(body: Record<string, unknown>) {
    const key = JSON.stringify(body), requestId = pending.current.get(key) ?? crypto.randomUUID(); pending.current.set(key, requestId);
    await api("event", { ...body, requestId }); pending.current.delete(key); await load(); setAssessment(null);
  }
  async function openCheck(check: Check) { const data = await api<{ questions: MultipleChoiceQuestion[] }>("assessment", check); setAssessment({ ...check, questions: data.questions }); setOutside(false); setPage("training"); }
  async function normalAccess() { const result = await api<{ ordinaryTraining: boolean }>("access"); if (!result.ordinaryTraining) throw new Error("Economics and General Training are restricted during active participation. Settings, records and withdrawal remain available."); setPage("restored"); }
  const p = me?.participant, activeTopic = p && topics.find(t => p.topics[t.id]?.active);
  const available = p?.schedule.find(s => s.available), upcoming = p?.schedule.find(s => !s.completed && !s.missed);
  const immediate = p && topics.find(t => p.topics[t.id]?.encounters.length === 2 && !p.topics[t.id]?.immediate);
  const due = p?.retention.filter(r => !r.completed && p.now >= r.opensAt) ?? [];
  const topicName = (id: string) => topics.find(t => t.id === id)?.title ?? id;
  const next = <>
    {!p?.baseline && p?.enrolled ? <button disabled={busy} onClick={() => void run(() => openCheck({ action: "baseline" }))}>Start initial knowledge check</button>
      : immediate ? <button onClick={() => void run(() => openCheck({ action: "immediate", topicId: immediate.id }))}>Your immediate assessment is available · {immediate.title}</button>
        : activeTopic ? <button onClick={() => setPage("training")}>Continue {activeTopic.title}</button>
          : available ? <><h3>{topicName(available.topicId)} · {available.encounter === 2 ? "review" : "first encounter"}</h3>
            {p?.group === "A" && (() => { const rec = p.recommendations.find(r => r.topicId === available.topicId)?.result; return rec?.recommendation ? <><p>Assigned: <strong>{getMethodName(rec.recommendation.methodId)}</strong> · {rec.recommendation.objectiveLabel}</p><p>{rec.researchExplanation ?? rec.recommendation.explanation}</p></> : <p>No safe compatible method available. Contact the researcher.</p>; })()}
            <button disabled={busy} onClick={() => void run(async () => { await event({ action: "start", topicId: available.topicId }); setPage("training"); })}>{available.encounter === 2 ? "Your review session is available" : "Your next study session is available"}</button></>
            : <p>{upcoming ? `Next: ${topicName(upcoming.topicId)}, Days ${upcoming.opensDay}–${upcoming.closesDay}. Choose your study time within that window.` : "No new study session is available."}</p>}
    {due.map(r => <button key={r.topicId} onClick={() => void run(() => openCheck({ action: "delayed", topicId: r.topicId }))}>Your retention assessment is available · {topicName(r.topicId)}</button>)}
    {p && p.day >= 12 && !p.complete && <p>Your completion deadline is approaching. Missed sessions remain recorded.</p>}
  </>;
  return <main className="research-app"><header><p className="research-eyebrow">Private local experiment · synthetic only</p><h1>Edulience</h1>
    <nav aria-label="Main navigation"><button onClick={() => { setPage("home"); setAssessment(null); }}>Home</button>{me && <><button onClick={() => setPage("training")}>Training</button><button onClick={() => setPage("records")}>My records</button><button onClick={() => setPage("settings")}>Settings</button>
      <button disabled={busy} onClick={() => void run(async () => { epoch.current++; await api("logout", {}); setMe(null); setTopics([]); setDashboard(null); setAssessment(null); pending.current.clear(); setPage("home"); setConsent(false); })}>Sign out</button></>}</nav>
    <p>No real enrollment, accepted Profile evidence, money or Premium grants. All assessments await academic approval.</p></header>
    {error && <p role="alert" className="research-error">{error}</p>}
    {!me ? <><section className="research-card"><h2>Join the 21-day study rehearsal</h2><p>Three Economics topics · six approximately 30-minute sessions · initial, immediate and seven-day retention checks. Group A uses Edulience-guided methods and spaced revisits. Group B studies the same material independently in assigned windows.</p>
      <p>Full completion: <strong>25,000 VND + three months Premium</strong>. Unique claim code; DM the owner privately about school payment. Simulation only. Partial compensation and actual activation are pending. Rewards never depend on scores or group.</p></section>
      <form className="research-card" onSubmit={e => { e.preventDefault(); void run(async () => { epoch.current++; await api("login", { alias, password }); await load(); }); }}>
        <h2>Sign in / create synthetic fixture</h2><p>Only synth-01 through synth-24 and researcher. Never enter genuine credentials.</p>
        <label>Fixture alias<input value={alias} onChange={e => setAlias(e.target.value)} /></label><label>Fixture password<input type="password" value={password} onChange={e => setPassword(e.target.value)} /></label><button disabled={busy}>Open private rehearsal</button></form></>
      : me.role === "researcher" ? <><section className="research-card"><h2>Researcher dashboard · Day {dashboard?.day}</h2><label>Test day<input type="number" min="1" max="30" value={clockDay} onChange={e => setClockDay(Number(e.target.value))} /></label><label>Minute of day<input type="number" min="0" max="1439" value={clockMinute} onChange={e => setClockMinute(Number(e.target.value))} /></label>
        <button disabled={busy} onClick={() => void run(async () => { await api("clock", { day: clockDay, minute: clockMinute }); await load(); })}>Advance synthetic test clock</button><button onClick={() => void run(load)}>Refresh records</button><p>Clock advances only. Retention opens after seven full days; completion after eight days is flagged late, never shortened.</p></section>
        {dashboard?.participants.map(person => <article className="research-card" key={person.uid}><h3>{person.uid} · {person.group ? `Group ${person.group}` : "Not assigned"}</h3><p>{person.missingData.join(" · ") || "All planned records present"}. {person.rewardEligibility}</p>
          <details><summary>Assignment, observations, timing and deviations</summary><pre>{JSON.stringify(person, null, 2)}</pre></details>
          {!person.complete && !person.withdrawn && <button onClick={() => { const slot = window.prompt("Missed slot 1–6 (one Day-14 extension)"); const reason = window.prompt("Reason (10–300 characters)"); if (slot && reason) void run(async () => { await api("extension", { uid: person.uid, slot: Number(slot), reason }); await load(); }); }}>Document limited Day-14 extension</button>}
          {person.reward && <button onClick={() => void run(async () => { await api("reward-confirm", { uid: person.uid, code: person.reward!.code }); await load(); })}>Simulate manual reward confirmation</button>}</article>)}</>
        : p && <>
          <p>{p.uid} · Day {p.day}{p.group ? ` · Group ${p.group}` : ""} <button disabled={busy} onClick={() => void run(load)}>Refresh availability</button></p>
          {page === "settings" ? <section className="research-card"><h2>Account settings</h2><p>You may withdraw without a score-based penalty. Partial compensation requires owner review.</p><button disabled={p.withdrawn || busy} onClick={() => void run(() => event({ action: "withdraw" }))}>Withdraw from experiment</button></section>
            : page === "records" ? <section className="research-card"><h2>My saved experiment records</h2>{topics.map(t => <p key={t.id}>{t.title}: {p.topics[t.id]?.encounters.length ?? 0}/2 sessions · immediate {p.topics[t.id]?.immediate ? "complete" : "pending"} · retention {p.topics[t.id]?.delayed ? "complete" : "pending"}</p>)}<p>{p.rewardEligibility}</p>{p.reward && <p>Simulation claim: {p.reward.code}. DM the owner privately. No payment or Premium activation occurred.</p>}</section>
              : !p.consent ? <section className="research-card"><h2>Eligibility and consent</h2><p>Confirm synthetic eligibility, guardian permission and student assent. This is not real consent.</p><label><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />Confirm all three permission fixtures</label><button disabled={!consent || busy} onClick={() => void run(() => event({ action: "consent", eligibility: true, guardianConsent: true, assent: true }))}>Save permission fixtures</button></section>
                : !p.enrolled ? <section className="research-card"><h2>Enroll in the rehearsal</h2><p>Enrollment temporarily restricts ordinary Economics, General Training and AI advice inside this private workspace. Records, settings and withdrawal remain available.</p><button disabled={busy} onClick={() => void run(async () => { await event({ action: "enroll" }); setPage("training"); })}>Enroll synthetic participant</button></section>
                  : page === "restored" ? <section className="research-card"><h2>Normal Training access restored</h2><p>Ordinary Training remains in the unchanged normal local website. No ordinary Training API or quota was invoked here.</p><a href="http://localhost:5173/#/training">Return to normal local Training</a></section>
                    : <>
                      {page === "training" && <section className="research-card"><h2>Choose Training</h2><button onClick={() => void run(normalAccess)}>Economics{p.accessRestricted ? " · temporarily restricted" : ""}</button><button onClick={() => void run(normalAccess)}>General{p.accessRestricted ? " · temporarily restricted" : ""}</button><button onClick={() => setPage("training")}>Experiment</button></section>}
                      {p.withdrawn || p.complete ? <section className="research-card"><h2>{p.withdrawn ? "Withdrawn" : "Study activities complete"}</h2><p>Ordinary Training access is restored. Partial compensation remains subject to review.</p></section> : <>
                        {!assessment && (page === "home" || !activeTopic) && <section className="research-card"><h2>{page === "home" ? "Your next activity" : "Experiment"}</h2>{next}</section>}
                        {activeTopic && page === "training" && <div hidden={Boolean(assessment)}><Study key={`${p.uid}:${p.topics[activeTopic.id].active!.id}`} participant={p} topic={activeTopic} active={p.topics[activeTopic.id].active!} event={event} openMini={() => void run(() => openCheck({ action: "mini", topicId: activeTopic.id }))} /></div>}
                        {assessment && <><button onClick={() => setAssessment(null)}>Close check without submitting</button>{assessment.action === "mini" && <label><input type="checkbox" checked={outside} onChange={e => setOutside(e.target.checked)} />I studied this topic outside this session.</label>}
                          <Questions key={`${p.uid}:${assessment.action}:${assessment.topicId ?? "all"}`} title={assessment.action === "baseline" ? "Initial knowledge check · before study" : assessment.action === "mini" ? "Common mini-questions" : assessment.action === "immediate" ? "Independent immediate check" : "Seven-day retention check"} questions={assessment.questions}
                            onComplete={answers => event({ action: assessment.action, ...(assessment.topicId ? { topicId: assessment.topicId } : {}), answers, ...(assessment.action === "mini" ? { outsideStudy: outside } : {}) })} /></>}
                        {!assessment && p.retention.filter(r => !r.completed && p.now < r.opensAt).map(r => <p key={r.topicId}>Retention: {topicName(r.topicId)} opens {new Date(r.opensAt).toLocaleString()}.</p>)}
                        {activeTopic && due.length > 0 && !assessment && <div>{due.map(r => <button key={r.topicId} onClick={() => void run(() => openCheck({ action: "delayed", topicId: r.topicId }))}>Open retention check · {topicName(r.topicId)}</button>)}</div>}
                      </>}
                      {p.complete && p.day >= 21 && !p.reward && !p.withdrawn && <button onClick={() => void run(() => event({ action: "claim-reward" }))}>Create completion claim code · simulated</button>}
                      {p.reward && <p>Simulation claim: <strong>{p.reward.code}</strong>. DM the owner privately about school payment. No cash payment or Premium activation has occurred.</p>}
                    </>}
        </>}
  </main>;
}
