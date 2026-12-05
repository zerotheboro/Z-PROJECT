import { useNavigate, useLocation } from "react-router-dom";
import { lazy, Suspense, useMemo } from "react";
import NAV from "../HEADER/header";
import { useUserProfile } from "../hooks/useUserProfile";
import LatestProfileDashboard from "../components/LatestProfileDashboard";
import { ProfileIcon } from "../components/ProfileVisuals";
import { localCumulativeProfileConfig } from "../services/localCumulativeProfileConfig";
import { useManualTrainingHistory } from "../hooks/useManualTrainingHistory";
import ProfileAssistantLayout from "../components/ProfileAssistantLayout";

const LocalCumulativeProfilePage = import.meta.env.DEV
  ? lazy(() => import("./CumulativeLearningProfilePage")) : null;
const DevelopmentStudyStrategy = import.meta.env.DEV ? lazy(() => import("../components/YourStudyStrategy")) : null;

function LatestLearningProfilePage() {
  const navigate = useNavigate();
  const { user, learningProfile, loading } = useUserProfile();
  const manual = useManualTrainingHistory(user?.uid ?? null);
  const emptyContext = useMemo(() => ({ ownerUid: user?.uid ?? null, scope: "No saved learning records", facts: [],
    limitations: ["No saved results are available. No personal scores, progress or method effectiveness can be inferred."], loadedHistory: { manualIds: [], assessmentIds: [] } }), [user?.uid]);
  const strategy = user && DevelopmentStudyStrategy ? <Suspense fallback={<p role="status">Loading study strategy…</p>}>
    <DevelopmentStudyStrategy key={user.uid} ownerUid={user.uid} /></Suspense> : null;
  return <><div className="profile-workspace"><NAV />
    {loading ? <main className="cumulative-profile profile-state" id="cumulative-profile-main" tabIndex={-1} aria-busy="true">
      <span className="profile-state-icon"><ProfileIcon name="book" /></span><p className="cumulative-eyebrow">YOUR LEARNING SPACE</p>
      <p role="status">Loading your learning profile...</p><div className="profile-skeleton" aria-hidden="true"><span /><span /><span /></div>
    </main> : !user ? <main className="cumulative-profile profile-state" id="cumulative-profile-main" tabIndex={-1}>
      <span className="profile-state-icon"><ProfileIcon name="book" /></span><p className="cumulative-eyebrow">YOUR LEARNING SPACE</p>
      <h1>Sign in to view your learning profile</h1><p>Your study experiments belong to you. Sign in through Edulience to view your saved results.</p>
      <button type="button" onClick={() => navigate("/")}>Sign Up / Log In</button>
    </main> : !learningProfile && !manual.records.length && !manual.assessments?.length && !manual.loading && !manual.error ? <main className="cumulative-profile" id="cumulative-profile-main" tabIndex={-1}><ProfileAssistantLayout key={user.uid} context={emptyContext}><div className="profile-state">
      <span className="profile-state-icon"><ProfileIcon name="methods" /></span><p className="cumulative-eyebrow">EDULIENCE TRAINING</p>
      <h1>You don't have a learning profile yet.</h1><p>Complete the assessment to test different learning methods and build your personal profile.</p>
      <p>Older individual Training recorded activity only. Cumulative profile publication is not enabled for genuine accounts.</p>
      <button type="button" onClick={() => navigate("/training/assessment")}>Start assessment</button>
      <button type="button" onClick={manual.refresh}>Refresh Training history</button>
      {strategy}
    </div></ProfileAssistantLayout></main> : <LatestProfileDashboard key={user.uid} ownerUid={user.uid} profile={learningProfile} manual={{ ...manual, uid: user.uid }} cumulativeAvailable={Boolean(localCumulativeProfileConfig())} strategy={strategy} />}
  </div>
  <div className='border_footer section_border'/></>;
}

export default function LearningProfilePage() {
  const location = useLocation();
  // Preserve the verified local-only cumulative gate and the latest-snapshot escape hatch.
  if (LocalCumulativeProfilePage && localCumulativeProfileConfig() && new URLSearchParams(location.search).get("view") !== "latest") {
    return <Suspense fallback={<div className="profile-workspace"><main className="cumulative-profile profile-state" id="cumulative-profile-main" tabIndex={-1}><p role="status">Loading recorded learning evidence...</p></main></div>}><LocalCumulativeProfilePage /></Suspense>;
  }
  return <LatestLearningProfilePage />;
}
