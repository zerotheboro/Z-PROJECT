// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomeFeatureShowcase from "./HomeFeatureShowcase";

const renderShowcase = () => render(<MemoryRouter><HomeFeatureShowcase mascot="/LOGO.png" /></MemoryRouter>);

beforeEach(() => {
  vi.stubGlobal("IntersectionObserver", undefined);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("Home feature showcase", () => {
  it("uses the existing four destinations without submitting a demo", () => {
    renderShowcase();
    expect(document.querySelector(".home-showcase__feature--ai .home-showcase__mascot")).toBeTruthy();
    expect(document.querySelector(".home-showcase__feature--explore .home-showcase__explore-mascot")).toBeNull();
    expect(screen.getByRole("link", { name: /Get your suggestion/ }).getAttribute("href")).toBe("/library#AI-recommendation");
    expect(screen.getByRole("link", { name: /Try Training/ }).getAttribute("href")).toBe("/training");
    expect(screen.getByRole("link", { name: /Explore the Library/ }).getAttribute("href")).toBe("/library");
    fireEvent.click(screen.getByRole("button", { name: "Watch" }));
    expect(screen.getByRole("link", { name: /Watch Shorts/ }).getAttribute("href")).toBe("/shorts");
    expect(screen.getByRole("button", { name: "Watch" }).getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Read" }));
    expect(screen.getByRole("button", { name: "Read" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("reveals prepared examples and replay resets each demonstration", () => {
    vi.useFakeTimers();
    renderShowcase();
    act(() => vi.advanceTimersByTime(9000));
    expect(screen.getByText("Try Active Recall")).toBeTruthy();
    expect(screen.getByText("Choices ✓")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Replay AI Suggestion demonstration" }));
    fireEvent.click(screen.getByRole("button", { name: "Replay Training demonstration" }));
    expect(screen.queryByText("Try Active Recall")).toBeNull();
    expect(screen.getByText("Choose a method")).toBeTruthy();
  });

  it("loops the full Training example after holding its final result", () => {
    vi.useFakeTimers();
    renderShowcase();
    act(() => vi.advanceTimersByTime(9000));
    expect(screen.getByText("Choices ✓")).toBeTruthy();
    act(() => vi.advanceTimersByTime(2080));
    expect(screen.getByText("Choose a method")).toBeTruthy();
  });

  it("shows complete static examples when reduced motion is preferred", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    renderShowcase();
    expect(screen.getByText("Try Active Recall")).toBeTruthy();
    expect(screen.getByText("What is scarcity?")).toBeTruthy();
    expect(screen.getByText(/Example check: “Choices”/)).toBeTruthy();
  });
});
