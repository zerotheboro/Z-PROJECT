import { Fragment } from "react";
import type { ReactNode } from "react";
import EconomicsPassageImages from "./EconomicsPassageImages";
import type { EconomicsLearningPassage } from "./learningPassages";

// Match only at existing whitespace boundaries. Formatting must not insert
// spaces into words/punctuation or change versioned source presentation text.
const terms = /(^|\s)(physical capital|human capital|opportunity cost|consumer surplus|producer surplus|effective demand|market demand|division of labour|non-excludable|non-rival|excludable|rival|enterprise|labour|land|PED|YED|XED|PES|PPC)(?=\s|$)/gi;
function emphasize(text: string): ReactNode[] {
  const result: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(terms)) {
    const start = match.index + match[1].length;
    result.push(text.slice(cursor, start), <strong key={start}>{match[2]}</strong>);
    cursor = start + match[2].length;
  }
  result.push(text.slice(cursor));
  return result;
}

/** One unboxed piece of the existing article. No separate visual explanation,
 * summary, evidence claim or interactive study step is introduced. */
export default function EconomicsReadingPassage({ passage, showDiagram }: {
  passage: EconomicsLearningPassage; showDiagram: boolean;
}) {
  return <div className="economics-reading-objective" data-reading-objective={passage.objectiveId}>
    {passage.heading && <h3 className="economics-reading-heading">{passage.heading}</h3>}
    {showDiagram && <EconomicsPassageImages passages={[passage]} />}
    {passage.blocks.map((block, index) => <Fragment key={index}>
      {index === passage.contextStart && <h4 className="economics-reading-context-heading">{passage.contextHeading}</h4>}
      {block.kind === "list"
        ? <ul>{block.items.map((item, i) => <li key={i}>{emphasize(item)}</li>)}</ul>
        : <p>{emphasize(block.text)}</p>}
    </Fragment>)}
  </div>;
}
