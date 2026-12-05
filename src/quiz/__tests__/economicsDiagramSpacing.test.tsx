// @vitest-environment jsdom
import React from "react";
import { compile } from "sass";
import { parse } from "postcss";
import { afterEach, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { economicsPacks } from "../economics9708/packs";
import { mapTopicLearningContent } from "../economics9708/objectives";
import { economicsLearningPassages } from "../economics9708/learningPassages";
import { EconomicsPassageLayout } from "../economics9708/EconomicsStudyLayout";
import { readingText } from "./readingText";

const css = compile("src/quiz/TrainingExperience.scss").css;
const sheet = parse(css);
const all = economicsPacks.flatMap(pack => economicsLearningPassages(pack.topicId, mapTopicLearningContent(pack).objectives.map(o => o.id)));
const ordinary = ".assessment.assessment-v2 .economics-study-layout:not(:where(.doodle-study-layout *))";

/** Select explicit container/media rules for CSS cascade assertions. Widths
 * here are inputs, not jsdom geometry measurements or browser screenshots. */
function applyRules(containerRem: number, viewport: number, includeCorrection = true) {
  const active = sheet.clone();
  if (!includeCorrection) active.walkRules(rule => { if (rule.selector.startsWith(ordinary)) rule.remove(); });
  active.walkAtRules("container", rule => {
    const limit = /economics-reading \(max-width: ([\d.]+)rem\)/.exec(rule.params);
    if (limit && containerRem <= Number(limit[1])) rule.replaceWith(...(rule.nodes ?? []));
    else rule.remove();
  });
  active.walkAtRules("media", rule => {
    const match = /\(max-width: (\d+)px\)/.exec(rule.params);
    if (match && viewport <= Number(match[1]) && !rule.params.includes("min-width") && !rule.params.includes("orientation")) rule.replaceWith(...(rule.nodes ?? []));
    else rule.remove();
  });
  const style = document.createElement("style"); style.textContent = active.toString(); document.head.append(style);
}
function fixture(id: string, doodle = false) {
  const passage = all.find(p => p.objectiveId === `ec9708-objective-${id}`)!;
  const page = render(<div className="assessment assessment-v2"><div className={doodle ? "doodle-study-layout" : undefined}>
    <div className="study-content"><EconomicsPassageLayout image={null} passages={[passage]}><p>{passage.source}</p></EconomicsPassageLayout></div>
  </div></div>);
  return { page, passage, objective: page.container.querySelector<HTMLElement>(".economics-reading-objective")! };
}
afterEach(() => { cleanup(); document.head.querySelectorAll("style").forEach(s => s.remove()); });

it("reproduces the original forced clearance and removes it without changing paragraph/list adjacency", () => {
  applyRules(60, 1280, false);
  const { objective } = fixture("1.3.3");
  const intro = objective.querySelector("p")!, list = objective.querySelector("ul")!, heading = objective.querySelector("h4")!;
  expect(intro.nextElementSibling).toBe(list);
  expect(getComputedStyle(list).clear).toBe("both");
  expect(getComputedStyle(heading).clear).toBe("both");
  document.head.querySelectorAll("style").forEach(s => s.remove());
  applyRules(60, 1280);
  expect(intro.nextElementSibling).toBe(list);
  expect(getComputedStyle(list).clear).toBe("none");
  expect(getComputedStyle(heading).clear).toBe("none");
});

it.each(["1.3.1", "1.3.3", "1.3.5", "2.1.3", "2.2.1", "2.2.4"])("does not force %s introductions, lists or context headings beneath a tall desktop figure (CSS/DOM)", id => {
  applyRules(60, 1280);
  const { objective } = fixture(id);
  expect(getComputedStyle(objective.querySelector("h4")!).clear).toBe("none");
  for (const list of objective.querySelectorAll("ul")) expect(getComputedStyle(list).clear).toBe("none");
  expect(getComputedStyle(objective.querySelector("figure")!).cssFloat).toBe("right");
});

it.each([{ width: 320, reading: 17 }, { width: 390, reading: 21 }, { width: 430, reading: 24 }, { width: 844, reading: 40 }, { width: 1024, reading: 44 }])("stacks figures when the actual reading pane is narrow at viewport $width (CSS cascade)", ({ width, reading }) => {
  applyRules(reading, width);
  const { objective } = fixture("1.3.3");
  const figure = objective.querySelector("figure")!;
  expect(getComputedStyle(figure).cssFloat).toBe("none");
  expect(figure.compareDocumentPosition(objective.querySelector("p")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(objective.querySelector("p")!.nextElementSibling?.tagName).toBe("UL");
  expect(figure.querySelector("figcaption")).toBeTruthy();
  expect(getComputedStyle(objective.querySelector("ul")!).clear).toBe("none");
});

it("uses available reading width, keeps float containment, and adds no fixed height, columns or positioning tricks", () => {
  const rules: Record<string, string>[] = [];
  sheet.walkRules(rule => {
    if (!rule.selector.startsWith(ordinary)) return;
    const props: Record<string, string> = {}; rule.walkDecls(d => { props[d.prop] = d.value; }); rules.push(props);
  });
  expect(rules.some(p => p["container-name"] === "economics-reading" && p["container-type"] === "inline-size")).toBe(true);
  expect(rules.some(p => p.clear === "none")).toBe(true);
  for (const rule of rules) {
    expect(rule).not.toHaveProperty("height"); expect(rule).not.toHaveProperty("min-height");
    expect(rule).not.toHaveProperty("grid-template-columns"); expect(rule).not.toHaveProperty("position");
    expect(Object.values(rule).join(" ")).not.toMatch(/-\d(?:px|rem)/);
  }
  expect(css).toContain(".economics-reading-objective {\n  display: flow-root;");
});

it("leaves specialized Doodling rules outside this correction", () => {
  applyRules(40, 1280, false);
  const { objective } = fixture("1.3.3", true);
  const snapshot = () => ["ul", "h4", "figure"].map(selector => {
    const style = getComputedStyle(objective.querySelector(selector)!);
    return [style.clear, style.cssFloat, style.width, style.margin, style.display];
  });
  const before = snapshot();
  document.head.querySelectorAll("style").forEach(s => s.remove());
  applyRules(40, 1280);
  expect(objective.matches(`${ordinary} .economics-reading-objective`)).toBe(false);
  expect(snapshot()).toEqual(before);
});

it.each(all)("audits $objectiveId for unchanged content, diagram order, captions and adjacent paragraph/list markup", passage => {
  const { objective } = fixture(passage.objectiveId.replace("ec9708-objective-", ""));
  expect(readingText(objective)).toBe(passage.text);
  expect(objective.querySelector("h3")?.textContent).toBe(passage.heading);
  expect(objective.querySelector("h4")?.textContent).toBe(passage.contextHeading);
  expect(objective.querySelectorAll("figure")).toHaveLength(passage.diagram ? 1 : 0);
  expect(objective.querySelectorAll("figure > figcaption")).toHaveLength(passage.diagram ? 1 : 0);
  for (const [i, block] of passage.blocks.entries()) if (block.kind === "list" && i && passage.blocks[i - 1].kind === "paragraph") {
    const list = [...objective.querySelectorAll("ul")][passage.blocks.slice(0, i).filter(b => b.kind === "list").length];
    expect(list.previousElementSibling?.tagName).toBe("P");
  }
});
