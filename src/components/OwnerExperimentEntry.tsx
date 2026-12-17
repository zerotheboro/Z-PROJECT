import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { auth } from "../firebase";
import { ownerPreviewAccess } from "../services/ownerExperimentPreview";
import "./OwnerExperimentEntry.scss";

export default function OwnerExperimentEntry({ uid, surface = "training" }: { uid: string; surface?: "training" | "home" }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let active = true;
    setAvailable(false);
    if (auth.currentUser?.uid !== uid || auth.currentUser.isAnonymous) return () => { active = false; };
    void ownerPreviewAccess(uid).then(result => { if (active && auth.currentUser?.uid === uid) setAvailable(result.available); })
      .catch(() => { if (active) setAvailable(false); });
    return () => { active = false; };
  }, [uid]);
  return available && auth.currentUser?.uid === uid ? <section className={surface === "home"
    ? "owner-experiment-entry owner-experiment-entry--home"
    : "training-resume-card owner-experiment-entry"} aria-label="Private experiment preview">
    <p className="owner-experiment-entry__eyebrow">PRIVATE OWNER PREVIEW</p>
    <h2>21-Day Experiment Preview</h2>
    <p>Review the proposed 21-day Economics journey with synthetic data. Your Training and Learning Profile are unaffected.</p>
    <Link to="/training/experiment-preview">Open experiment preview</Link>
  </section> : null;
}
