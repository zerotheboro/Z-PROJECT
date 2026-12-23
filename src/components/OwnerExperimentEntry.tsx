import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ownerPreviewAccess } from "../services/ownerExperimentPreview";
import "./OwnerExperimentEntry.scss";

type Step = "details" | "rules" | null;

export default function OwnerExperimentEntry({ surface = "training" }: { surface?: "training" | "home" }) {
  const navigate = useNavigate();
  const [available, setAvailable] = useState(false);
  const [step, setStep] = useState<Step>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let active = true;
    if (!import.meta.env.DEV || import.meta.env.PROD) return () => { active = false; };
    void ownerPreviewAccess().then(result => { if (active) setAvailable(result.available); })
      .catch(() => { if (active) setAvailable(false); });
    return () => { active = false; };
  }, []);

  function closeDialog() {
    setStep(null);
    queueMicrotask(() => triggerRef.current?.focus());
  }

  useEffect(() => {
    if (!step) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    titleRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); closeDialog(); return; }
      if (event.key !== "Tab") return;
      const buttons = Array.from(dialogRef.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])") ?? []);
      if (!buttons.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === titleRef.current)) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => { document.removeEventListener("keydown", handleKeyDown); document.body.style.overflow = previousOverflow; };
  }, [step]);

  if (!available) return null;
  return <>
    <section className={surface === "home" ? "owner-experiment-entry owner-experiment-entry--home"
      : "training-resume-card owner-experiment-entry"} aria-label="Local experiment preview invitation">
      <div className="owner-experiment-entry__copy">
        <p className="owner-experiment-entry__eyebrow">LOCAL DEVELOPMENT PREVIEW</p>
        <h2>21-Day Study Experiment</h2>
        <p>Take part in a study about how students learn through short, guided activities.</p>
        <p className="owner-experiment-entry__condition">Proposed reward after completing the study, including the delayed test. This preview does not enroll you or issue rewards.</p>
      </div>
      <div className="owner-experiment-entry__action">
        <div className="owner-experiment-entry__rewards" aria-label="Proposed completion rewards">
          <span><strong>25,000₫</strong><small>completion reward</small></span>
          <span><strong>3 months</strong><small>Premium</small></span>
        </div>
        <button type="button" ref={triggerRef} onClick={() => setStep("details")}>View details</button>
      </div>
    </section>
    {step && createPortal(<div className="owner-experiment-dialog-backdrop" onMouseDown={event => {
      if (event.target === event.currentTarget) closeDialog();
    }}>
      <section ref={dialogRef} className="owner-experiment-dialog" role="dialog" aria-modal="true"
        aria-labelledby="owner-experiment-dialog-title" aria-describedby="owner-experiment-dialog-summary">
        <div className="owner-experiment-dialog__top">
          <p className="owner-experiment-entry__eyebrow">21-DAY STUDY EXPERIMENT · PREVIEW</p>
          <button type="button" className="owner-experiment-dialog__close" onClick={closeDialog}>Close</button>
        </div>
        {step === "details" ? <>
          <h2 ref={titleRef} tabIndex={-1} id="owner-experiment-dialog-title">How the study works</h2>
          <p id="owner-experiment-dialog-summary">The study lasts 21 days. You will receive activities and clear instructions as each part begins.</p>
          <ol>
            <li>Start with an initial assessment.</li>
            <li>Work through the scheduled study activities.</li>
            <li>Complete an immediate assessment and a later delayed assessment.</li>
          </ol>
          <p>In the planned study, the full schedule and materials would appear when relevant. This preview assigns no topics. The proposed reward follows completion of the whole study, including the delayed test.</p>
          <p className="owner-experiment-dialog__note">Participation would be voluntary. Data use, school approval and any required parent or guardian consent must be settled before real enrollment.</p>
          <div className="owner-experiment-dialog__actions"><button type="button" onClick={() => setStep("rules")}>Next</button></div>
        </> : <>
          <h2 ref={titleRef} tabIndex={-1} id="owner-experiment-dialog-title">Study rules</h2>
          <p id="owner-experiment-dialog-summary">These draft rules are for review. No one is enrolled through this preview.</p>
          <ul>
            <li>Follow the instructions shown during each activity.</li>
            <li>Complete activities within their assigned windows.</li>
            <li>Answer assessments independently and honestly.</li>
            <li>Complete the delayed test to qualify for the proposed reward.</li>
            <li>If an activity window is missed, it is recorded as missed. Make-up and partial-reward rules still need owner review.</li>
            <li>Taking part is voluntary. You can stop participating.</li>
          </ul>
          <div className="owner-experiment-dialog__actions">
            <button type="button" className="owner-experiment-dialog__secondary" onClick={() => setStep("details")}>Back</button>
            <button type="button" onClick={() => navigate("/training/experiment-preview")}>Continue to preview</button>
          </div>
        </>}
      </section>
    </div>, document.body)}
  </>;
}
