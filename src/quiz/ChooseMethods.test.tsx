// @vitest-environment jsdom

import React from "react";

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within
} from "@testing-library/react";

import {
  MemoryRouter,
  Route,
  Routes,
  useLocation
} from "react-router-dom";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const accessMocks = vi.hoisted(() => ({
  state: {
    loading: false,
    error: null as string | null,
    user: null,
    plan: "free" as "free" | "premium",
    unlimited: false,
    testMeUsed: 0,
    testMeLimit: 1,
    testMeRemaining: 1 as number | null,
    manualMethodsUsed: 0,
    manualMethodsLimit: 3,
    manualMethodsRemaining: 3 as number | null,
    refreshAccess: vi.fn()
  },
  start: vi.fn()
}));

it("keeps first/last native method controls in the focusable scroll region and actions outside it", () => {
  render(<MemoryRouter><ChooseMethods /></MemoryRouter>);
  const list = screen.getByRole("region", { name: "Available training methods" });
  expect(list.getAttribute("tabindex")).toBe("0");
  const cards = within(list).getAllByRole("checkbox");
  expect(cards).toHaveLength(methodDefinitions.length);
  const first = cards[0], last = cards[cards.length - 1];
  expect(last.tagName).toBe("BUTTON"); last.focus(); expect(document.activeElement).toBe(last);
  fireEvent.click(last); expect(last.getAttribute("aria-checked")).toBe("true");
  fireEvent.click(first); expect(first.getAttribute("aria-checked")).toBe("true");
  expect(screen.getByText("2 / 3 selected")).toBeTruthy();
  fireEvent.click(last); expect(last.getAttribute("aria-checked")).toBe("false");
  expect(list.contains(screen.getByRole("button", { name: "Start training" }))).toBe(false);
  expect(list.contains(screen.getByRole("button", { name: "Back to training" }))).toBe(false);
  expect(list.contains(screen.getByRole("heading", { name: "Train your way" }))).toBe(false);
});

import {
  methodDefinitions
} from "./methodRegistry";

import type {
  ManualTrainingState
} from "./trainingSession";

vi.mock("../HEADER/header", () => ({
  default: () => <nav>Navigation</nav>
}));

vi.mock("../hooks/useTrainingAccess", () => ({
  useTrainingAccess: () => accessMocks.state
}));

vi.mock("../services/startTrainingSession", () => ({
  startTrainingSession: accessMocks.start
}));

import ChooseMethods from "./ChooseMethods";
import { economicsMethodGap } from "./economics9708/methodContentMapping";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  accessMocks.state.loading = false;
  accessMocks.state.error = null;
  accessMocks.state.user = null;
  accessMocks.state.plan = "free";
  accessMocks.state.unlimited = false;
  accessMocks.state.manualMethodsRemaining = 3;
  accessMocks.state.refreshAccess.mockReset();
  accessMocks.start.mockReset();
  accessMocks.start.mockResolvedValue({
    sessionId: "session-0001"
  });
});

function AssessmentDestination() {
  const location = useLocation();
  const state =
    location.state as ManualTrainingState;

  return (
    <div>
      <p>Manual assessment route</p>
      <p>{location.search}</p>
      <p>
        {state.selectedMethods.join(",")}
      </p>
    </div>
  );
}

function renderPicker() {
  return render(
    <MemoryRouter
      initialEntries={[
        "/training/choose"
      ]}
    >
      <Routes>
        <Route
          path="/training/choose"
          element={<ChooseMethods />}
        />
        <Route
          path="/training/assessment"
          element={
            <AssessmentDestination />
          }
        />
        <Route
          path="/training"
          element={<p>Training route</p>}
        />
      </Routes>
    </MemoryRouter>
  );
}

function methodCheckbox(name: string) {
  return screen.getByRole(
    "checkbox",
    { name: new RegExp(name, "i") }
  );
}

describe("manual method picker", () => {
  it("expands details independently and keeps a selected row identifiable when collapsed", () => {
    renderPicker();
    const select = methodCheckbox("Active Recall");
    const row = select.closest(".method-picker-row") as HTMLElement;
    const details = row.querySelector(".method-picker-details") as HTMLElement;
    const expand = within(row).getByRole("button", { name: "Show details for Active Recall" });
    expect(details.hasAttribute("hidden")).toBe(true);
    expect(expand.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(expand);
    expect(select.getAttribute("aria-checked")).toBe("false");
    expect(details.hasAttribute("hidden")).toBe(false);
    expect(expand.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(select);
    fireEvent.click(expand);
    expect(details.hasAttribute("hidden")).toBe(true);
    expect(row.classList.contains("selected")).toBe(true);
    expect(within(row).getByText("Selected")).toBeTruthy();
  });
  it("keeps canonical descriptions on disabled Economics cards, with separate name badges and explanations", () => {
    renderPicker();
    fireEvent.change(screen.getByRole("combobox", { name: "Training subject" }), { target: { value: "9708" } });
    for (const method of methodDefinitions) {
      const option = methodCheckbox(method.name), disabled = Boolean(economicsMethodGap(method.id));
      expect(option).toHaveProperty("disabled", disabled);
      const row = option.closest(".method-picker-row") as HTMLElement;
      const details = row.querySelector(".method-picker-details") as HTMLElement;
      expect(details.hasAttribute("hidden")).toBe(true);
      fireEvent.click(within(row).getByRole("button", { name: `Show details for ${method.name}` }));
      expect(details.hasAttribute("hidden")).toBe(false);
      expect(details.querySelector(".method-picker-description")?.textContent).toBe(method.introduction.description);
      expect(option.querySelector(".method-picker-name strong")?.textContent).toBe(method.name);
      expect(option.getAttribute("aria-checked")).toBe("false");
      expect(option.querySelector(".method-availability-badge")?.textContent ?? null).toBe(disabled ? "Unavailable" : null);
      expect(details.querySelector(".method-availability-message")?.textContent ?? null).toBe(disabled ? "Not available for this Economics topic yet." : null);
      if (disabled) { fireEvent.click(option); expect(option.getAttribute("aria-checked")).toBe("false"); }
    }
    expect(screen.getByText("0 / 3 selected")).toBeTruthy(); expect(accessMocks.start).not.toHaveBeenCalled();
  });
  it.each(["1.3", "1.4", "1.5", "1.6", "2.1", "2.2", "2.3", "2.4", "2.5"])("allows Doodling selection and startup for %s with normal owner-approved video eligibility", async topic => {
    renderPicker();
    fireEvent.change(screen.getByRole("combobox", { name: "Training subject" }), { target: { value: "9708" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Economics topic" }), { target: { value: topic } });
    const doodle = methodCheckbox("the Doodle effect"), video = methodCheckbox("2X video speed");
    expect(doodle).toHaveProperty("disabled", false);
    expect(doodle.querySelector(".method-availability-badge")).toBeNull();
    expect(video).toHaveProperty("disabled", false);
    expect(video.querySelector(".method-availability-badge")).toBeNull();
    fireEvent.click(doodle);
    expect(doodle.getAttribute("aria-checked")).toBe("true");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Start training" })); });
    expect(accessMocks.start).toHaveBeenCalledTimes(1);
    expect(accessMocks.start).toHaveBeenCalledWith(expect.objectContaining({ mode: "manual", methodIds: ["doodle-effect"], economicsTopicId: topic }));
  });
  it("passes the selected Economics topic through the actual individual-method entry", async () => {
    renderPicker();
    fireEvent.change(screen.getByRole("combobox",{name:"Training subject"}),{target:{value:"9708"}});
    fireEvent.change(screen.getByRole("combobox",{name:"Economics topic"}),{target:{value:"2.5"}});
    fireEvent.click(methodCheckbox("Active Recall"));
    await act(async () => { fireEvent.click(screen.getByRole("button",{name:"Start training"})); });
    expect(accessMocks.start).toHaveBeenCalledWith(expect.objectContaining({mode:"manual",methodIds:["active-recall"],economicsTopicId:"2.5"}));
  });
  it("renders every registry method and starts disabled", () => {
    renderPicker();

    expect(
      screen.getAllByRole("checkbox")
    ).toHaveLength(
      methodDefinitions.length
    );
    expect(
      screen.getByText("0 / 3 selected")
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Start training"
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true);
  });

  it("groups methods by their existing registry categories", () => {
    renderPicker();

    const categories = Array.from(
      new Set(
        methodDefinitions.map(
          definition =>
            definition.category
        )
      )
    );

    categories.forEach(category => {
      expect(
        screen.getByRole("heading", {
          name: category
        })
      ).toBeTruthy();
    });

    const memoryGroup =
      screen
        .getByRole("heading", {
          name: "memory"
        })
        .closest("section");

    expect(memoryGroup).not.toBeNull();
    expect(
      within(
        memoryGroup as HTMLElement
      ).getByRole("checkbox", {
        name: /Active Recall/i
      })
    ).toBeTruthy();
  });

  it("selects one, two, or three methods, supports deselection, and blocks a fourth", () => {
    renderPicker();

    const activeRecall =
      methodCheckbox("Active Recall");
    const feynman =
      methodCheckbox("Feynman Technique");
    const cornell =
      methodCheckbox("Cornell Notes");
    const interleaving =
      methodCheckbox("Interleaving");

    fireEvent.click(activeRecall);
    expect(
      screen.getByText("1 / 3 selected")
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Start training"
        }) as HTMLButtonElement
      ).disabled
    ).toBe(false);

    fireEvent.click(feynman);
    expect(
      screen.getByText("2 / 3 selected")
    ).toBeTruthy();

    fireEvent.click(cornell);
    expect(
      screen.getByText("3 / 3 selected")
    ).toBeTruthy();

    fireEvent.click(interleaving);
    expect(
      screen.getByText(
        "You can choose up to 3 methods."
      )
    ).toBeTruthy();
    expect(
      interleaving.getAttribute(
        "aria-checked"
      )
    ).toBe("false");

    fireEvent.click(feynman);
    expect(
      screen.getByText("2 / 3 selected")
    ).toBeTruthy();
    expect(
      feynman.getAttribute("aria-checked")
    ).toBe("false");
  });

  it("passes the selected registry IDs into manual assessment state", async () => {
    renderPicker();

    fireEvent.click(
      methodCheckbox("Active Recall")
    );
    fireEvent.click(
      methodCheckbox("Cornell Notes")
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: "Start training"
      })
    );

    expect(
      await screen.findByText(
        "Manual assessment route"
      )
    ).toBeTruthy();
    expect(
      screen.getByText(
        "?mode=manual&resume=session-0001"
      )
    ).toBeTruthy();
    expect(
      screen.getByText(
        "active-recall,cornell"
      )
    ).toBeTruthy();
  });

  it("limits selection to the remaining daily method count", () => {
    accessMocks.state.manualMethodsRemaining = 1;
    renderPicker();

    fireEvent.click(methodCheckbox("Active Recall"));
    fireEvent.click(methodCheckbox("Feynman Technique"));

    expect(screen.getByRole("alert").textContent)
      .toBe("You have 1 method test remaining today.");
    expect(methodCheckbox("Active Recall").getAttribute(
      "aria-checked"
    )).toBe("true");
    expect(methodCheckbox("Feynman Technique").getAttribute(
      "aria-checked"
    )).toBe("false");
  });

  it("reuses the pending session ID when manual startup is retried", async () => {
    accessMocks.start
      .mockRejectedValueOnce(
        new Error("Network interrupted")
      )
      .mockResolvedValueOnce({
        sessionId: "session-0001"
      });
    renderPicker();

    fireEvent.click(methodCheckbox("Active Recall"));
    fireEvent.click(screen.getByRole("button", {
      name: "Start training"
    }));
    await screen.findByText("Network interrupted");
    fireEvent.click(screen.getByRole("button", {
      name: "Start training"
    }));

    expect(await screen.findByText("Manual assessment route"))
      .toBeTruthy();
    expect(accessMocks.start).toHaveBeenCalledTimes(2);
    expect(accessMocks.start.mock.calls[1][0].sessionId)
      .toBe(accessMocks.start.mock.calls[0][0].sessionId);
  });
});
