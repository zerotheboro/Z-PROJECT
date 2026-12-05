import { useEffect, useId, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStudyStrategyEvidence } from "../hooks/useStudyStrategyEvidence";
import { useStudyFollowThrough } from "../hooks/useStudyFollowThrough";
import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import { economicsCoverageManifest } from "../quiz/economics9708/packs";
import { getMethodName } from "../quiz/methodRegistry";
import { isTrainingMethodId } from "../quiz/type";
import type { CumulativeProfileSnapshot } from "../services/cumulativeProfileReader";
import type { StudyRecommendation } from "../quiz/economics9708/studyRecommendations";
import type { EconomicsObjectiveEvidence } from "../quiz/economics9708/assessmentEvidence";
import { mapTopicLearningContent } from "../quiz/economics9708/objectives";
import { requireEconomicsPack } from "../quiz/economics9708/packs";
import "./YourStudyStrategy.scss";
import { individualStudyLink, rememberIndividualStudyHandoff } from "../services/individualStudyHandoff";
import { auth } from "../firebase";
import { localLearningDecisionContext, localLearningIntelligenceEnabled } from "../services/learningIntelligenceConfig";
import type { LearningDecisionContext, LearningPolicyPin } from "../quiz/economics9708/learningIntelligencePolicy";
import { assertTaskClassification } from "../quiz/economics9708/learningPillars";
import type { TrainingMethodId } from "../quiz/type";

// Presentation summaries of the existing canonical procedures, not suitability
// rules. The engine alone selects the objective, question, pillars and method.
const methodReason: Partial<Record<TrainingMethodId, string>> = {
  "active-recall": "retrieving the material without looking, then checking gaps",
  "leitner-system": "testing recall with cards and revisiting missed items",
  "memory-palace": "linking information to familiar locations and using those cues to retrieve it",
  feynman: "explaining the concept in your own words and checking unclear parts",
  "one-sentence": "expressing the central idea in one accurate sentence and checking its meaning",
  "divide-steps": "breaking the process into smaller steps and reconstructing their sequence",
  "capture-create": "capturing key knowledge and creating examples of how and when to apply it",
  "kidlin-rule": "clarifying the situation and rewriting the problem as a precise actionable statement"
};
const taskWords = {
  REMEMBER: "remembering key information", UNDERSTAND: "understanding ideas", CALCULATE: "working through calculations",
  INTERPRET: "interpreting diagrams or results", APPLY: "using ideas in a situation", COMPARE_EVALUATE: "comparing ideas or judging a claim"
};
function StudyStrategyReason({ recommendation: r }: { recommendation: StudyRecommendation }) {
  const i = r.intelligence, procedure = methodReason[r.methodId];
  let classified = false;
  try { if (i && procedure) { assertTaskClassification(i.task); classified = true; } } catch { /* Keep the existing safe explanation. */ }
  if (!i || !classified) return <p>{procedure ? `${getMethodName(r.methodId)} suits this focus because it offers practice in ${procedure}.` : r.explanation}</p>;
  return <p>{getMethodName(r.methodId)} fits a task that involves {taskWords[i.task.primary]}. It gives you practice in {procedure}.</p>;
}
function taskEvidence(r: StudyRecommendation) {
  try { if (r.intelligence) {
    assertTaskClassification(r.intelligence.task);
    const t = r.intelligence.task;
    return `This focus involves ${[t.primary, ...t.secondary].map(p => taskWords[p]).join(" and ")}. The method is matched to that task.`;
  } } catch { /* Keep the unclassified explanation safe. */ }
  return "The suggestion matches the topic's learning task and the method's study approach.";
}
function personalEvidence(r: StudyRecommendation, synthetic: boolean) {
  if (synthetic) return "Synthetic preview only — not verified personal evidence.";
  const i = r.intelligence;
  if (i && i.context.source !== "curriculum-only" && i.crossTopic.influence === "exploratory-familiar-method" && i.usedEvidenceReferences.length)
    return "A related recorded task helped suggest this method.";
  const recorded = r.evidenceReferences.some(ref => ref.role === "scored") && r.evidenceStrength !== "task-suitability-only" &&
    (!i || i.personalEvidenceStatus === "accepted-recorded-task-performance");
  if (!recorded) return "No qualified personal assessment evidence is available for this focus.";
  return r.purpose === "review-recorded-error" ? "Your recorded assessment answers suggest reviewing this focus."
    : "Your recorded assessment answers informed this focus.";
}
const phase = { "baseline-post-study": "Baseline · after studying", "method-lab": "Method Lab", "method-match": "Top-two verification" };
const date = (value: string | null) => value ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) + " UTC" : "Completion date not recorded";
function importantLimits(r: StudyRecommendation) {
  const limits = new Set(r.limitations), messages: string[] = [];
  if (limits.has("historical-objective-context-unavailable") || limits.has("incomplete-answer-capture-in-supplied-history")) messages.push("Some saved sessions have less answer detail. Advice uses only the details available here.");
  if (limits.has("prior-method-and-objective-exposure-carryover") || limits.has("repeated-questions-not-independent-corroboration")) messages.push("Earlier methods and familiar questions may influence later answers. Repeated attempts do not prove independent improvement.");
  if (limits.has("baseline-is-post-study")) messages.push("Baseline answers were collected after studying; they do not show what you knew beforehand.");
  if (limits.has("verification-is-top-two-selected")) messages.push("Verification checks only the selected follow-up methods, not every method equally.");
  if (limits.has("unlocalized-joint-question-errors-in-history")) messages.push("Some missed questions cover several concepts, so they cannot identify one weak concept on their own.");
  if (limits.has("completion-order-unknown")) messages.push("Some completion times are missing, so an improvement over time cannot be inferred.");
  if (limits.has("presentation-is-exposure-only")) messages.push("Seeing study material is exposure only; it does not prove it was learned.");
  return messages;
}

export default function YourStudyStrategy({ ownerUid, snapshot, refresh, policyPin }: { ownerUid: string; snapshot?: CumulativeProfileSnapshot; refresh?: () => void; policyPin?: LearningPolicyPin }) {
  const id = useId(), location = useLocation(), state = useStudyStrategyEvidence(ownerUid, snapshot), owner = auth.currentUser;
  const navigationTopic = useMemo(() => {
    const values = new URLSearchParams(location.search).getAll("economics");
    return values.length === 1 && economicsCoverageManifest.some(t => t.id === values[0] && t.status === "playable") ? values[0] : "";
  }, [location.search]);
  const [selection, setSelection] = useState({ owner, ownerUid, search: location.search, topicId: navigationTopic });
  useEffect(() => { setSelection({ owner, ownerUid, search: location.search, topicId: navigationTopic }); }, [owner, ownerUid, location.search, navigationTopic]);
  const topicId = selection.owner === owner && selection.ownerUid === ownerUid && selection.search === location.search ? selection.topicId : navigationTopic;
  const source = state.data?.strategyEvidence;
  const enabled = localLearningIntelligenceEnabled();
  const decisionContext = useMemo<LearningDecisionContext | undefined>(() => localLearningDecisionContext(source?.scope, policyPin), [enabled, policyPin, source]);
  const acceptedResult = useMemo(() => topicId && source?.ownerUid === ownerUid ? recommendEconomicsStudy(ownerUid, topicId, source.rows, decisionContext) : null,
    [source, ownerUid, topicId, decisionContext]);
  // Only inspect objective metadata after the unchanged engine has validated
  // the owner and canonical sidecars. These checks label UI state, not scores.
  const hasTopicAnswers = acceptedResult?.status === "recommended" && source?.rows.some(row => {
    const detail = (row.data as { objectiveEvidence?: EconomicsObjectiveEvidence }).objectiveEvidence;
    return detail?.topicId === topicId && detail.activities.some(activity => activity.answers.some(answer => answer.role === "scored"));
  });
  const status = !topicId ? "choose-topic" : state.loading ? "loading" : state.error ? "failed"
    : source && source.ownerUid !== ownerUid ? "insufficient"
      : !state.local && !source ? "unconfigured"
        : !source ? state.data?.publication?.pendingSessions ? "pending" : "insufficient"
          : acceptedResult?.status !== "recommended" ? "insufficient" : hasTopicAnswers ? "ready" : "no-objective-evidence";
  useEffect(() => { if (status === "unconfigured") console.info("Study strategy diagnostic: accepted_reader_unconfigured"); }, [status]);
  // Curriculum-only suggestions never consume browser reports, pending rows or
  // failed/malformed source data, and never enter accepted evidence tracking.
  const generalResult = useMemo(() => topicId && (status === "unconfigured" || status === "pending")
    ? recommendEconomicsStudy(ownerUid, topicId, [], decisionContext ? { ...decisionContext, source: "curriculum-only" } : undefined) : null, [status, ownerUid, topicId, decisionContext]);
  const result = acceptedResult ?? generalResult;
  const r = result?.status === "recommended" ? result.recommendation : null;
  // Human-readable labels only; the unchanged engine validates the evidence.
  const objectiveLabels = useMemo(() => r ? new Map(mapTopicLearningContent(requireEconomicsPack(topicId)).objectives.map(o => [o.id, o.label])) : null, [r, topicId]);
  const follow = useStudyFollowThrough(ownerUid, topicId, source, Boolean(import.meta.env.DEV && state.visible && !state.loading && r && acceptedResult?.status === "recommended"), decisionContext);
  if (!import.meta.env.DEV || !state.visible) return null;
  const retry = refresh ?? state.refresh;
  return <section className="study-strategy" id="your-study-strategy" aria-labelledby={`${id}-heading`} aria-busy={Boolean(topicId && state.loading)} data-strategy-state={status}>
    <h2 id={`${id}-heading`}>Your Study Strategy</h2>
    <label className="study-strategy-topic" htmlFor={`${id}-topic`}><span>Choose topic</span>
      <select id={`${id}-topic`} aria-label="Economics topic" value={topicId} onChange={e => setSelection({ owner, ownerUid, search: location.search, topicId: e.target.value })}>
        <option value="">Choose an Economics topic</option>
        {economicsCoverageManifest.map(t => <option key={t.id} value={t.id} disabled={t.status !== "playable"}>{t.title}{t.status !== "playable" ? " — not available yet" : ""}</option>)}
      </select></label>
    {!topicId ? <p className="study-strategy-prompt" role="status">Choose a topic to see a suggested method.</p>
      : state.loading ? <p role="status">Loading accepted learning evidence for your study strategy…</p>
        : state.error ? <div><p role="alert">Your study strategy could not be loaded safely. Your saved results have not changed.</p><button type="button" onClick={retry}>Retry study strategy</button></div>
          : !r ? <div><p role="status">The available evidence cannot support a safe recommendation for this topic.</p>
            {state.local && <button type="button" onClick={retry}>Retry study strategy</button>}
            <Link className="profile-primary-action" to={`/training/choose?economics=${encodeURIComponent(topicId)}`} onClick={event => {
              if (auth.currentUser?.uid !== ownerUid || state.loading || state.error) event.preventDefault();
            }}>Open Individual Training</Link></div>
            : <article className="study-strategy-recommendation" aria-label="Suggested study method" data-classification-version={r.intelligence?.task.version}>
              <p className="cumulative-eyebrow">Suggested method</p><h3>{getMethodName(r.methodId)}</h3>
              <p className="study-strategy-focus" aria-label="Learning focus">Focus: {r.objectiveLabel}</p>
              <div className="study-strategy-actions"><Link className="profile-primary-action" to={individualStudyLink(r)} onClick={event => {
                if (auth.currentUser?.uid !== ownerUid || state.loading || state.error) { event.preventDefault(); return; }
                rememberIndividualStudyHandoff(auth.currentUser, ownerUid, r);
                if (acceptedResult?.status === "recommended") follow.openTraining(event);
              }}>{`Practise with ${getMethodName(r.methodId)}`}</Link>
                {state.local && <button className="profile-refresh" type="button" onClick={retry}>Refresh study strategy</button>}
              </div>
              <div className="study-strategy-why"><h4>Why this method?</h4><StudyStrategyReason recommendation={r} /></div>
              <h4>Supporting evidence</h4><dl className="study-strategy-evidence" aria-label="Supporting evidence">
                <div><dt>Task-based evidence</dt><dd>{taskEvidence(r)}</dd></div>
                <div><dt>Personal evidence</dt><dd>{personalEvidence(r, source?.scope === "published-generation")}</dd></div>
              </dl>
              <div className="study-strategy-limits"><h4>Limitations</h4><p>This covers one task, not the whole topic. It cannot prove mastery, improvement, a method's effect or your best method.</p></div>
              <details className="profile-card-details study-strategy-details"><summary>View assessment details</summary>
                <p>{source?.scope === "published-generation" ? "Displayed synthetic generation — not a verified real-student publication." : r.evidenceReferences.length ? "Accepted local demo records — acceptance is separate from profile publication." : "No scored answer references are available for this focus. Legacy practice is not treated as verified V2 evidence."}</p>
                {(source?.pendingAcceptedSessions ?? 0) > 0 || status === "pending" ? <p>Newer accepted sessions awaiting profile preparation are not included in this advice.</p> : null}
                {r.evidenceReferences.length > 0 && <ul>{r.evidenceReferences.map((ref, i) => <li key={i}>
                  {ref.objectiveIds.map(objectiveId => objectiveLabels?.get(objectiveId)).filter(Boolean).join(", ") || "Concept detail unavailable"} ·
                  {phase[ref.stage]}{isTrainingMethodId(ref.methodId) ? ` · ${getMethodName(ref.methodId)}` : ""} · {date(ref.completedAt)} ·
                  {ref.role === "scored" ? ref.correct ? "Recorded correct answer" : "Recorded incorrect answer" : "Practice response, separate from scored assessment"}.
                </li>)}</ul>}
                {r.referencesTruncated && <p>Showing selected supporting tasks; more recorded responses were considered.</p>}
                <ul>{importantLimits(r).map(message => <li key={message}>{message}</li>)}</ul>
                <p>Answers and study times are student-reported; outside study is unknown. Missing evidence does not mean you have never studied the topic. Secondary tasks add no separate marks.</p>
              {follow.value && follow.report && <aside className="study-strategy-follow" aria-label="Recommendation follow-through">
                <h3>Since an earlier suggestion</h3>
                <p>Comparison focus: {follow.value.observation.recommendation.objectiveLabel}. Suggested method: {getMethodName(follow.value.observation.recommendation.methodId)}.</p>
                <p>Suggestion shown: observed in this browser session. Training page opened: {follow.value.trainingOpenedAt ? "observed" : "not observed here"}. Opening Training alone does not show that a method was attempted.</p>
                {follow.report.status !== "evaluated" ? <p>Follow-through could not be established from this snapshot. No conclusion about your study activity was made.</p>
                  : <>
                    <p>{follow.report.evidenceChange === "none" ? "No newly visible accepted Training evidence for this comparison yet."
                      : `${follow.report.newlyVisibleRecords} accepted session record${follow.report.newlyVisibleRecords === 1 ? " is" : "s are"} newly visible since this comparison's evidence snapshot. The advice above has been reassessed.`}</p>
                    {follow.report.newlyVisibleRecords > 0 && <ul>
                      <li>Suggested method attempt: {follow.report.methodAttempt === "reported" ? "reported in the new activity details" : "not established by the available activity details"}.</li>
                      <li>Focus concept assessed: {follow.report.targetAssessment === "recorded" ? "a scored answer is recorded" : "not established by the available answer details"}.</li>
                      <li>New task performance: {follow.report.newPerformance === "recorded" ? "recorded; this does not establish improvement" : "not established"}.</li>
                      {follow.report.matchingActivity === "reported-sequence-consistent" && <li>A later reported activity matches this topic, method and assessed concept. This is consistent with the suggestion, not proof it was followed or caused a change.</li>}
                      {(follow.report.otherMethodsObserved || follow.report.otherObjectivesObserved || follow.report.otherTopicsObserved) && <li>Other methods, concepts or topics also appear. This does not mean the suggestion was ignored.</li>}
                      {follow.report.previouslyAcceptedNowVisible > 0 && <li>Some records were already accepted before this comparison and only became visible now; they are not follow-through evidence.</li>}
                      {(follow.report.acceptanceOrderUnknown > 0 || follow.report.limitations.includes("missing-objective-context-or-session-start")) && <li>Missing context or timing makes the sequence inconclusive.</li>}
                      {follow.report.limitations.includes("session-not-reported-after-local-display") && <li>Some sessions reportedly started before or at this suggestion; they do not establish follow-through.</li>}
                      {follow.report.limitations.includes("local-display-time-inconsistent-with-known-completion") && <li>The local display time and reported completion times do not establish a reliable sequence.</li>}
                      {follow.report.limitations.includes("familiar-questions-not-independent-improvement") && <li>Familiar questions were repeated. Those responses are not independent evidence of improvement.</li>}
                    </ul>}
                  </>}
                <p>This local comparison is kept in memory across navigation, not as a saved recommendation receipt. Reloading, closing the tab or signing out resets it. Changing topics starts a new comparison. Outside study and the student's intent remain unknown.</p>
              </aside>}
              </details>
            </article>}
  </section>;
}
