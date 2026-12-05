// @vitest-environment jsdom
import { readingText } from "./readingText";
import React from "react";
import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { economicsPacks } from "../economics9708/packs";
import { mapTopicLearningContent } from "../economics9708/objectives";
import { economicsLearningPassages } from "../economics9708/learningPassages";
import { economicsPassageVisuals } from "../economics9708/passageVisuals";
import { EconomicsPassageLayout } from "../economics9708/EconomicsStudyLayout";
import { renderedMaterialText } from "../economics9708/MappedActivity";

afterEach(cleanup);
const all = economicsPacks.flatMap(pack => economicsLearningPassages(pack.topicId, mapTopicLearningContent(pack).objectives.map(o => o.id)));
const svg = (name: string) => new DOMParser().parseFromString(readFileSync(`src/image/economics9708/${name}`, "utf8"), "image/svg+xml");
const points = (line: Element) => line.getAttribute("points")!.split(" ").map(point => point.split(",").map(Number));

it("provides a reviewed structure for all 43 objectives, without shortening or reordering the text", () => {
  expect(all).toHaveLength(43);
  expect(all.filter(p => p.blocks.some(b => b.kind === "list"))).toHaveLength(15);
  for (const passage of all) {
    expect(passage.blocks.flatMap(b => b.kind === "list" ? b.items : [b.text]).join(" ")).toBe(passage.text);
    expect(passage.text).toContain(passage.source);
    for (const block of passage.blocks) if (block.kind === "paragraph") expect(block.text.split(/\s+/).length).toBeLessThanOrEqual(65);
  }
  const rewards = all.find(p => p.objectiveId.endsWith("1.3.3"))!;
  expect(rewards.blocks.find(b => b.kind === "list")?.items).toHaveLength(4);
  expect(all.filter(p => p.diagram)).toHaveLength(41);
  expect(all.filter(p => !p.diagram).map(p => p.objectiveId)).toEqual(["ec9708-objective-2.2.8", "ec9708-objective-2.5.4"]);
});

it.each(all)("keeps $objectiveId text complete after semantic markup and selective bold emphasis", passage => {
  const page = render(<EconomicsPassageLayout image={null} passages={[passage]}><p>{passage.source}</p></EconomicsPassageLayout>);
  const objective = page.container.querySelector<HTMLElement>(".economics-reading-objective")!;
  expect(objective).toBeTruthy();
  expect(objective.querySelector("h3")?.textContent).toBe(passage.heading);
  expect(objective.querySelector("h4")?.textContent).toBe(passage.contextHeading);
  expect(readingText(objective)).toContain(passage.text);
  expect(renderedMaterialText(objective).split(passage.source)).toHaveLength(2);
  expect(objective.querySelector("p > div, p > ul, p > p, strong > div")).toBeNull();
  const figure = objective.querySelector("figure");
  const firstContent = objective.querySelector("p, ul");
  if (passage.diagram) {
    expect(figure).toBeTruthy();
    expect(figure!.compareDocumentPosition(firstContent!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(figure!.querySelector("figcaption")?.textContent).toBeTruthy();
  } else expect(figure).toBeNull();
});

it("bundles 13 original geometric diagrams, not new paragraph/definition slides", () => {
  const originals = economicsPassageVisuals.filter(v => v.filename.endsWith(".svg"));
  expect(originals).toHaveLength(13);
  for (const visual of originals) {
    expect(all.some(p => p.diagram === visual.filename)).toBe(true);
    const document = svg(visual.filename);
    expect(document.querySelector("parsererror, script, image, foreignObject, a")).toBeNull();
    expect(document.querySelectorAll("polyline, polygon, circle").length).toBeGreaterThanOrEqual(4);
    expect([...document.querySelectorAll("text")].map(t => t.textContent).join(" ").split(/\s+/).length).toBeLessThan(65);
    expect(document.querySelector("title")?.textContent).toBeTruthy(); expect(document.querySelector("desc")?.textContent).toBeTruthy();
    const [, , width, height] = document.documentElement.getAttribute("viewBox")!.split(" ").map(Number);
    for (const text of document.querySelectorAll("text")) {
      expect(Number(text.getAttribute("font-size"))).toBeGreaterThanOrEqual(26);
      expect(Number(text.getAttribute("x"))).toBeLessThan(width);
      expect(Number(text.getAttribute("y"))).toBeLessThan(height);
    }
  }
});

it("plots PES 2, 1 and 0.5 at the common point, without mislabelling three origin rays", () => {
  const chart = svg("pes-responses.svg");
  const lines = [...chart.querySelectorAll('polyline[stroke-width="4"]')];
  expect(lines).toHaveLength(3);
  const coefficients = lines.map(line => {
    const [a, b] = points(line);
    // Axes use 1.8 drawing units per quantity and 15 per price unit.
    const qa = (a[0] - 80) / 1.8, qb = (b[0] - 80) / 1.8;
    const pa = (370 - a[1]) / 15, pb = (370 - b[1]) / 15;
    const dqdp = (qb - qa) / (pb - pa);
    expect(qa + dqdp * (10 - pa)).toBeCloseTo(100);
    return dqdp * 10 / 100;
  }).sort((a, b) => a - b);
  expect(coefficients).toEqual([.5, 1, 2]);
  expect(lines.filter(line => points(line)[0].every((coordinate, i) => coordinate === [80, 370][i]))).toHaveLength(1);
  expect(chart.querySelector("title")?.textContent).toContain("common point");
});

it("makes the numerical surplus regions real triangles with area 40 each", () => {
  const chart = svg("surplus-calculation.svg");
  const regions = [...chart.querySelectorAll("polygon")].filter(p => ["#c5e8e2", "#ffe6a6"].includes(p.getAttribute("fill")!));
  expect(regions).toHaveLength(2);
  for (const region of regions) {
    const polygon = points(region), xs = polygon.map(p => p[0]), ys = polygon.map(p => p[1]);
    expect((Math.max(...xs) - Math.min(...xs)) / 14).toBe(20);
    expect((Math.max(...ys) - Math.min(...ys)) / 28).toBe(4);
    expect(.5 * (Math.max(...xs) - Math.min(...xs)) / 14 * (Math.max(...ys) - Math.min(...ys)) / 28).toBe(40);
  }
});

it("adds market quantities horizontally at the same price, rather than adding prices", () => {
  const chart = svg("market-demand-sum.svg");
  const lines = [...chart.querySelectorAll('polyline[stroke-width="4"]')];
  const quantities = lines.map(line => {
    const [a, b] = points(line), fraction = (226 - a[1]) / (b[1] - a[1]);
    return (a[0] + fraction * (b[0] - a[0]) - 80) / 38;
  });
  expect(quantities).toEqual([2, 3, 5]);
  expect(quantities[0] + quantities[1]).toBe(quantities[2]);
});
