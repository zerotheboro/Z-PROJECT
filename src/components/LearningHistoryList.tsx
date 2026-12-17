import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/** Presentation only. Hidden sessions remain mounted and available to the
 * existing owner-scoped citation resolver; no records or reader limits change. */
export default function LearningHistoryList<T>({ items, renderItem }: { items: readonly T[]; renderItem: (item: T, hidden: boolean) => ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = root.current;
    const reveal = () => setExpanded(true);
    node?.addEventListener("edulience-profile-history-reveal", reveal);
    return () => node?.removeEventListener("edulience-profile-history-reveal", reveal);
  }, []);
  return <div ref={root} className="profile-history-window">
    <ol className="cumulative-history profile-journey" aria-label="Recorded learning journey">{items.map((item, i) => renderItem(item, !expanded && i >= 3))}</ol>
    {items.length > 3 && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "Show Less History" : "Show More History"}</button>}
  </div>;
}
