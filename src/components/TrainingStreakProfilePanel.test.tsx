// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TrainingStreakProfilePanel from "./TrainingStreakProfilePanel";

const profile = vi.hoisted(() => ({ user: null as { displayName: string } | null, learningProfile: null as object | null, loading: false }));
vi.mock("../hooks/useUserProfile", () => ({ useUserProfile: () => profile }));
vi.mock("../services/auth", () => ({ loginWithGoogle: vi.fn() }));

const streak = { loading: false, error: null, currentStreak: 3, longestStreak: 5, lastCompletedDay: "2026-12-20", totalActiveDays: 8, completedToday: true };
const callbacks = { onStartAssessment: vi.fn(), onViewProfile: vi.fn(), onLogin: vi.fn() };
const renderPanel = () => render(<TrainingStreakProfilePanel {...streak} {...callbacks} />);

beforeEach(() => {
  profile.user = null; profile.learningProfile = null; profile.loading = false;
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("combined Training streak and profile panel", () => {
  it("keeps the signed-out prompt and real streak statistics visible", () => {
    renderPanel();
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
    expect(screen.getByText("Total active days: 8")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Discover how you learn" })).toBeTruthy();
    expect(screen.queryByRole("group", { name: "Choose panel view" })).toBeNull();
  });

  it("keeps the assessment prompt visible when signed in without a profile", () => {
    profile.user = { displayName: "Ada" };
    renderPanel();
    expect(screen.getByRole("heading", { name: "Build your learning profile" })).toBeTruthy();
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start assessment" }));
    expect(callbacks.onStartAssessment).toHaveBeenCalledTimes(1);
  });

  it("rotates qualified welcome and streak views, while manual focus pauses rotation", () => {
    vi.useFakeTimers();
    profile.user = { displayName: "Ada" }; profile.learningProfile = {};
    renderPanel();
    expect(screen.getByText("DAILY TRAINING")).toBeTruthy();
    act(() => vi.advanceTimersByTime(8_000));
    expect(screen.getByRole("heading", { name: "Welcome back, Ada" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View my profile" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retake assessment" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "View my profile" }));
    fireEvent.click(screen.getByRole("button", { name: "Retake assessment" }));
    expect(callbacks.onViewProfile).toHaveBeenCalledTimes(1);
    expect(callbacks.onStartAssessment).toHaveBeenCalledTimes(1);
    const switchToStreak = screen.getByRole("button", { name: "Daily Training" });
    fireEvent.click(switchToStreak);
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
    act(() => vi.advanceTimersByTime(11_000));
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
    fireEvent.mouseEnter(screen.getByRole("region", { name: "Daily Training and Learning Profile" }));
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
  });

  it("does not auto-rotate with reduced motion", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    profile.user = { displayName: "Ada" }; profile.learningProfile = {};
    renderPanel();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByText("Longest streak: 5 days")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Welcome back" }));
    expect(screen.getByRole("heading", { name: "Welcome back, Ada" })).toBeTruthy();
  });
});
