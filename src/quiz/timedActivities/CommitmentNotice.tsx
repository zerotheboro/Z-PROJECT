import { useEffect, useId, useRef } from "react";
import type { useCommitment } from "./useCommitment";

export const commitmentDisclosure = "While this timer runs, leaving this tab or browser is counted after a 1.5-second grace period. The first two interruptions show warnings; the third ends the attempt. The clock keeps running. Visibility only indicates interruption, not cheating. No camera, screen or other-tab content is accessed.";
export function CommitmentNotice({ exits, invalid, reason }: { exits: number; invalid?: boolean; reason?: string | null }) {
  return invalid ? <p role="alert">{reason ?? "This attempt is invalid. No result was scored."}</p>
    : exits > 0 ? <p role="alert">{exits === 1 ? "First interruption: please keep this tab visible while the timer runs." : "Final warning: one more confirmed interruption will end this attempt."}</p> : null;
}
export function InterruptionIndicator({ exits }: { exits: number }) {
  return <span className="commitment-interruptions" role="status" aria-live="polite">Interruptions: {Math.min(exits, 2)}/2</span>;
}

/** Reset/Delay only. The durable clock continues while this notice is open. */
export function CommitmentWarning({ monitor }: { monitor: Pick<ReturnType<typeof useCommitment>, "timer" | "warningPending" | "acknowledgeWarning"> }) {
  const dialog = useRef<HTMLDialogElement>(null), titleId = useId(), descriptionId = useId();
  const { timer, warningPending, acknowledgeWarning } = monitor;
  const title = timer?.status === "invalid" ? "Attempt invalidated" : timer?.exits === 1
    ? "Warning 1/2 — Keep this tab open." : "Final warning 2/2 — One more exit will invalidate this attempt.";
  useEffect(() => {
    const element = dialog.current;
    if (!warningPending || !element) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
    return () => { if (element.open && typeof element.close === "function") element.close(); };
  }, [warningPending, title]);
  if (!warningPending || !timer) return null;
  return <dialog ref={dialog} className="training-dialog commitment-warning" role="alertdialog" aria-modal="true"
    aria-labelledby={titleId} aria-describedby={descriptionId} onCancel={event => { event.preventDefault(); acknowledgeWarning(); }}>
    <h2 id={titleId}>{title}</h2>
    <p id={descriptionId}>{timer.status === "invalid" ? timer.reason ?? "This attempt cannot be scored. Restart from the activity to try again."
      : "Your countdown keeps running. Stay on this tab until the waiting period ends."}</p>
    <div className="training-dialog-actions"><button type="button" autoFocus onClick={acknowledgeWarning}>I understand</button></div>
  </dialog>;
}
