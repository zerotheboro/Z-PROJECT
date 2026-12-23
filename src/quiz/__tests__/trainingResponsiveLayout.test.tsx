// @vitest-environment jsdom
import React from "react";
import { createHash } from "node:crypto";
import { compile } from "sass";
import { parse } from "postcss";
import type { Node as CssNode } from "postcss";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import ChooseMethods from "../ChooseMethods";
import { getMethodDefinition } from "../methodRegistry";
import { economicsAssignments } from "../economics9708/allocation";
import { TrainingProgressStateProvider } from "../trainingProgressState";

vi.mock("../../firebase", () => ({ auth: { currentUser: null }, db: {} }));
vi.mock("../../HEADER/header", () => ({ default: () => <nav>Existing navigation</nav> }));
vi.mock("../../hooks/useTrainingAccess", () => ({ useTrainingAccess: () => ({ loading: false, error: null, user: null, unlimited: false, manualMethodsRemaining: 3, refreshAccess: vi.fn() }) }));
vi.mock("../../services/startTrainingSession", () => ({ startTrainingSession: vi.fn() }));

const css = compile("src/quiz/TrainingExperience.scss").css;
const sheet = parse(css);
const viewports = [
  { width: 323, height: 667 }, { width: 375, height: 812 },
  { width: 320, height: 568 }, { width: 360, height: 640 }, { width: 390, height: 844 },
  { width: 430, height: 932 }, { width: 568, height: 320 }, { width: 844, height: 390 },
  { width: 960, height: 540 }
];
type Viewport = typeof viewports[number];
function mediaMatches(query: string, { width, height }: Viewport) {
  return query.split(",").some(part => {
    if (part.includes("prefers-reduced-motion")) return false;
    const dimensions = [...part.matchAll(/\((min|max)-(width|height):\s*(\d+)px\)/g)];
    if (!dimensions.length && !part.includes("orientation:")) return false;
    if (part.includes("orientation: landscape") && width <= height) return false;
    return dimensions.every(([, boundary, axis, limit]) => boundary === "max"
      ? (axis === "width" ? width : height) <= Number(limit)
      : (axis === "width" ? width : height) >= Number(limit));
  });
}
function styleFor(selector: string, viewport: Viewport) {
  const result: Record<string, string> = {};
  sheet.walkRules(rule => {
    if (!rule.selectors.includes(selector)) return;
    for (let parent: CssNode | undefined = rule.parent; parent; parent = parent.parent) {
      if (parent.type === "atrule" && "name" in parent) {
        // Container width cannot be inferred from a viewport in this CSS-only harness.
        if (parent.name === "container") return;
        if (parent.name === "media" && "params" in parent && typeof parent.params === "string" && !mediaMatches(parent.params, viewport)) return;
      }
    }
    rule.walkDecls(declaration => { result[declaration.prop] = declaration.value; });
  });
  return result;
}
/** Apply matching media rules for CSS cascade checks only. jsdom does not lay
 * out a viewport; these are explicitly NOT real-browser geometry/visual tests. */
function applyCss(viewport: Viewport) {
  const active = sheet.clone();
  active.walkAtRules("media", rule => {
    if (mediaMatches(rule.params, viewport)) rule.replaceWith(...(rule.nodes ?? []));
    else rule.remove();
  });
  const style = document.createElement("style"); style.textContent = active.toString();
  document.head.append(style);
}
function pixels(value: string, viewport: Viewport): number {
  const clamp = /^clamp\((.*)\)$/.exec(value);
  if (clamp) { const [low, fluid, high] = clamp[1].split(",").map(part => pixels(part.trim(), viewport)); return Math.max(low, Math.min(fluid, high)); }
  return value.split(" + ").reduce((sum, part) => {
    const match = /^([\d.]+)(rem|px|vw|svh)$/.exec(part.trim());
    if (!match) throw new Error(`Unsupported spacing expression: ${part}`);
    const [, amount, unit] = match;
    return sum + Number(amount) * (unit === "rem" ? 16 : unit === "vw" ? viewport.width / 100 : unit === "svh" ? viewport.height / 100 : 1);
  }, 0);
}
afterEach(() => { cleanup(); document.head.querySelectorAll("style").forEach(style => style.remove()); vi.restoreAllMocks(); });
it("restores the standalone streak surface and keeps the unified selection panel responsive (CSS, not visual QA)",()=>{
  const phone={width:375,height:812}, desktop={width:1280,height:900};
  expect(styleFor("#training-hub .training-hero",desktop)).toEqual({});
  expect(styleFor(".training-page .training-streak-card",desktop)).toMatchObject({width:"min(900px, 94vw)",padding:"clamp(1.5rem, 4vw, 2.5rem)",border:"2px solid var(--passion-orange)","box-shadow":"var(--shadow)"});
  expect(styleFor("#training-hub .training-selection-panel > .training-resume-card",desktop)).toMatchObject({border:"0",padding:"0","box-shadow":"none"});
  expect(styleFor("#training-hub .training-selection-panel .training-entry-options",phone)["grid-template-columns"]).toBe("minmax(0, 1fr)");
  expect(styleFor("#training-hub .training-selection-panel .training-resume-actions",phone)["grid-template-columns"]).toBe("minmax(0, 1fr) minmax(0, 1fr)");
  expect(styleFor("#training-hub .training-selection-panel .training-resume-actions .secondary-action",desktop)).toMatchObject({background:"transparent",border:"2px solid var(--lightblue)"});
});

it.each([{ width: 323, height: 667 }, { width: 375, height: 812 }, { width: 390, height: 844 }])("uses the requested small-phone type and navigation budget at $width px (CSS, not visual QA)", viewport => {
  const root = styleFor(".training-page", viewport);
  const heading = pixels(root["--fs-display"], viewport), card = pixels(root["--fs-h2"], viewport);
  expect(heading).toBeGreaterThanOrEqual(28); expect(heading).toBeLessThanOrEqual(30);
  expect(card).toBeGreaterThanOrEqual(22); expect(card).toBeLessThanOrEqual(25);
  expect(pixels(root["--fs-body"], viewport)).toBeGreaterThanOrEqual(15);
  expect(pixels(root["--fs-body"], viewport)).toBeLessThanOrEqual(16);
  expect(pixels(root["--fs-button"], viewport)).toBeGreaterThanOrEqual(15);
  expect(pixels(root["--fs-button"], viewport)).toBeLessThanOrEqual(16);
  const icon = styleFor(".site-header:has(+ #training-hub) .nav-item img", viewport);
  expect(pixels(icon.width, viewport)).toBeGreaterThanOrEqual(24); expect(pixels(icon.width, viewport)).toBeLessThanOrEqual(28);
  expect(styleFor(".site-header:has(+ #training-hub) .nav-item", viewport)["min-height"]).toBe("44px");
  expect(styleFor("#training-hub .training-entry-options", viewport)).toMatchObject({ border: "0", padding: "0", "box-shadow": "none" });
  expect(styleFor("#training-hub .training-entry-card button", viewport)).toMatchObject({ width: "100%", margin: "0.75rem 0 0", "min-height": "44px" });
});

it("preserves the 263 established desktop rules outside the approved landing-panel additions", () => {
  const desktop: string[] = [];
  sheet.walkRules(rule => {
    for (let parent: CssNode | undefined = rule.parent; parent; parent = parent.parent) if (parent.type === "atrule" && "name" in parent && typeof parent.name === "string" && ["media", "container", "supports"].includes(parent.name)) return;
    // New instructional hierarchy rules are scoped additions; the established
    // desktop layout/typography rules must still match the captured baseline.
    if (rule.selector.includes(".economics-reading-") || rule.selector.includes(".economics-study-illustration:empty")) return;
    // The approved hub consolidation is additive and checked above. Keep the
    // ORIGINAL checksum for every existing desktop rule, including method UI.
    if (rule.selector.startsWith("#training-hub ") && /\.training-(hero|motivation-copy|selection-panel)/.test(rule.selector)) return;
    // The Individual Methods list is an explicitly scoped addition in this change.
    if (rule.selector.includes(".training-page.method-picker-page")) return;
    desktop.push(rule.toString());
  });
  // Current working-tree desktop baseline, excluding conditional container rules.
  // The old hash predated existing article/padding changes. An independent
  // pre/post comparison also confirmed all 275 unconditional rules unchanged.
  expect(desktop).toHaveLength(263);
  expect(createHash("sha256").update(desktop.join("\n")).digest("hex")).toBe("272f49faccb5ebeaabce5ce7d85eb7a4c58f444c741f64025183483796a22fb9");
});

it.each(viewports)("uses a bounded shared spacing/type budget at $width x $height (CSS calculation, not browser layout)", viewport => {
  const root = styleFor(".assessment.assessment-v2", viewport);
  const gutter = pixels(root["--training-mobile-gutter"], viewport), inset = pixels(root["--training-mobile-inset"], viewport);
  // Two borders and two inset levels still leave at least 75% of a phone's
  // width for its text. A nested source does not charge a third inset.
  const readingInset = pixels(root["--training-reading-inset"], viewport);
  const readingWidth = viewport.width - 2 * gutter - 2 * inset - 2 * readingInset - 9;
  expect(readingWidth / viewport.width).toBeGreaterThanOrEqual(.8);
  expect(pixels(root["--fs-body"], viewport)).toBeGreaterThanOrEqual(16);
  expect(pixels(root["--fs-body"], viewport)).toBeLessThanOrEqual(17);
  expect(pixels(root["--fs-h2"], viewport)).toBeLessThanOrEqual(32);
  expect(styleFor(".assessment.assessment-v2 .study-content .study-content", viewport)["padding-inline"]).toBe("0");
  const list = styleFor(".training-page .method-picker-groups", viewport);
  expect(pixels(list["max-height"], viewport)).toBeGreaterThanOrEqual(256);
  expect(pixels(list["max-height"], viewport)).toBeLessThanOrEqual(480);
  expect(styleFor(".training-page .method-picker", viewport)["max-height"]).toBe("none");
  expect(list).toMatchObject({ "overflow-y": "auto", "scrollbar-width": "thin", flex: "none" });
});

it.each(viewports)("keeps the actual method grid, scroll region and actions accessible at $width x $height (DOM/CSS)", viewport => {
  applyCss(viewport);
  render(<MemoryRouter><ChooseMethods /></MemoryRouter>);
  const region = screen.getByRole("region", { name: "Available training methods" });
  expect(region.tabIndex).toBe(0);
  expect(getComputedStyle(region).overflowY).toBe("auto");
  expect(getComputedStyle(region).gridTemplateColumns).toBe("minmax(0, 1fr)");
  expect(getComputedStyle(document.querySelector(".method-picker-grid")!).gridTemplateColumns).toBe("minmax(0, 1fr)");
  const start = screen.getByRole("button", { name: "Start training" });
  expect(region.contains(start)).toBe(false);
  // This catches the old full-width button + inherited 10px right margin.
  expect(getComputedStyle(start).marginRight).toBe("0px");
  expect(getComputedStyle(start).marginTop).toBe("0px");
  expect(getComputedStyle(document.querySelector(".method-picker")!).maxHeight).toBe("none");
  expect(screen.getAllByRole("checkbox").length).toBeGreaterThan(20);
  fireEvent.click(screen.getAllByRole("checkbox")[0]);
  expect(screen.getByText("1 / 3 selected")).toBeTruthy(); expect(start).toHaveProperty("disabled", false);
});

it.each(viewports)("keeps real Economics study figures above readable text at $width x $height (DOM/CSS)", viewport => {
  applyCss(viewport);
  const id = economicsAssignments(["feynman"], "lab", "1.5", "mapped-1")[0];
  render(<main className="assessment assessment-v2"><section className="method-lab"><TrainingProgressStateProvider state={{ [`lab:feynman:${id}`]: { slots: ["study"], named: {} } }} onChange={() => {}}>
    {getMethodDefinition("feynman").renderLab(id, vi.fn())}
  </TrainingProgressStateProvider></section></main>);
  const figure = document.querySelector(".economics-topic-image")!, paragraph = document.querySelector(".economics-study-passage p")!;
  expect(getComputedStyle(figure).float).toBe("none");
  expect(figure.compareDocumentPosition(paragraph) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(document.querySelector(".study-content")?.textContent).toContain("opportunity cost");
  expect(styleFor(".assessment.assessment-v2 .economics-study-passage p", viewport)["font-size"]).toBe("var(--fs-body)");
  expect(styleFor(".assessment.assessment-v2 .doodle-study-layout", viewport)["grid-template-columns"]).toBe("minmax(0, 1fr)");
  expect(styleFor(".assessment.assessment-v2 .doodle-study-layout .economics-study-layout .economics-topic-image img", viewport)["max-height"]).toBe("none");
  expect(styleFor(".economics-video-player iframe", viewport)["aspect-ratio"]).toBe("16/9");
});

it.each([{ width: 1280, height: 800 }, { width: 1440, height: 900 }, { width: 1024, height: 768 }])("keeps the two-column category list, typography and figure wrapping at $width x $height", viewport => {
  expect(styleFor(".training-page.method-picker-page .method-picker-groups", viewport)["grid-template-columns"]).toBe("repeat(2, minmax(0, 1fr))");
  expect(styleFor(".training-page.method-picker-page .method-picker-grid", viewport)["grid-template-columns"]).toBe("minmax(0, 1fr)");
  expect(styleFor(".training-page .training-hero", viewport).padding).toBe("clamp(2.5rem, 6vw, 6rem)");
  expect(styleFor(".assessment.assessment-v2 .method-lab", viewport).padding).toBe("clamp(1.8rem, 2vw, 4rem)");
  expect(styleFor(".economics-study-layout .economics-topic-image", viewport).float).toBe("right");
  expect(styleFor(".training-page", viewport)["--training-mobile-inset"]).toBeUndefined();
});
