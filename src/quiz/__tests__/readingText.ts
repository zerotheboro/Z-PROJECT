/** Lesson text alone; semantic section headings and diagram captions are
 * navigation, not part of the versioned source or its factual continuation. */
export function readingText(root: ParentNode): string {
  return [...root.querySelectorAll(".economics-reading-objective p, .economics-reading-objective li")]
    .map(node => node.textContent).join(" ").replace(/\s+/g, " ").trim();
}
