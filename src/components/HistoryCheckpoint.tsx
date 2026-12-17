import type { ReactNode } from "react";
import { ProfileIcon } from "./ProfileVisuals";
import { useProfileChat } from "./ProfileAssistantLayout";
import { useEffect, useRef } from "react";
import { profileSessionElementId } from "../services/profileChatSources";

/** A checkpoint is one existing history record, never an invented lesson,
 * level or independent session. Its source and missing date remain explicit. */
export default function HistoryCheckpoint({ historyKey, title, source, context, methods, detailLabel, verification = false, hidden = false, children }: {
  historyKey: string; title: string; source: string; context: string; methods: string; detailLabel: string; verification?: boolean; hidden?: boolean; children: ReactNode;
}) {
  const ask = useProfileChat();
  const element = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const reveal = () => {
      if (new URLSearchParams(window.location.hash.split("?")[1] ?? "").get("session") !== historyKey) return;
      if (element.current?.hidden) { element.current.hidden = false; element.current.dispatchEvent(new Event("edulience-profile-history-reveal", { bubbles: true })); }
      element.current?.querySelector("details")?.setAttribute("open", "");
      element.current?.scrollIntoView?.({ block: "nearest" });
    };
    reveal(); window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [historyKey]);
  return <li hidden={hidden} ref={element} id={profileSessionElementId(historyKey)} className="profile-journey-step" data-history-key={historyKey}>
    <details className="profile-checkpoint">
      <summary><span className="profile-checkpoint-node" aria-hidden="true"><ProfileIcon name="check" /></span><span className="profile-checkpoint-heading">
        <span className="profile-status-pill">{source}</span><h3>{title}</h3><span className="profile-checkpoint-context">{context}</span><span className="profile-checkpoint-methods">{methods}</span>
        <span className="profile-checkpoint-action">{detailLabel}</span>
      </span><span className="profile-checkpoint-chevron" aria-hidden="true">⌄</span></summary>
      <div className="profile-checkpoint-details">
        {verification && <p className="profile-recorded-marker"><ProfileIcon name="check" />Verification recorded <span>Separate task result; not a mastery badge.</span></p>}
        {children}
        {ask && <button type="button" className="profile-checkpoint-ask" onClick={() => ask(historyKey, title)}>Ask AI about this checkpoint</button>}
      </div>
    </details>
  </li>;
}
