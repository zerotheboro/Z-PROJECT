// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import LatestProfileDashboard from "./LatestProfileDashboard";
import CumulativeProfileDashboard from "./CumulativeProfileDashboard";
import { displayableProgressSeries } from "./profileProgressVisibility";
import type { ManualPracticeState } from "./ManualPracticeHistory";
import { savedProfileConsistencyFixture } from "../../test-support/savedProfileConsistencyFixture";
import { completedSession } from "../quiz/__tests__/learningEvidenceFixtures";
import { profileView } from "../quiz/__tests__/cumulativeProfileViewFixtures";
afterEach(cleanup);
function latest(overrides: Partial<ManualPracticeState> = {}) {
  const fixture = savedProfileConsistencyFixture();
  const manual: ManualPracticeState = { uid: "consistency-student", records: fixture.records, assessments: fixture.page.assessments,
    loading: false, error: null, hasMore: false, loadMore: vi.fn(), refresh: vi.fn(), ...overrides };
  render(<MemoryRouter><LatestProfileDashboard profile={fixture.profile} manual={manual} cumulativeAvailable={false} strategy={<div data-testid="strategy">Existing strategy</div>} /></MemoryRouter>);
  return fixture;
}
it("replaces the hero with one existing strategy above all six overview slides and hides unsupported progress",()=>{
  const fixture=latest();const overview=screen.getByRole("region",{name:"Learning Overview"});
  const values=[...overview.querySelectorAll(".profile-overview-value")].map(e=>e.textContent);
  expect(values.slice(0,4)).toEqual(["1","2",String(fixture.profile.methodEvidence.length),"10"]);
  expect(overview.querySelectorAll('[aria-roledescription="slide"]')).toHaveLength(6);
  expect(within(overview).getByText("Recorded Practice Results")).toBeTruthy();
  expect(within(overview).getByText(/One training session can produce multiple results/)).toBeTruthy();
  expect(screen.getAllByTestId("strategy")).toHaveLength(1);
  expect(document.querySelector(".profile-content")?.firstElementChild).toBe(screen.getByTestId("strategy"));
  expect(within(overview).queryByTestId("strategy")).toBeNull();
  expect(document.querySelector(".cumulative-hero")).toBeNull();
  expect(screen.queryByRole("heading", { name: "Your Learning Profile" })).toBeNull();
  expect(screen.queryByRole("link", { name: /Try another assessment/ })).toBeNull();
  expect([...document.querySelectorAll(".profile-content > section")].map(section=>section.id)).toEqual(["learning-overview","method-evidence","learning-history"]);
  expect(overview.querySelectorAll(".profile-section-heading p")).toHaveLength(1);
  expect(screen.queryByRole("region",{name:"Progress Over Time"})).toBeNull();expect(screen.queryByText("Not enough comparable results yet.")).toBeNull();
  expect(screen.queryByRole("link",{name:/^Progress/})).toBeNull();
  expect(screen.getByText("Memory baseline: 50%. Understanding baseline: 50%.").closest("details")?.open).toBe(false);
  expect(within(screen.getByRole("region",{name:"Saved Training history"})).getAllByRole("listitem")).toHaveLength(3);
});
it.each([{hasMore:true},{loading:true},{error:"Some history could not be loaded."},{ownerUid:"another-student"}])("never displays a legacy or unavailable trend: %j",overrides=>{
  latest(overrides);expect(screen.queryByRole("region",{name:"Progress Over Time"})).toBeNull();
  if(overrides.ownerUid)expect([...document.querySelectorAll(".profile-overview-value")].slice(0,2).map(e=>e.textContent)).toEqual(["Not loaded","Not loaded"]);
});
it("hides the entire cumulative progress section for insufficient or unauthorized coverage",()=>{
  const view=profileView([completedSession()]);
  const props={data:{...view,pending:[],browserStorageVerified:true},refresh:vi.fn()};
  const page=render(<MemoryRouter><CumulativeProfileDashboard {...props}/></MemoryRouter>);
  expect(screen.queryByRole("region",{name:"Progress Over Time"})).toBeNull();
  expect(screen.getByText("Recorded completed sessions").nextElementSibling?.textContent).toBe("1");
  page.rerender(<MemoryRouter><CumulativeProfileDashboard {...props} data={{...props.data,coverageComplete:false}}/></MemoryRouter>);
  expect(screen.queryByRole("region",{name:"Progress Over Time"})).toBeNull();
});
it("retains exact chart values only for at least three distinct dated, already comparable observations",()=>{
  const sessions=[0,1,2,3].map(i=>completedSession({id:`chart-${i}`,correct:Math.min(i+1,4),date:`2026-10-${19+i}T10:00:00Z`}));
  const view=profileView(sessions),visible=view.progress.filter(displayableProgressSeries);expect(visible.length).toBeGreaterThan(0);
  render(<MemoryRouter><CumulativeProfileDashboard data={{...view,pending:[],browserStorageVerified:true}} refresh={vi.fn()}/></MemoryRouter>);
  const progress=within(screen.getByRole("region",{name:"Progress Over Time"}));expect(progress.getAllByRole("img")).toHaveLength(visible.length);
  for(const series of visible) for(const point of series.points)expect(progress.getAllByText(`${Math.round(point.score*100)}%`).length).toBeGreaterThan(0);
  const series=visible[0];
  expect(displayableProgressSeries({...series,points:series.points.slice(0,2)})).toBe(false);
  expect(displayableProgressSeries({...series,points:series.points.map(p=>({...p,date:series.points[0].date}))})).toBe(false);
  expect(displayableProgressSeries({...series,group:{...series.group,context:{...series.group.context,contentVersion:null}}})).toBe(false);
});
