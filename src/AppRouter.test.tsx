// @vitest-environment jsdom

import React from "react";

import {
  cleanup,
  fireEvent,
  render,
  screen
} from "@testing-library/react";
import {
  Link,
  MemoryRouter,
  Route,
  Routes
} from "react-router-dom";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

vi.mock(
  "./MIDSECTION/section_of_each_tips.jsx",
  () => ({ default: () => <p>Home page</p> })
);
vi.mock(
  "./pages/Library",
  () => ({ default: () => <p>Library page</p> })
);
vi.mock(
  "./pages/LearningProfilePage",
  () => ({ default: () => <p>Profile page</p> })
);
vi.mock(
  "./pages/Training",
  () => ({ default: () => <p>Training page</p> })
);
vi.mock(
  "./pages/Shorts",
  () => ({ default: () => <p>Shorts page</p> })
);
vi.mock(
  "./quiz/Assessment",
  () => ({ default: () => <p>Assessment page</p> })
);
vi.mock(
  "./quiz/ChooseMethods",
  () => ({ default: () => <p>Choose page</p> })
);
vi.mock("./quiz/timedActivities/PostSleepPage", () => ({
  default: ({ ownerPreview }: { ownerPreview?: boolean }) => <p>{ownerPreview ? "Owner Post-Sleep preview route" : "Post-Sleep method route"}</p>
}));

import AppRouter, {
  AppRoutes,
  normalizeLegacyProfileURL,
  ScrollToTop
} from "./AppRouter.jsx";

const scrollTo = vi.fn();

beforeEach(() => {
  scrollTo.mockReset();
  Object.defineProperty(window, "scrollTo", {
    configurable: true,
    value: scrollTo
  });
  window.history.replaceState({}, "", "/");
});

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("application routing", () => {
  it("opens the owner's legacy local Profile URL through HashRouter without losing query or history state", () => {
    vi.stubEnv("DEV", true); vi.stubEnv("PROD", false);
    window.history.replaceState({ preserved: true }, "", "/learning-profile?view=latest");
    expect(normalizeLegacyProfileURL()).toBe(true);
    render(<AppRouter />);
    expect(screen.getByText("Profile page")).toBeTruthy(); expect(screen.queryByText("Home page")).toBeNull();
    expect(window.location.pathname).toBe("/"); expect(window.location.hash).toBe("#/training/profile?view=latest");
    expect(window.history.state.preserved).toBe(true); expect(normalizeLegacyProfileURL()).toBe(false);
  });
  it("preserves existing hash navigation and unrelated local routes", () => {
    vi.stubEnv("DEV", true); vi.stubEnv("PROD", false);
    window.history.replaceState({}, "", "/learning-profile#/training/choose");
    expect(normalizeLegacyProfileURL()).toBe(false); expect(window.location.hash).toBe("#/training/choose");
    window.history.replaceState({}, "", "/library"); expect(normalizeLegacyProfileURL()).toBe(false);
  });
  it("does not rewrite production paths or activate Profile chat", () => {
    vi.stubEnv("DEV", false); vi.stubEnv("PROD", true);
    window.history.replaceState({}, "", "/learning-profile?view=latest");
    expect(normalizeLegacyProfileURL()).toBe(false); expect(window.location.pathname).toBe("/learning-profile");
  });
  it.each([
    ["/training/post-sleep?economics=1.5", "Choose page"],
    ["/training/post-sleep/preview?economics=2.2", "Owner Post-Sleep preview route"]
  ])("opens %s through the actual HashRouter", async (path, expected) => {
    vi.stubEnv("VITE_POST_SLEEP_PILOT", "local-only");
    window.history.replaceState({}, "", "/#" + path); render(<AppRouter />);
    expect(await screen.findByText(expected)).toBeTruthy();
    expect(window.location.hash).toBe(path.includes("/preview") ? "#" + path : "#/training/choose");
  });
  it("does not expose the owner preview route in production", () => {
    vi.stubEnv("DEV", false); window.history.replaceState({}, "", "/#/training/post-sleep/preview");
    render(<AppRouter />); expect(screen.getByText("Home page")).toBeTruthy();
    expect(screen.queryByText("Owner Post-Sleep preview route")).toBeNull();
  });
  it.each([
    ["/", "Home page"],
    ["/library", "Library page"],
    ["/training", "Training page"],
    ["/shorts", "Shorts page"],
    ["/training/choose", "Choose page"],
    ["/training/assessment", "Assessment page"],
    ["/training/profile", "Profile page"]
  ])("renders %s", (path, expected) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByText(expected)).toBeTruthy();
  });

  it("keeps the wildcard fallback on the home route", () => {
    render(
      <MemoryRouter initialEntries={["/missing"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByText("Home page")).toBeTruthy();
  });

  it("resets scroll after normal and nested route navigation", () => {
    render(
      <MemoryRouter initialEntries={["/library"]}>
        <ScrollToTop />
        <nav>
          <Link to="/training">Training</Link>
          <Link to="/training/choose">Choose</Link>
        </nav>
        <Routes>
          <Route path="/library" element={<p>Library</p>} />
          <Route path="/training" element={<p>Training</p>} />
          <Route path="/training/choose" element={<p>Choose</p>} />
        </Routes>
      </MemoryRouter>
    );

    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("link", {
      name: "Training"
    }));
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 0,
      left: 0,
      behavior: "auto"
    });

    scrollTo.mockClear();
    fireEvent.click(screen.getByRole("link", {
      name: "Choose"
    }));
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 0,
      left: 0,
      behavior: "auto"
    });
  });

  it("preserves intentional same-page document anchors", () => {
    const scrollIntoView = vi.fn();

    render(
      <MemoryRouter initialEntries={["/"]}>
        <ScrollToTop />
        <a href="#target-section">
          <span>Jump to section</span>
        </a>
        <div id="target-section" />
      </MemoryRouter>
    );
    const target = document.getElementById(
      "target-section"
    )!;
    Object.defineProperty(target, "scrollIntoView", {
      configurable: true,
      value: scrollIntoView
    });
    scrollTo.mockClear();

    fireEvent.click(screen.getByText("Jump to section"));

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(screen.getByText("Jump to section")).toBeTruthy();
  });

  it("loads a nested hash route under a physical deployment base path", () => {
    expect(import.meta.env.BASE_URL).toBe("/");
    window.history.replaceState(
      {},
      "",
      "/project-base/#/training/assessment"
    );

    render(<AppRouter />);

    expect(screen.getByText("Assessment page")).toBeTruthy();
    expect(window.location.pathname).toBe("/project-base/");
    expect(window.location.hash).toBe("#/training/assessment");
  });
});
