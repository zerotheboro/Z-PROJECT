import { useState } from "react";
import { useResumableNamedRecord } from "../trainingProgressState";
import { emptyPalaceRoute, isPalaceRouteDraft } from "./memoryPalaceDraft";
import type { PalaceObjective } from "./memoryPalaceContent";
import StudyPanel from "../engines/shared/StudyPanel";
import "./EconomicsMemoryPalace.scss";

export default function EconomicsMemoryPalace({ objectives, onReady, lessonFirst = false }: { objectives: readonly PalaceObjective[]; onReady: () => void; lessonFirst?: boolean }) {
  const saved = useResumableNamedRecord<unknown>("memory-palace-route");
  const ids = objectives.flatMap(o => o.concepts.map(c => c.id));
  const [draft, setDraft] = useState(() => { const value = saved.get("route"); return isPalaceRouteDraft(value, ids) ? value : emptyPalaceRoute(); });
  function update(patch: Partial<typeof draft>) {
    const next = { ...draft, ...patch }; setDraft(next); saved.set("route", next);
  }
  const complete = Boolean(draft.setting.trim() && ids.every(id => draft.locations[id]?.trim() && draft.scenes[id]?.trim()));
  if (lessonFirst && !draft.lessonRead) return <div>
    <h2>Read the economic ideas</h2>
    <StudyPanel>{objectives.map(o => <p key={o.objectiveId}>{o.source}</p>)}</StudyPanel>
    <button type="button" onClick={() => update({ lessonRead: true })}>Build my route</button>
  </div>;
  let index = 0;
  return <div className="economics-memory-palace">
    <h2>Build your Memory Palace</h2>
    <p>Use unusual imagined scenes to recall the Economics. These are memory cues, not literal events.</p>
    <div className="palace-choices" role="group" aria-label="Memory Palace route choice">
      <button type="button" aria-pressed={draft.choice === "example"} onClick={() => update({ choice: "example", reviewed: false })}>Use this example</button>
      <button type="button" aria-pressed={draft.choice === "custom"} onClick={() => update({ choice: "custom", reviewed: false })}>Create my own</button>
    </div>
    {draft.choice === "custom" && <label className="palace-setting">Familiar setting (room names, not an address)
      <input maxLength={80} value={draft.setting} readOnly={draft.reviewed} onChange={e => update({ setting: e.target.value })} placeholder="For example, an imagined school" />
    </label>}
    {draft.choice && <>
      {draft.choice === "example" && <p>Imagine a walk from a front gate through a house and into its garden, in the numbered order.</p>}
      {draft.choice === "custom" && draft.reviewed && <p>Your route: {draft.setting}</p>}
      {objectives.map(objective => <section key={objective.objectiveId} className="palace-objective" aria-label={objective.title}>
        <h3>{objective.cue}</h3>
        <ol className="palace-stations" start={index + 1}>
          {objective.concepts.map(concept => {
            const number = ++index;
            return <li key={concept.id} className="palace-station" data-palace-concept={concept.id}>
              <h4><span className="palace-stop-number">{number}</span> {concept.target}</h4>
              {draft.choice === "custom" && !draft.reviewed ? <>
                <label>Station {number} location<input maxLength={100} value={draft.locations[concept.id] ?? ""} onChange={e => update({ locations: { ...draft.locations, [concept.id]: e.target.value } })} /></label>
                <label>Station {number} unusual mental scene<textarea maxLength={600} value={draft.scenes[concept.id] ?? ""} onChange={e => update({ scenes: { ...draft.scenes, [concept.id]: e.target.value } })} /></label>
              </> : <>
                <p><strong>Location:</strong> {draft.choice === "example" ? concept.location : draft.locations[concept.id]}</p>
                <p><strong>Imagine:</strong> {draft.choice === "example" ? concept.scene : draft.scenes[concept.id]}</p>
              </>}
              <p><strong>Remember:</strong> {concept.connection}</p>
            </li>;
          })}
        </ol>
      </section>)}
      {draft.choice === "custom" && !draft.reviewed
        ? <button type="button" disabled={!complete} onClick={() => update({ reviewed: true })}>Review my route</button>
        : <>
          {draft.choice === "custom" && <button type="button" onClick={() => update({ reviewed: false })}>Edit my route</button>}
          <button type="button" onClick={onReady}>I've pictured them</button>
        </>}
    </>}
  </div>;
}
