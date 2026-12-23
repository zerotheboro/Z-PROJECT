import { useEffect, useRef, useState } from "react";
import LearningProfileStatus from "./LearningProfileStatus";
import TrainingStreakCard from "./TrainingStreakCard";
import type { TrainingStreakState } from "../quiz/trainingStreak";
import "./TrainingStreakProfilePanel.scss";

type ProfileAvailability = "loading" | "guest" | "no-profile" | "profile";
type Props = TrainingStreakState & {
  loading: boolean;
  error: string | null;
  onStartAssessment: () => void;
  onViewProfile: () => void;
  onLogin: () => void;
};

export default function TrainingStreakProfilePanel({ onStartAssessment, onViewProfile, onLogin, ...streak }: Props) {
  const pauseTimer = useRef<number | null>(null);
  const [availability, setAvailability] = useState<ProfileAvailability>("loading");
  const [view, setView] = useState<"streak" | "profile">("streak");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [manualPause, setManualPause] = useState(false);
  const [pageHidden, setPageHidden] = useState(document.hidden);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const hasProfile = availability === "profile";

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(media?.matches ?? false);
    const updateVisibility = () => setPageHidden(document.hidden);
    media?.addEventListener?.("change", updateMotion);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => { media?.removeEventListener?.("change", updateMotion); document.removeEventListener("visibilitychange", updateVisibility); };
  }, []);
  useEffect(() => () => { if (pauseTimer.current !== null) window.clearTimeout(pauseTimer.current); }, []);
  useEffect(() => { if (hasProfile) setView("streak"); }, [hasProfile]);
  useEffect(() => {
    if (!hasProfile || reducedMotion || hovered || focused || manualPause || pageHidden) return undefined;
    const timer = window.setTimeout(() => setView(current => current === "streak" ? "profile" : "streak"), 8_000);
    return () => window.clearTimeout(timer);
  }, [hasProfile, reducedMotion, hovered, focused, manualPause, pageHidden, view]);

  function pauseBriefly() {
    setManualPause(true);
    if (pauseTimer.current !== null) window.clearTimeout(pauseTimer.current);
    pauseTimer.current = window.setTimeout(() => { setManualPause(false); pauseTimer.current = null; }, 12_000);
  }
  function choose(next: "streak" | "profile") { setView(next); pauseBriefly(); }

  return <section className={`training-streak-card training-streak-profile-panel${hasProfile ? "" : " training-streak-profile-panel--fallback"}`} aria-label="Daily Training and Learning Profile"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false); }}
    onTouchStart={pauseBriefly}>
    {hasProfile && <div className="training-streak-profile-panel__switch" role="group" aria-label="Choose panel view">
      <button type="button" aria-pressed={view === "streak"} onClick={() => choose("streak")}>Daily Training</button>
      <button type="button" aria-pressed={view === "profile"} onClick={() => choose("profile")}>Welcome back</button>
    </div>}
    <div className="training-streak-profile-panel__view" hidden={hasProfile && view !== "streak"}><TrainingStreakCard {...streak} /></div>
    <div className="training-streak-profile-panel__view training-streak-profile-panel__profile" hidden={hasProfile && view !== "profile"}>
      <LearningProfileStatus onAvailability={setAvailability} onStartAssessment={onStartAssessment} onViewProfile={onViewProfile} onLogin={onLogin} />
    </div>
  </section>;
}
