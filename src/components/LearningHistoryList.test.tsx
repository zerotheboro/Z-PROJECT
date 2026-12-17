// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LearningHistoryList from "./LearningHistoryList";
import HistoryCheckpoint from "./HistoryCheckpoint";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import { profileSessionElementId } from "../services/profileChatSources";
vi.mock("../firebase",()=>({auth:{currentUser:null}}));
beforeEach(()=>{vi.stubEnv("DEV",true);vi.stubEnv("PROD",false);vi.stubEnv("VITE_PROFILE_CHAT","mock-local");});
afterEach(()=>{cleanup();vi.unstubAllEnvs();vi.useRealTimers();});
const entries=["newest","second","third","older","oldest"];
const history=(items=entries)=><LearningHistoryList items={items} renderItem={(key,hidden)=><HistoryCheckpoint key={key} hidden={hidden} historyKey={`manual:${key}`} title={key} source="Individual Training" context="PPC" methods="Active Recall" detailLabel="View result">Recorded result</HistoryCheckpoint>}/>;
it("shows three collapsed sessions, shows all on request, then returns to three without discarding records",()=>{
  render(history());expect(screen.getAllByRole("listitem")).toHaveLength(3);expect(document.querySelectorAll(".profile-journey-step")).toHaveLength(5);
  expect([...document.querySelectorAll<HTMLDetailsElement>(".profile-checkpoint")].every(d=>!d.open)).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Show More History"}));expect(screen.getAllByRole("listitem")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button",{name:"Show Less History"}));expect(screen.getAllByRole("listitem")).toHaveLength(3);
});
it("omits the toggle when there are no extra sessions",()=>{
  render(history(entries.slice(0,3)));expect(screen.queryByRole("button",{name:"Show More History"})).toBeNull();
});
it("a new Chat citation reveals a hidden session and pulses it once while keeping the conversation open",async()=>{
  const f={id:"actual-fact",checkpoint:"manual:oldest",label:"Lab",value:.5,unit:"ratio" as const,date:null,source:"Individual Training",definition:"Saved result",provenance:{kind:"individual-training" as const,recordId:"oldest",methodName:"Active Recall"}};
  const send=vi.fn(async()=>({text:"Your recorded Lab result is 50%.",factIds:[f.id],facts:[f]}));
  render(<ProfileAssistantLayout connector={{send}} context={{ownerUid:"owner",scope:"test",facts:[],limitations:[]}}>{history()}</ProfileAssistantLayout>);
  fireEvent.click(screen.getByRole("button",{name:"AI chat"}));fireEvent.change(screen.getByLabelText("Ask about your profile"),{target:{value:"Explain my older session"}});
  vi.useFakeTimers();await act(async()=>{fireEvent.click(screen.getByRole("button",{name:"Send"}));});
  const record=document.getElementById(profileSessionElementId("manual:oldest"))!;
  expect(record.hidden).toBe(false);expect(record.querySelector("details")!.open).toBe(true);expect(record.classList.contains("profile-source-highlight")).toBe(true);
  expect(screen.getByRole("button",{name:"Show Less History"})).toBeTruthy();
  const chat=screen.getByRole("region",{name:"Ask about your learning profile"});expect(within(chat).getByText("Your recorded Lab result is 50%.")).toBeTruthy();
  act(()=>vi.advanceTimersByTime(2500));expect(record.classList.contains("profile-source-highlight")).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
});
