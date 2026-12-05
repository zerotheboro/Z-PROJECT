import { Children, cloneElement, createContext, isValidElement, useCallback, useContext, useId, useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import type { EconomicsLearningPassage } from "./learningPassages";
import EconomicsReadingPassage from "./EconomicsReadingPassage";

const normalized = (text: string) => text.replace(/\s+/g, " ").trim();
function sourceText(node: ReactNode): string {
  return Children.toArray(node).map(child => typeof child === "string" || typeof child === "number" ? String(child)
    : isValidElement<{ children?: ReactNode }>(child) ? sourceText(child.props.children) : "").join(" ");
}

/** Refine the existing source where it is actually rendered, retaining all of
 * its canonical wording. No second explanation or copied source block is added. */
function refineReading(node: ReactNode, passages: readonly EconomicsLearningPassage[], allowedDiagrams?: ReadonlySet<string>, seen = new Set<string>(), figures = new Set<string>(), inline = false): ReactNode {
  const hasSource = (text: string) => passages.some(passage => text.includes(passage.source));
  function textParts(text: string): ReactNode[] {
    const result: ReactNode[] = [];
    let remaining = text;
    while (remaining) {
      const matches = passages.map(passage => ({ passage, index: remaining.indexOf(passage.source) })).filter(match => match.index >= 0).sort((a, b) => a.index - b.index);
      const match = matches[0];
      if (!match) { if (remaining.trim()) result.push(inline ? remaining : <p key={`tail:${result.length}`}>{remaining}</p>); break; }
      const prefix = remaining.slice(0, match.index);
      if (prefix.trim()) result.push(inline ? prefix : <p key={`prefix:${result.length}`}>{prefix}</p>);
      const passage = match.passage;
      if (!seen.has(passage.objectiveId)) {
        seen.add(passage.objectiveId);
        if (inline) result.push(passage.text);
        else {
          const showDiagram = Boolean(passage.diagram && !figures.has(passage.diagram) && (!allowedDiagrams || allowedDiagrams.has(passage.diagram)));
          if (showDiagram) figures.add(passage.diagram!);
          result.push(<EconomicsReadingPassage key={passage.objectiveId} passage={passage} showDiagram={showDiagram} />);
        }
      }
      remaining = remaining.slice(match.index + passage.source.length);
    }
    return result;
  }
  return Children.map(node, child => {
    if (typeof child === "string") {
      return hasSource(child) ? textParts(child) : child;
    }
    if (!isValidElement<{ children?: ReactNode }>(child)) return child;
    if (child.type === "p" && typeof child.props.children === "string" && hasSource(child.props.children)) return textParts(child.props.children);
    if (child.type === "p" && typeof child.props.children === "string" && /\n\s*\n/.test(child.props.children)) {
      return child.props.children.split(/\n\s*\n/).filter(Boolean).flatMap((paragraph, index) => {
        const content = refineReading(paragraph, passages, allowedDiagrams, seen, figures, inline);
        return sourceText(content).trim() ? [cloneElement(child, { key: `${child.key ?? "passage"}:${index}` }, content)] : [];
      });
    }
    const isInline = inline || typeof child.type === "string" && ["strong", "span", "em", "label", "a"].includes(child.type);
    const content = refineReading(child.props.children, passages, allowedDiagrams, seen, figures, isInline);
    return child.type === "p" && !sourceText(content).trim() ? null : cloneElement(child, {}, content);
  });
}

const StudyContext = createContext<{
  enabled: boolean; owner?: string; register: (id: string, text: string) => () => void;
  image: ReactNode; passages: readonly EconomicsLearningPassage[]; scenarios: readonly string[]; visibleSource: string;
  diagramOwners: ReadonlyMap<string, string>;
} | null>(null);

/** Presentation only. No resumable slots or evidence fields are introduced. */
export function EconomicsStudyPanels({ enabled, image, passages, scenarios = [], children }: {
  enabled: boolean; image: ReactNode; passages: readonly EconomicsLearningPassage[]; scenarios?: readonly string[]; children: ReactNode;
}) {
  const [panels, setPanels] = useState<{ id: string; text: string }[]>([]);
  const register = useCallback((id: string, text: string) => {
    setPanels(current => current.some(panel => panel.id === id && panel.text === text) ? current : [...current.filter(panel => panel.id !== id), { id, text }]);
    return () => setPanels(current => current.filter(panel => panel.id !== id));
  }, []);
  const diagramOwners = new Map<string, string>();
  for (const passage of passages) {
    const owner = panels.find(panel => panel.text.includes(normalized(passage.source)))?.id ?? panels[0]?.id;
    if (passage.diagram && owner && !diagramOwners.has(passage.diagram)) diagramOwners.set(passage.diagram, owner);
  }
  return <StudyContext.Provider value={{ enabled, owner: panels[0]?.id, register, image, passages, scenarios,
    diagramOwners, visibleSource: normalized(panels.map(panel => panel.text).join(" ")) }}>
    {children}
  </StudyContext.Provider>;
}

export function EconomicsPassageLayout({ image, children, figureSide = "right", passages = [], allowedDiagrams }: {
  image: ReactNode; children: ReactNode; figureSide?: "left" | "right"; passages?: readonly EconomicsLearningPassage[]; allowedDiagrams?: ReadonlySet<string>;
}) {
  return <div className={`economics-study-layout${figureSide === "left" ? " economics-study-layout--left" : ""}`}>
    <div className="economics-study-illustration">{passages.length ? null : image}</div>
    <div className="economics-study-passage">{refineReading(children, passages, allowedDiagrams)}</div>
  </div>;
}

export function useEconomicsStudyPanel(children: ReactNode) {
  const context = useContext(StudyContext), id = useId();
  const register = context?.register;
  const enabled = context?.enabled === true;
  const text = normalized(sourceText(children));
  useLayoutEffect(() => enabled && register ? register(id, text) : undefined, [enabled, register, id, text]);
  if (!enabled) return children;
  // Some mnemonic activities list terms rather than complete notes. Integrate
  // the missing source paragraphs into that SAME learning-material pane once.
  // All registered panes are considered, so flashcards do not duplicate notes.
  const missing = context.owner === id ? context.passages.filter(passage => !context.visibleSource.includes(normalized(passage.source))) : [];
  const missingScenarios = context.owner === id ? context.scenarios.filter(scenario => !context.visibleSource.includes(normalized(scenario))) : [];
  const allowedDiagrams = new Set([...context.diagramOwners].filter(([, owner]) => owner === id).map(([filename]) => filename));
  return <EconomicsPassageLayout image={context.image} passages={context.passages} allowedDiagrams={allowedDiagrams}>
    {children}{missing.map(passage => <p key={passage.objectiveId}>{passage.source}</p>)}
    {missingScenarios.map(scenario => <p key={scenario}>{scenario}</p>)}
  </EconomicsPassageLayout>;
}

/** For existing custom reading panes. Adds no wrapper or styling outside an
 * active Economics instructional stage, preserving the method's own workspace. */
export function EconomicsInlineStudy({ children }: { children: ReactNode }) {
  return useEconomicsStudyPanel(children);
}
