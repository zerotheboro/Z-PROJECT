export type ReadingBlock = { kind: "paragraph"; text: string } | { kind: "list"; items: readonly string[] };
type Layout = { list?: "sentences" | "first-clauses" | "enumeration" | "changes"; prefix?: string; lastItem?: string; heading?: string };

// Source-specific section titles, not generic summaries. The second heading
// introduces the existing worked context without repeating the original note.
const sections: Readonly<Record<string, readonly [string, string]>> = {
  "1.3.1": ["The four productive resources", "Recognising the inputs"],
  "1.3.2": ["Skills and equipment", "Investing in people or machines"],
  "1.3.3": ["Factor rewards", "Follow the resource and payment flows"],
  "1.3.4": ["Specialisation and productivity", "When the production chain breaks"],
  "1.3.5": ["Enterprise and uncertainty", "Profit is not guaranteed"],
  "1.4.1": ["Market, planned and mixed economies", "Compare the allocation mechanisms"],
  "1.4.2": ["Prices, planning and trade-offs", "Signals and administrative decisions"],
  "1.5.1": ["Reading the PPC boundary", "Locate A, B and C"],
  "1.5.2": ["Opportunity cost and curve shape", "Moving along the frontier"],
  "1.5.3": ["Changes in productive capacity", "From red PPC0 to turquoise PPC1"],
  "1.5.4": ["Using existing capacity", "Inside the frontier"],
  "1.6.1": ["Scarcity, free goods and private goods", "Bread and the two classification tests"],
  "1.6.2": ["The public-good tests", "Defence, fish and pay TV"],
  "1.6.3": ["Merit goods and information", "Under-consumption in the diagram"],
  "1.6.4": ["Demerit goods and information", "Over-consumption in the diagram"],
  "2.1.1": ["Willingness and ability to buy", "Read the demand curve"],
  "2.1.2": ["From individual to market quantities", "Add horizontally at the same price"],
  "2.1.3": ["Demand determinants", "Normal and inferior responses to income"],
  "2.1.4": ["Supply determinants", "The bakery's production costs"],
  "2.1.5": ["What shifts demand?", "D-up and D-down"],
  "2.1.6": ["What shifts supply?", "S-up and S-down"],
  "2.1.7": ["Movement or shift?", "Same curve or a different curve"],
  "2.2.1": ["PED, YED and XED", "Identify the changing influence"],
  "2.2.2": ["Calculating percentage responsiveness", "Work from A to B"],
  "2.2.3": ["Signs and economic relationships", "Read the product examples"],
  "2.2.4": ["Degrees of responsiveness", "Coefficients at A, B and C"],
  "2.2.5": ["Slope is not elasticity", "Same line, different price-quantity ratios"],
  "2.2.6": ["What affects elasticity?", "Substitution and adjustment time"],
  "2.2.7": ["PED and total expenditure", "Compare the expenditure rectangles"],
  "2.2.8": ["Choosing the right estimate", "Check context before forecasting"],
  "2.3.1": ["Supply responsiveness", "Compare responses around A"],
  "2.3.2": ["Calculating PES", "A percentage-change example"],
  "2.3.3": ["Interpreting PES coefficients", "Intercepts matter"],
  "2.3.4": ["Constraints on supply", "Capacity and time to respond"],
  "2.3.5": ["Applying supply responsiveness", "Response is not the same as profit"],
  "2.4.1": ["Equilibrium, shortage and surplus", "Read E, Pe and Qe"],
  "2.4.2": ["Adjustment after a curve shift", "Four separate market changes"],
  "2.4.3": ["Linked markets", "Trace the product and input links"],
  "2.4.4": ["Rationing, signalling and incentives", "Prices and purchasing power"],
  "2.5.1": ["Consumer surplus", "Locate the turquoise CS area"],
  "2.5.2": ["Producer surplus", "Locate the yellow PS area"],
  "2.5.3": ["Surplus changes and area", "Calculate the illustrated triangles"],
  "2.5.4": ["Elasticity and surplus changes", "Specify the starting market and shock"]
};

/** Each existing objective reviewed individually. Lists are for definitions and
 * classifications; causal explanations and diagram interpretation stay prose. */
const layouts: Readonly<Record<string, Layout>> = {
  "1.3.1": { list: "first-clauses" },
  "1.3.2": { list: "sentences", heading: "Skills or equipment?" },
  "1.3.3": { list: "enumeration", prefix: "The conventional factor rewards are ", lastItem: "and profit", heading: "Factor rewards" },
  "1.3.4": {}, "1.3.5": {}, "1.4.1": { list: "sentences" }, "1.4.2": {},
  "1.5.1": {}, "1.5.2": {}, "1.5.3": { list: "changes" }, "1.5.4": {},
  "1.6.1": { list: "sentences", heading: "Scarcity and private goods" },
  "1.6.2": { list: "sentences", heading: "Public-good tests" }, "1.6.3": {}, "1.6.4": {},
  "2.1.1": {}, "2.1.2": {},
  "2.1.3": { list: "enumeration", prefix: "Demand can change with ", lastItem: "and the prices", heading: "Demand determinants" },
  "2.1.4": { list: "enumeration", prefix: "Supply can change with ", lastItem: "and production conditions", heading: "Supply determinants" },
  "2.1.5": {}, "2.1.6": {}, "2.1.7": {},
  "2.2.1": { list: "sentences", heading: "PED, YED and XED" },
  "2.2.2": { heading: "Percentage-change calculation" },
  "2.2.3": { list: "sentences", heading: "Signs and relationships" },
  "2.2.4": { list: "sentences", heading: "Degrees of responsiveness" }, "2.2.5": {},
  "2.2.6": { list: "sentences", heading: "What affects elasticity?" },
  "2.2.7": { heading: "Expenditure" }, "2.2.8": { heading: "Using estimates with care" },
  "2.3.1": {}, "2.3.2": {}, "2.3.3": { list: "sentences", heading: "Interpreting a coefficient" },
  "2.3.4": {}, "2.3.5": {}, "2.4.1": {}, "2.4.2": {},
  "2.4.3": { list: "sentences", heading: "Market links" }, "2.4.4": {},
  "2.5.1": {}, "2.5.2": {}, "2.5.3": { heading: "Calculating an area" }, "2.5.4": {}
};

const sentences = (text: string) => text.split(/(?<=[.!?])\s+(?=[A-Z0-9])/);
function paragraphs(text: string): ReadingBlock[] {
  const result: ReadingBlock[] = [];
  let current = "";
  for (const sentence of sentences(text)) {
    if (current && `${current} ${sentence}`.split(/\s+/).length > 50) {
      result.push({ kind: "paragraph", text: current }); current = "";
    }
    current = current ? `${current} ${sentence}` : sentence;
  }
  if (current) result.push({ kind: "paragraph", text: current });
  return result;
}

export function structureEconomicsPassage(objectiveId: string, source: string, continuation: string) {
  const id = objectiveId.replace("ec9708-objective-", "");
  const layout = layouts[id], section = sections[id];
  if (!layout || !section) throw new Error("Economics reading layout has not been reviewed.");
  const blocks: ReadingBlock[] = [];
  const original = sentences(source);
  if (layout.list === "changes") {
    blocks.push({ kind: "list", items: original.slice(0, 3) });
    blocks.push(...paragraphs(original.slice(3).join(" ")));
  } else if (layout.list === "sentences") blocks.push({ kind: "list", items: original });
  else if (layout.list === "first-clauses") {
    blocks.push({ kind: "list", items: original[0].split(/(?<=;)\s+/) });
    blocks.push(...paragraphs(original.slice(1).join(" ")));
  } else if (layout.list === "enumeration") {
    const prefix = layout.prefix!;
    if (!original[0].startsWith(prefix)) throw new Error("Economics enumeration source changed.");
    blocks.push({ kind: "paragraph", text: prefix.trimEnd() });
    const items = original[0].slice(prefix.length).split(/(?<=,)\s+/);
    if (layout.lastItem) {
      const last = items.pop()!, at = last.indexOf(` ${layout.lastItem}`);
      if (at < 0) throw new Error("Economics list ending changed.");
      items.push(last.slice(0, at), last.slice(at + 1));
    }
    blocks.push({ kind: "list", items });
    blocks.push(...paragraphs(original.slice(1).join(" ")));
  } else blocks.push(...paragraphs(source));
  const contextStart = blocks.length;
  blocks.push(...paragraphs(continuation));
  // Layout can never drop, reorder or silently rewrite canonical material.
  const rebuilt = blocks.flatMap(block => block.kind === "list" ? block.items : [block.text]).join(" ");
  if (rebuilt !== `${source} ${continuation}`) throw new Error("Economics reading layout changed factual content.");
  return { heading: section[0], contextHeading: section[1], contextStart, blocks };
}
