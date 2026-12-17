import type { ProgressSeries } from "../quiz/cumulativeProfileView";

/** Presentation threshold on ALREADY qualified comparable series. This does
 * not turn raw/legacy scores into comparable or accepted evidence. */
export function displayableProgressSeries(series: ProgressSeries): boolean {
  const { group, points } = series;
  return points.length >= 3 && new Set(points.map(p => p.date)).size === points.length &&
    points.every(p => Number.isFinite(Date.parse(p.date)) && Number.isFinite(p.score) && p.score >= 0 && p.score <= 1 && p.total > 0 && p.correct >= 0 && p.correct <= p.total) &&
    Object.values(group.context).every(value => typeof value === "string" && value.length > 0) &&
    Boolean(group.protocol.assessmentVersion && group.protocol.scoringVersion && group.protocol.questionCount) &&
    group.exposure.content !== "unknown" && group.exposure.questions !== "unknown";
}
