// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

const access = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({ currentUser: { uid: "owner", isAnonymous: false } as { uid: string; isAnonymous: boolean } | null }));
vi.mock("../services/ownerExperimentPreview", () => ({ ownerPreviewAccess: access }));
vi.mock("../firebase", () => ({ auth: authState }));
import OwnerExperimentEntry from "./OwnerExperimentEntry";

afterEach(() => { cleanup(); access.mockReset(); authState.currentUser = { uid: "owner", isAnonymous: false }; });
describe("private experiment Training entry", () => {
  it("appears only after the server authorizes this signed-in UID", async () => {
    access.mockResolvedValueOnce({ available: true, previewOnly: true });
    render(<MemoryRouter><OwnerExperimentEntry uid="owner" /></MemoryRouter>);
    expect((await screen.findByRole("link", { name: "Open experiment preview" })).getAttribute("href")).toBe("/training/experiment-preview");
    expect(access).toHaveBeenCalledWith("owner");
  });
  it("stays hidden after denial and clears stale access when the account changes", async () => {
    access.mockResolvedValueOnce({ available: true, previewOnly: true }).mockRejectedValueOnce(new Error("denied"));
    const view = render(<MemoryRouter><OwnerExperimentEntry uid="owner" /></MemoryRouter>);
    expect(await screen.findByRole("link", { name: "Open experiment preview" })).toBeTruthy();
    view.rerender(<MemoryRouter><OwnerExperimentEntry uid="other" /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByRole("link", { name: "Open experiment preview" })).toBeNull());
  });
  it("shows the Home block only for the authenticated owner and hides it after sign-out", async () => {
    access.mockResolvedValueOnce({ available: true, previewOnly: true });
    const view = render(<MemoryRouter><OwnerExperimentEntry uid="owner" surface="home" /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "21-Day Experiment Preview" })).toBeTruthy();
    authState.currentUser = null;
    view.rerender(<MemoryRouter><OwnerExperimentEntry uid="owner" surface="home" /></MemoryRouter>);
    expect(screen.queryByRole("heading", { name: "21-Day Experiment Preview" })).toBeNull();
  });
  it("does not ask the backend or render for a signed-out or different account", () => {
    authState.currentUser = null;
    const view = render(<MemoryRouter><OwnerExperimentEntry uid="owner" surface="home" /></MemoryRouter>);
    expect(access).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Open experiment preview" })).toBeNull();
    authState.currentUser = { uid: "other", isAnonymous: false };
    view.rerender(<MemoryRouter><OwnerExperimentEntry uid="owner" surface="home" /></MemoryRouter>);
    expect(screen.queryByRole("link", { name: "Open experiment preview" })).toBeNull();
  });
});
