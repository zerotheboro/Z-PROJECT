import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import type { User } from "firebase/auth";
import { auth } from "../firebase";
import { useStudyStrategyEvidence } from "../hooks/useStudyStrategyEvidence";
import { recommendEconomicsStudy } from "../quiz/economics9708/studyRecommendations";
import { readIndividualStudyHandoff } from "../services/individualStudyHandoff";
import { getMethodName } from "../quiz/methodRegistry";
import { economicsCoverageManifest } from "../quiz/economics9708/packs";
import type { TrainingMethodId } from "../quiz/type";
import { rememberStudyMethodSuggestion } from "../services/studyFollowThroughSession";
import { localLearningDecisionContext, localLearningIntelligenceEnabled } from "../services/learningIntelligenceConfig";

export default function IndividualStudyGuidance({ user, disabled, limit, onUse }: {
  user: User | null; disabled: boolean; limit: number; onUse: (topic: string, method: TrainingMethodId) => void;
}) {
  const location = useLocation();
  return import.meta.env.DEV && new URLSearchParams(location.search).has("studyMethod")
    ? <OwnedGuidance key={`${user?.uid ?? "guest"}:${location.search}`} user={user} search={location.search} disabled={disabled} limit={limit} onUse={onUse} /> : null;
}
function OwnedGuidance({ user, search, disabled, limit, onUse }: { user: User | null; search: string; disabled: boolean; limit: number; onUse: (topic: string, method: TrainingMethodId) => void }) {
  const state = useStudyStrategyEvidence(user?.uid ?? "");
  const hint = readIndividualStudyHandoff(user === auth.currentUser ? user : null, search);
  const [, expire] = useState(0);
  useEffect(() => {
    if (!hint) return;
    const timer = window.setTimeout(() => expire(v => v + 1), Math.max(0, hint.expiresAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [hint?.expiresAt]);
  const source = state.data?.strategyEvidence;
  const curriculumOnly = !source && (!state.local || Boolean(state.data?.publication?.pendingSessions));
  const context = useMemo(() => {
    if (!hint?.decisionContext) return undefined;
    const refreshed = localLearningDecisionContext(source?.scope, hint.decisionContext.policy);
    return refreshed ? { ...hint.decisionContext, ...refreshed } : undefined;
  },
    [hint?.decisionContext, source]);
  const result = useMemo(() => user && hint && !state.loading && !state.error &&
    (!hint.decisionContext || localLearningIntelligenceEnabled()) &&
    (source?.ownerUid === user.uid || curriculumOnly)
    ? recommendEconomicsStudy(user.uid, hint.topicId, source?.rows ?? [], context) : null, [user, hint?.topicId, hint?.decisionContext, source, state.loading, state.error, curriculumOnly, context]);
  const r = result?.status === "recommended" ? result.recommendation : null;
  const valid = Boolean(hint && r && r.methodId === hint.methodId && (r.objectiveId ?? "") === hint.objectiveId);
  return <section className="training-resume-card" aria-label="Individual Training study suggestion">
    <h2>A next step from your Learning Profile</h2>
    {state.loading ? <p role="status">Checking your current study suggestion…</p> : !user ? <p>Sign in to confirm your own study suggestion. You can still choose normally.</p>
      : !valid ? <p>The earlier suggestion could not be confirmed. Choose your topic and methods normally; no Training allowance was used.</p>
        : <><p>Whole topic: <strong>{economicsCoverageManifest.find(t => t.id === r!.topicId)?.title}</strong>. Suggested method: <strong>{getMethodName(r!.methodId)}</strong>.</p>
          <p>Learning focus: {r!.objectiveLabel}. This focus is advisory; the existing session allocation does not lock a single objective.</p>
          <button type="button" disabled={disabled || limit < 1} onClick={() => {
            if (auth.currentUser !== user || !readIndividualStudyHandoff(user, search) || !r || !hint) return;
            rememberStudyMethodSuggestion(user, user.uid, r); onUse(hint.topicId, hint.methodId);
          }}>Use suggested topic and method</button>
          <p>Review the selection below. Only Start training uses the normal reservation flow.</p></>}
  </section>;
}
