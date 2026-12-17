import { useMemo, useState } from "react";
import type { LearningProfile } from "../quiz/type";
import { getMethodName } from "../quiz/methodRegistry";
import { ProfileIcon, ProfileSectionSelector, ProfileSectionTitle, TaskScoreBar, validTaskScore } from "./ProfileVisuals";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import LearningOverviewCarousel from "./LearningOverviewCarousel";
import { savedProfileAssistantContext } from "../services/profileAssistantContext";
import "./CumulativeProfile.scss";
import ManualPracticeHistory from "./ManualPracticeHistory";
import type { ManualPracticeState } from "./ManualPracticeHistory";
import { buildSavedLearningProfileView } from "../quiz/savedLearningProfileView";
import type { SavedMethodAttempt } from "../quiz/savedLearningProfileView";
import type { ReactNode } from "react";

const completionLabel = (value: string | null) => value ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(value)) + " UTC" : "Completion time not recorded";
function RecordedAttempt({ attempt }: { attempt: SavedMethodAttempt }) {
  const individual = attempt.source === "individual";
  return <li className="profile-practice-result" data-history-key={attempt.historyKey}>
    <p><strong>{individual ? "Legacy individual practice" : "Saved Test Me assessment"}</strong> · {completionLabel(attempt.completedAt)}</p>
    <p>{[attempt.subject, attempt.topic].filter(Boolean).join(" / ") || "Subject and topic not recorded"}.</p>
    {attempt.lab && <TaskScoreBar label={individual ? "Individual practice task" : "Test Me Lab task"} score={attempt.lab.score} />}
    {attempt.verification && <TaskScoreBar label={individual ? "Individual follow-up task (legacy)" : "Test Me verification task"} score={attempt.verification.score} tone="coral" />}
    <p>Separate recorded task results; not an averaged method score or verified V2 evidence.</p>
  </li>;
}

/** One owner-scoped read model; the latest snapshot never stands in for all history. */
export default function LatestProfileDashboard({ profile, cumulativeAvailable, manual, ownerUid = manual?.uid ?? null, strategy }: { profile: LearningProfile | null; cumulativeAvailable: boolean; manual?: ManualPracticeState; ownerUid?: string | null; strategy?: ReactNode }) {
  const [active, setActive] = useState("learning-overview");
  const view = useMemo(() => buildSavedLearningProfileView(ownerUid, profile, manual),
    [ownerUid, profile, manual?.ownerUid, manual?.uid, manual?.records, manual?.assessments, manual?.loading, manual?.error, manual?.hasMore]);
  const chat = useMemo(() => savedProfileAssistantContext(view), [view]);
  const baseline = (score: number) => validTaskScore(score) ? `${Math.round(score * 100)}%` : "Not recorded";
  const rating = (value: number) => Number.isInteger(value) && value >= 1 && value <= 5 ? `${value}/5` : "Not recorded";
  const loaded = view.coverage !== "unavailable";
  const slides = [
    { id: "assessments", title: "Saved Test Me assessments", value: loaded ? view.counts.testMeRecords : "Not loaded", description: "Assessment sessions in your loaded history; this is not a lifetime total." },
    { id: "individual", title: "Individual Training sessions", value: loaded ? view.counts.individualSessions : "Not loaded", description: "Individual sessions in your loaded history. Follow-up results do not count as extra sessions." },
    { id: "methods", title: "Methods in the latest Test Me assessment", value: profile ? view.counts.latestSnapshotMethods : "Not recorded", description: "Methods recorded in your latest saved assessment, not all methods you have ever tried." },
    { id: "results", title: "Recorded Practice Results", value: loaded ? view.counts.observations : "Not loaded", description: "Saved Lab and follow-up results in loaded history. One training session can produce multiple results." },
    { id: "observed", title: "Strongest observed method result", value: profile?.strongestVerifiedMethod ? getMethodName(profile.strongestVerifiedMethod) : "Keep collecting evidence", description: "The strongest combined result in your saved assessment. This does not establish your best method." },
    { id: "preference", title: "Personal study-method preference", value: profile?.preferredMethod ? getMethodName(profile.preferredMethod) : "No clear preference", description: "Your stated preference, kept separate from assessment performance." }
  ];
  return <main className="cumulative-profile profile-latest" id="cumulative-profile-main" tabIndex={-1}>
    <ProfileAssistantLayout context={chat}>
      {strategy}
      <ProfileSectionSelector active={active} onSelect={setActive} showProgress={false} />

      <section id="learning-overview" aria-labelledby="latest-overview-title">
        <ProfileSectionTitle number="01" title="Learning Overview" id="latest-overview-title" description="" />
        <LearningOverviewCarousel key={ownerUid} slides={slides} />
        {view.coverage === "loading" && <p>Saved history is still loading.</p>}
        {view.coverage === "partial" && <p>Some saved history is not shown yet.</p>}
        {view.warnings.map(message => <p key={message} role="alert">{message}</p>)}
      </section>

      <section id="method-evidence" aria-labelledby="latest-methods-title">
        <ProfileSectionTitle number="02" title="Study Method Evidence" id="latest-methods-title" description="Your original task results, with your personal ratings kept separate." />
        <div className="cumulative-grid profile-method-grid">{view.methods.map((method, index) => <article className="cumulative-card profile-method-card" key={method.methodId} aria-label={`${getMethodName(method.methodId)} evidence`}>
          <div className="profile-method-heading"><span className={`profile-method-glyph tone-${index % 4}`}><ProfileIcon name="methods" /></span><span className="profile-status-pill">Source-labeled evidence</span></div>
          <h3>{getMethodName(method.methodId)}</h3>
          {method.latestSnapshot && <div className="profile-method-source" aria-label="Latest Test Me snapshot results">
            <h4>Latest Test Me snapshot</h4><p>One snapshot reference, not an extra saved session.</p>
            <TaskScoreBar label="Method Lab" score={method.latestSnapshot.labScore} /><TaskScoreBar label="Verification" score={method.latestSnapshot.verificationScore} tone="coral" />
            <details className="profile-card-details"><summary>Your ratings & context</summary><p>Self-reported confidence: {rating(method.latestSnapshot.labConfidence)} · ease: {rating(method.latestSnapshot.ease)} · willingness to use again: {rating(method.latestSnapshot.willingnessToUse)}.</p><p>These ratings are not objective performance. Different or unknown task conditions are not evidence that one method is better.</p></details>
          </div>}
          {method.individual.length > 0 && <details className="profile-card-details">
            <summary>{method.individual.length} saved individual practice session{method.individual.length === 1 ? "" : "s"}</summary>
            <div className="profile-method-source" role="region" aria-label="Legacy individual practice results">
              <h4>Individual practice · legacy</h4><p>{method.individual.length} individual practice attempt{method.individual.length === 1 ? "" : "s"} · {method.individual.length} saved session{method.individual.length === 1 ? "" : "s"} (loaded).</p>
              <p>{method.individualObservationCount} recorded task observations. Practice and follow-up tasks stay separate.</p>
              <ul className="profile-practice-attempts">{method.individual.map(attempt => <RecordedAttempt key={attempt.key} attempt={attempt} />)}</ul>
            </div>
          </details>}
          {method.assessments.length > 0 && <details className="profile-card-details"><summary>{method.assessments.length} saved Test Me assessment record{method.assessments.length === 1 ? "" : "s"} (loaded)</summary>
            <p>{method.assessmentObservationCount} recorded Test Me task observations; the latest snapshot is not another attempt.</p>
            <ul className="profile-practice-attempts">{method.assessments.map(attempt => <RecordedAttempt key={attempt.key} attempt={attempt} />)}</ul>
          </details>}
        </article>)}</div>
        {view.methods.length === 0 && <div className="profile-empty-panel"><ProfileIcon name="methods" /><h3>No readable method results yet</h3><p>{view.coverage === "loading" ? "Saved practice is still loading." : "Load saved history or complete Training to see available evidence."}</p></div>}
      </section>

      <section id="learning-history" aria-labelledby="latest-history-title">
        <ProfileSectionTitle number="03" title="Learning History" id="latest-history-title" description="Your available Test Me and individual practice history appears here. Some older records may contain less detail." />
        {profile && <div className="cumulative-card"><span className="profile-status-pill">LATEST SAVED SNAPSHOT · NOT AN ADDITIONAL HISTORY EVENT</span><h3>Test Me assessment</h3>
          <details className="profile-snapshot-details"><summary>View saved assessment details</summary><p>Memory baseline: {baseline(profile.baseline.memoryScore)}. Understanding baseline: {baseline(profile.baseline.understandingScore)}.</p><p>Methods with verification in latest snapshot: {view.counts.latestSnapshotVerified}.</p><p>Method understanding check: {baseline(profile.methodKnowledgeScore)}.</p><p>Your stated priority: {profile.priority === "realistic-use" ? "Realistic everyday use" : profile.priority === "ease" ? "Ease of use" : profile.priority === "confidence" ? "Confidence" : profile.priority === "performance" ? "Performance" : "Not recorded"}.</p></details></div>}
        {manual && <ManualPracticeHistory state={manual} view={view} />}
      </section>
    </ProfileAssistantLayout>
  </main>;
}
