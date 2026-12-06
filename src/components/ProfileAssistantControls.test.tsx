// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { compile } from "sass";
import { parse } from "postcss";
import ProfileAssistantLayout from "./ProfileAssistantLayout";
import type { ProfileAssistantContext } from "../services/profileAssistantContext";

vi.mock("../firebase", () => ({ auth: { currentUser: null } }));
const key = "edulience-profile-chat-width";
const context: ProfileAssistantContext = { ownerUid: "controls-owner", scope: "controls", facts: [], limitations: [] };
const connector = { send: vi.fn() };
function show() {
  const page = render(<div className="cumulative-profile"><ProfileAssistantLayout context={context} connector={connector}>Profile cards</ProfileAssistantLayout></div>);
  fireEvent.click(screen.getByRole("button", { name: "AI chat" }));
  return page;
}
beforeEach(() => {
  vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_PROFILE_CHAT", "mock-local");
  localStorage.removeItem(key);
  vi.stubGlobal("innerWidth", 1440);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});
afterEach(() => { cleanup(); localStorage.removeItem(key); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("keeps suggestions usable and collapse visible, labelled and functional", () => {
  show();
  const close = screen.getByRole("button", { name: "Collapse profile chat" });
  expect(close.querySelector('svg[aria-hidden="true"] path')).toBeTruthy();
  const starters = document.querySelector<HTMLElement>(".profile-chat-starters")!;
  const first = within(starters).getAllByRole("button")[0];
  expect(first.textContent?.trim()).toBeTruthy();
  fireEvent.click(first);
  expect((screen.getByLabelText("Ask about your profile") as HTMLTextAreaElement).value).toBe(first.textContent);
  expect(connector.send).not.toHaveBeenCalled();
  fireEvent.click(close);
  expect(screen.queryByRole("region", { name: "Ask about your learning profile" })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "AI chat" }));
});

it("provides bounded keyboard resizing and restores the width after remount", () => {
  const page = show();
  const handle = screen.getByRole("separator", { name: "Resize profile assistant" });
  expect(handle.tabIndex).toBe(0); expect(handle.getAttribute("aria-orientation")).toBe("vertical");
  expect(handle.getAttribute("aria-valuemin")).toBe("280"); expect(handle.getAttribute("aria-valuemax")).toBe("576");
  fireEvent.keyDown(handle, { key: "Home" });
  expect(localStorage.getItem(key)).toBe("280");
  fireEvent.keyDown(handle, { key: "ArrowRight" });
  expect(handle.getAttribute("aria-valuenow")).toBe("300");
  expect(document.querySelector<HTMLElement>(".profile-assistant-layout")!.style.getPropertyValue("--profile-chat-width")).toBe("300px");
  page.unmount(); show();
  expect(screen.getByRole("separator").getAttribute("aria-valuenow")).toBe("300");
  fireEvent.keyDown(screen.getByRole("separator"), { key: "End" });
  expect(localStorage.getItem(key)).toBe("576");
  fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowRight" });
  expect(localStorage.getItem(key)).toBe("576");
  for (let i = 0; i < 12; i++) fireEvent.keyDown(screen.getByRole("separator"), { key: "ArrowLeft", shiftKey: true });
  expect(localStorage.getItem(key)).toBe("280");
});

it("drags the right edge, ignores unrelated pointers and persists only a finished drag", () => {
  class TestPointerEvent extends MouseEvent {
    readonly pointerId: number;
    constructor(type: string, init: PointerEventInit = {}) { super(type, init); this.pointerId = init.pointerId ?? 1; }
  }
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ x: 0, y: 0, top: 0, left: 0, right: 320, bottom: 500, width: 320, height: 500, toJSON() {} }));
  show();
  const handle = screen.getByRole("separator");
  fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 320 });
  fireEvent.pointerMove(handle, { pointerId: 2, clientX: 500 });
  expect(localStorage.getItem(key)).toBeNull();
  fireEvent.pointerMove(handle, { pointerId: 1, clientX: 420 });
  expect(document.querySelector<HTMLElement>(".profile-assistant-layout")!.style.getPropertyValue("--profile-chat-width")).toBe("420px");
  expect(localStorage.getItem(key)).toBeNull();
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: 420 });
  expect(localStorage.getItem(key)).toBe("420");
});

it("clamps a saved preference to a smaller laptop without deleting the preference", () => {
  localStorage.setItem(key, "570"); show();
  act(() => { vi.stubGlobal("innerWidth", 1000); window.dispatchEvent(new Event("resize")); });
  expect(screen.getByRole("separator").getAttribute("aria-valuemax")).toBe("400");
  expect(document.querySelector<HTMLElement>(".profile-assistant-layout")!.style.getPropertyValue("--profile-chat-width")).toBe("400px");
  expect(localStorage.getItem(key)).toBe("570");
});

it.each([375, 768])("keeps the drawer, input and Send control accessible without a desktop handle at %ipx", width => {
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  localStorage.setItem(key, "500"); show();
  const dialog = screen.getByRole("dialog", { name: "Ask about your learning profile" });
  expect(screen.queryByRole("separator")).toBeNull();
  expect(within(dialog).getByLabelText("Ask about your profile")).toBeTruthy();
  expect(within(dialog).getByRole("button", { name: "Send" })).toBeTruthy();
  fireEvent.keyDown(dialog, { key: "Escape" });
  expect(document.body.style.overflow).toBe("");
});

it("ignores invalid storage and remains resizable when persistence is unavailable", () => {
  localStorage.setItem(key, "not-a-width");
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Storage disabled"); });
  show(); fireEvent.keyDown(screen.getByRole("separator"), { key: "Home" });
  expect(screen.getByRole("separator").getAttribute("aria-valuenow")).toBe("280");
});

it("scopes explicit contrasting control colours, scrolling and responsive width rules to chat", () => {
  const css = compile("src/components/ProfileExperience.scss").css;
  const rules: Record<string, Record<string, string>> = {};
  parse(css).walkRules(rule => { const declarations: Record<string, string> = {}; rule.walkDecls(d => { declarations[d.prop] = d.value; }); rules[rule.selector] = declarations; });
  expect(rules[".cumulative-profile .profile-chat-panel .profile-chat-collapse"]).toMatchObject({ background: "var(--darker-black)", color: "var(--energetic--yellow)", border: "2px solid var(--lightblue)", "box-shadow": "var(--shadow)" });
  expect(rules[".cumulative-profile .profile-chat-panel .profile-chat-starters button"]).toMatchObject({ background: "var(--complement-of-yellow)", color: "var(--font-color)", border: "2px solid var(--lightblue)" });
  const errorControls = Object.entries(rules).find(([selector]) => selector.includes(".profile-chat-unavailable button,") && !selector.includes(":hover"))?.[1];
  expect(errorControls).toMatchObject({background:"var(--complement-of-yellow)",color:"var(--font-color)","min-height":"44px",border:"2px solid var(--lightblue)"});
  expect(rules[".cumulative-profile .profile-chat-log"]["overflow-y"]).toBe("auto");
  expect(css).toContain("clamp(280px, var(--profile-chat-width, 23%), 40vw)");
  expect(css).toContain(".profile-chat-resize-help"); expect(css).toContain("max-width: 600px");
  expect(css).toContain("width: auto"); expect(css).toContain("inset: 0.5rem");
  expect(css).toContain("@keyframes profile-source-pulse");expect(css).toContain("animation: profile-source-pulse 0.8s ease-in-out 3");
  expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*profile-source-highlight[\s\S]*animation: none/);
});
