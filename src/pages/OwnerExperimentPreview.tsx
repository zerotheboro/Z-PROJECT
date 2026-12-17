import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { Link } from "react-router-dom";
import NAV from "../HEADER/header";
import { auth } from "../firebase";
import EconomicsReadingPassage from "../quiz/economics9708/EconomicsReadingPassage";
import { methodIntroductionData } from "../quiz/methodIntroductionData";
import type { TrainingMethodId } from "../quiz/type";
import { ownerPreviewAccess, ownerPreviewCheck, ownerPreviewJourney } from "../services/ownerExperimentPreview";
import type { PreviewJourney, PreviewQuestion, PreviewTopic } from "../services/ownerExperimentPreview";
import "./OwnerExperimentPreview.scss";

type Check = { topic: PreviewTopic; phase: "initial" | "mini-1" | "mini-2" | "immediate" | "delayed" | "practice"; label: string; questions: PreviewQuestion[] };
const days = [1, 2, 4, 6, 8, 10, 12, 15, 17, 19, 21];
const draftKey = (uid: string) => `edulience-owner-research-draft:${uid}`;

function readChoice(uid: string): { group: "A" | "B"; day: number } {
  try {
    const saved = JSON.parse(sessionStorage.getItem(`edulience-owner-research-preview:${uid}`) ?? "null");
    if (["A", "B"].includes(saved?.group) && days.includes(saved?.day)) return saved;
  } catch { /* A corrupt browser-only preview choice is safely ignored. */ }
  return { group: "A", day: 1 };
}

function checks(journey: PreviewJourney, day: number): Check[] {
  const result: Check[] = [];
  if (day === 1) for (const topic of journey.topics)
    result.push({ topic, phase: "initial", label: `Initial check · ${topic.title}`, questions: topic.forms.initial });
  const slot = journey.schedule.find(item => item.opensDay === day);
  if (slot) {
    const topic = journey.topics.find(item => item.id === slot.topicId);
    if (topic) {
      if (journey.group === "A") result.push({ topic, phase: "practice", label: `Method practice · ${topic.title}`, questions: topic.practice });
      result.push({ topic, phase: slot.encounter === 1 ? "mini-1" : "mini-2",
        label: `Common mini-questions · ${topic.title}`, questions: topic.forms.mini[slot.encounter - 1] });
      if (slot.encounter === 2) result.push({ topic, phase: "immediate", label: `Immediate check · ${topic.title}`, questions: topic.forms.immediate });
    }
  }
  const delayed = journey.schedule.find(item => item.encounter === 2 && item.opensDay + 7 === day);
  if (delayed) {
    const topic = journey.topics.find(item => item.id === delayed.topicId);
    if (topic) result.push({ topic, phase: "delayed", label: `Seven-day retention check · ${topic.title}`, questions: topic.forms.delayed });
  }
  return result;
}

export default function OwnerExperimentPreview() {
  const [uid, setUid] = useState<string | null>(null);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [journey, setJourney] = useState<PreviewJourney | null>(null);
  const [choice, setChoice] = useState({ group: "A" as "A" | "B", day: 1 });
  const [selected, setSelected] = useState<Check | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => onAuthStateChanged(auth, user => {
    setUid(user && !user.isAnonymous ? user.uid : null);
    setLoadingAuth(false);
    setAllowed(false); setJourney(null); setSelected(null); setAnswers({}); setResult(null); setError(null);
    if (user && !user.isAnonymous) setChoice(readChoice(user.uid));
  }), []);
  useEffect(() => {
    if (!uid) return;
    let current = true;
    void ownerPreviewAccess(uid).then(() => { if (current) setAllowed(true); })
      .catch(() => { if (current) setAllowed(false); });
    return () => { current = false; };
  }, [uid]);
  useEffect(() => {
    if (!uid || !allowed) return;
    let current = true;
    void ownerPreviewJourney(uid, choice.group).then(data => {
      if (!current) return;
      setJourney(data); setError(null);
      try {
        const draft = JSON.parse(sessionStorage.getItem(draftKey(uid)) ?? "null");
        const check = checks(data, choice.day).find(item => item.topic.id === draft?.topicId && item.phase === draft?.phase);
        if (draft?.group === choice.group && draft?.day === choice.day && check && draft.answers &&
          typeof draft.answers === "object" && !Array.isArray(draft.answers) &&
          Object.entries(draft.answers).every(([id, answer]) => check.questions.some(q => q.id === id && q.options.includes(String(answer))))) {
          setSelected(check); setAnswers(draft.answers);
        }
      } catch { /* Invalid browser-only draft does not affect experiment data. */ }
    })
      .catch(() => { if (current) { setJourney(null); setError("The private preview could not be loaded."); } });
    return () => { current = false; };
  }, [uid, allowed, choice.group]);

  function choose(group: "A" | "B", day: number) {
    if (!uid) return;
    const next = { group, day };
    sessionStorage.setItem(`edulience-owner-research-preview:${uid}`, JSON.stringify(next));
    sessionStorage.removeItem(draftKey(uid));
    setChoice(next); setSelected(null); setAnswers({}); setResult(null);
  }
  function selectCheck(check: Check) {
    setSelected(check); setAnswers({}); setResult(null);
    if (uid) sessionStorage.setItem(draftKey(uid), JSON.stringify({ ...choice, topicId: check.topic.id, phase: check.phase, answers: {} }));
  }
  function selectAnswer(questionId: string, answer: string) {
    const next = { ...answers, [questionId]: answer };
    setAnswers(next);
    if (uid && selected) sessionStorage.setItem(draftKey(uid), JSON.stringify({ ...choice,
      topicId: selected.topic.id, phase: selected.phase, answers: next }));
  }
  const slot = journey?.schedule.find(item => item.opensDay === choice.day);
  const topic = slot && journey?.topics.find(item => item.id === slot.topicId);
  const dayChecks = journey ? checks(journey, choice.day) : [];
  const suggestedMethod = topic?.suggestion?.recommendation?.methodId;
  const method = suggestedMethod && topic?.methods.includes(suggestedMethod)
    ? methodIntroductionData[suggestedMethod as TrainingMethodId] : null;

  if (loadingAuth || !uid || !allowed || !journey) return <><NAV /><main className="training-page owner-experiment-preview">
    <p role="status">{loadingAuth ? "Checking access…" : !uid ? "Sign in to Edulience to continue." :
      !allowed ? "This page is unavailable for this account." : error ?? "Loading private preview…"}</p>
    <Link to="/training">Back to Training</Link>
  </main></>;

  return <><NAV /><main className="training-page owner-experiment-preview">
    <header className="owner-experiment-intro">
      <p className="owner-experiment-kicker">PRIVATE OWNER PREVIEW · SYNTHETIC JOURNEY</p>
      <h1>21-day Economics experiment</h1>
      <p>Review the proposed student journey. These candidate assessments are not approved for enrollment or learning-gain claims. Nothing here changes Training, Learning Profile, credits, streaks, Premium or rewards.</p>
      <Link to="/training">Back to Training</Link>
    </header>
    {<>
      <section className="owner-experiment-controls" aria-label="Synthetic preview controls">
        <div><strong>Review group</strong> <button type="button" aria-pressed={choice.group === "A"} onClick={() => choose("A", choice.day)}>Group A · guided</button>
          <button type="button" aria-pressed={choice.group === "B"} onClick={() => choose("B", choice.day)}>Group B · independent</button></div>
        <label>Preview day <select value={choice.day} onChange={event => choose(choice.group, Number(event.target.value))}>
          {days.map(day => <option key={day} value={day}>Day {day}{[15, 17, 19].includes(day) ? " · earliest retention example" : ""}</option>)}</select></label>
      </section>
      <section className="owner-experiment-card">
        <h2>Day {choice.day} · {choice.group === "A" ? "guided methods and spaced revisits" : "independent study in consecutive windows"}</h2>
        {choice.day === 1 && <p>Initial knowledge check comes before study and group allocation. Choose A or B above only to inspect each future journey; this preview does not allocate anyone.</p>}
        {slot && topic && <>
          <h3>{topic.title} · encounter {slot.encounter}</h3>
          <p>Proposed study window: Days {slot.opensDay}–{slot.closesDay}, about 30 minutes. Both groups receive the same reading and common mini-questions.</p>
          {journey.group === "A" ? method ? <><p>Suggested existing method: <strong>{method.name}</strong>. This is curriculum suitability, not proven personal effectiveness.</p>
            <ol>{method.howTo.map(step => <li key={step}>{step}</li>)}</ol></> : <p>No compatible method could be previewed safely.</p>
            : <p>Study the material normally without an Edulience-assigned method. The second encounter follows in the next two-day window.</p>}
          <article className="economics-reading-article">{topic.passages.map(passage =>
            <EconomicsReadingPassage key={passage.objectiveId} passage={passage} showDiagram />)}</article>
          <p>Method Lab scoring is not simulated here. The original Lab requires client answer keys, which must be removed before any real participant study.</p>
        </>}
        {choice.day === 21 && <p>End-of-study review. The proposed full-completion reward is 25,000 VND plus three months Premium; this preview issues neither payment nor entitlement.</p>}
        {!slot && choice.day !== 1 && choice.day !== 21 && <p>This is an illustrative earliest retention day. The real protocol opens the check seven full days after that student's actual immediate-test timestamp.</p>}
      </section>
      {dayChecks.length > 0 && <section className="owner-experiment-card">
        <h2>Candidate assessment previews</h2>
        <p>Question keys stay on the server. Submissions return a preview count only and create no accepted evidence.</p>
        <div className="owner-experiment-checks">{dayChecks.map(check => <button type="button" key={`${check.topic.id}:${check.phase}`}
          onClick={() => selectCheck(check)}>{check.label}</button>)}</div>
      </section>}
      {selected && <section className="owner-experiment-card" aria-label={selected.label}>
        <h2>{selected.label}</h2>
        {selected.questions.map(question => <fieldset key={question.id}><legend>{question.question}</legend>
          {question.options.map(option => <label key={option}><input type="radio" name={question.id} value={option}
            checked={answers[question.id] === option} onChange={() => selectAnswer(question.id, option)} /> {option}</label>)}
        </fieldset>)}
        <button type="button" disabled={!uid || selected.questions.some(question => !answers[question.id])}
          onClick={() => { if (uid) void ownerPreviewCheck(uid, selected.topic.id, selected.phase, answers)
            .then(score => { sessionStorage.removeItem(draftKey(uid)); setResult(`Preview only: ${score.correct}/${score.total} correct. No Training or Profile result was recorded.`); })
            .catch(() => setResult("The preview check could not be graded. No result was recorded.")); }}>Check answers in preview</button>
        {result && <p role="status">{result}</p>}
      </section>}
    </>}
  </main></>;
}
