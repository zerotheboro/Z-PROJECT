// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import LearningProfilePage from "./LearningProfilePage";

vi.mock("../HEADER/header", () => ({ default: () => <nav aria-label="Main navigation" /> }));
vi.mock("../firebase", () => ({ auth: { currentUser: null } }));
vi.mock("../hooks/useUserProfile", () => ({ useUserProfile: () => ({ user: { uid: "empty-owner" }, learningProfile: null, loading: false }) }));
vi.mock("../hooks/useManualTrainingHistory", () => ({ useManualTrainingHistory: () => ({ records: [], assessments: [], loading: false, error: null, refresh: vi.fn() }) }));
vi.mock("../services/localCumulativeProfileConfig", () => ({ localCumulativeProfileConfig: () => null }));
afterEach(() => { cleanup(); localStorage.removeItem("edulience-profile-chat-width"); });

it("keeps the actual empty-account assistant inside the same styled profile scope as saved accounts", () => {
  render(<MemoryRouter initialEntries={["/training/profile"]}><LearningProfilePage /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "You don't have a learning profile yet." })).toBeTruthy();
  const main = screen.getByRole("main");
  expect(main.classList.contains("cumulative-profile")).toBe(true);
  expect(main.querySelector(".profile-assistant-layout")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  expect(screen.getByRole("button", { name: "Collapse profile chat" }).closest(".cumulative-profile")).toBe(main);
  expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Collapse profile chat" }));
  expect(screen.queryByRole("region", { name: "Ask about your learning profile" })).toBeNull();
});
