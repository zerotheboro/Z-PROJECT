// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => vi.fn());
vi.mock("../services/ownerExperimentPreview", () => ({ ownerPreviewAccess: access }));
import OwnerExperimentEntry from "./OwnerExperimentEntry";

afterEach(() => { cleanup(); access.mockReset(); });
describe("local experiment entry", () => {
  it("appears when the local preview endpoint is available", async () => {
    access.mockResolvedValue({ available: true, previewOnly: true });
    render(<MemoryRouter><OwnerExperimentEntry surface="home" /></MemoryRouter>);
    expect(await screen.findByRole("button", { name: "View details" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "21-Day Study Experiment" })).toBeTruthy();
    expect(screen.getByText("25,000₫")).toBeTruthy();
    expect(screen.getByText("3 months")).toBeTruthy();
    expect(screen.getByText("LOCAL DEVELOPMENT PREVIEW")).toBeTruthy();
    expect(access).toHaveBeenCalledOnce();
  });
  it("opens separate details and rules dialogs with focus, Escape, and Back", async () => {
    access.mockResolvedValue({ available: true, previewOnly: true });
    render(<MemoryRouter><OwnerExperimentEntry surface="home" /></MemoryRouter>);
    const trigger = await screen.findByRole("button", { name: "View details" });
    fireEvent.click(trigger);
    let dialog = screen.getByRole("dialog", { name: "How the study works" });
    expect(within(dialog).getByText(/initial assessment/i)).toBeTruthy();
    expect(within(dialog).queryByText(/Group A|Group B|Factors of production/i)).toBeNull();
    expect(document.activeElement).toBe(within(dialog).getByRole("heading", { name: "How the study works" }));
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Next" }));
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Close" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Next" }));
    dialog = screen.getByRole("dialog", { name: "Study rules" });
    expect(within(dialog).getByText(/Make-up and partial-reward rules still need owner review/i)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Back" }));
    dialog = screen.getByRole("dialog", { name: "How the study works" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });
  it("continues to the existing synthetic preview without enrollment", async () => {
    access.mockResolvedValue({ available: true, previewOnly: true });
    render(<MemoryRouter initialEntries={["/"]}><Routes>
      <Route path="/" element={<OwnerExperimentEntry surface="home" />} />
      <Route path="/training/experiment-preview" element={<p>Existing synthetic preview</p>} />
    </Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "View details" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Continue to preview" }));
    expect(await screen.findByText("Existing synthetic preview")).toBeTruthy();
    expect(access).toHaveBeenCalledOnce();
  });
  it("stays hidden if the local endpoint is unavailable", async () => {
    access.mockRejectedValue(new Error("offline"));
    render(<MemoryRouter><OwnerExperimentEntry /></MemoryRouter>);
    await waitFor(() => expect(access).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button", { name: "View details" })).toBeNull();
  });
});
