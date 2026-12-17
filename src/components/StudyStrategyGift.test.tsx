// @vitest-environment jsdom
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import StudyStrategyGift from "./StudyStrategyGift";

const owner = { uid: "gift-synthetic-owner" };
beforeEach(() => {
  vi.stubEnv("DEV", true); vi.stubEnv("PROD", false); vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "local-only");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllEnvs(); });

function gift(identity = "PPC-current-result", currentOwner: object = owner, method = "Memory palace") {
  return <StudyStrategyGift owner={currentOwner} identity={identity} methodName={method}>
    <h3>{method}</h3><p>Current evidence and limitations</p>
    <a href="/training/choose?economics=1.5&studyMethod=memory-palace&studyObjective=ec9708-objective-1.5.1">Practise with {method}</a>
  </StudyStrategyGift>;
}
it("reveals the supplied method and unchanged action immediately from the native keyboard-accessible button", () => {
  const network = vi.spyOn(globalThis, "fetch");
  render(gift());
  expect(screen.queryByRole("link")).toBeNull();
  const button = screen.getByRole("button", { name: "Open your study suggestion" });
  expect(button.tagName).toBe("BUTTON"); expect(button.getAttribute("type")).toBe("button");
  expect(button.getAttribute("aria-expanded")).toBe("false"); expect(button.tabIndex).toBe(0);
  fireEvent.click(button);
  expect(screen.getByRole("heading", { name: "Memory palace" })).toBeTruthy();
  const link = screen.getByRole("link", { name: "Practise with Memory palace" });
  expect(link.getAttribute("href")).toBe("/training/choose?economics=1.5&studyMethod=memory-palace&studyObjective=ec9708-objective-1.5.1");
  expect(document.activeElement).toBe(link.parentElement);
  expect(screen.getByRole("status").textContent).toBe("Memory palace. Study suggestion revealed.");
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  expect(network).not.toHaveBeenCalled();
});
it("plays no audio before activation, supports mute, and preserves the exact prototype sound", () => {
  const { container } = render(gift());
  const audio = container.querySelector("audio")!;
  expect(audio.preload).toBe("none"); expect(audio.getAttribute("src")).toContain("sounds/strategy-gift-open.mp3");
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Sound on" }));
  expect(screen.getByRole("button", { name: "Sound off" }).getAttribute("aria-pressed")).toBe("false");
  fireEvent.click(screen.getByRole("button", { name: "Open your study suggestion" }));
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  const source = readFileSync("review/edulience_gift_opening_sfx_from_prototype.mp3");
  const copy = readFileSync("public/sounds/strategy-gift-open.mp3");
  expect(createHash("sha256").update(copy).digest("hex")).toBe(createHash("sha256").update(source).digest("hex"));
  const prototype = readFileSync("review/edulience_strategy_gift_demo.html", "utf8");
  const embedded = /data:audio\/mpeg;base64,([^\"]+)/.exec(prototype)!;
  expect(Buffer.from(embedded[1], "base64").equals(copy)).toBe(true);
});
it("allows instant reveal without audio or waiting for the lid animation", () => {
  const { container } = render(gift());
  fireEvent.click(screen.getByRole("button", { name: "Show suggestion now" }));
  expect(screen.getByRole("link")).toBeTruthy();
  expect(container.querySelector(".strategy-gift--instant")).toBeTruthy();
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});
it.each(["rejected", "throws"])("does not block Training when sound %s", async failure => {
  if (failure === "rejected") vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValue(new Error("Audio blocked"));
  else vi.mocked(HTMLMediaElement.prototype.play).mockImplementation(() => { throw new Error("Audio unavailable"); });
  render(gift()); fireEvent.click(screen.getByRole("button", { name: "Open your study suggestion" }));
  await Promise.resolve();
  expect(screen.getByRole("link", { name: "Practise with Memory palace" })).toBeTruthy();
});
it("closes stale reveals on a new result or owner, stops audio, and never carries another owner's open state", () => {
  const page = render(gift());
  fireEvent.click(screen.getByRole("button", { name: "Open your study suggestion" }));
  page.rerender(gift("elasticity-result", owner, "divide steps"));
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("button", { name: "Open your study suggestion" })).toBeTruthy();
  expect(screen.getByRole("status").textContent).toBe("");
  expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Open your study suggestion" }));
  page.rerender(gift("elasticity-result", { uid: "another-owner" }, "divide steps"));
  expect(screen.queryByRole("link")).toBeNull();
  page.unmount(); expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
});
it("shows a clean gift with the existing mascot in production without configuration", () => {
  vi.stubEnv("PROD", true); vi.stubEnv("VITE_AI_SUGGESTION_GIFT", "");
  const { container } = render(gift());
  expect(screen.getByRole("button", { name: "Open your study suggestion" })).toBeTruthy();
  expect(container.querySelector(".strategy-gift-mascot")?.getAttribute("src")).toContain("LOGO.png");
  expect(container.querySelector(".strategy-gift-bow, .strategy-gift-seal")).toBeNull();
  expect(screen.queryByText("E")).toBeNull(); expect(screen.queryByRole("button", { name: /replay/i })).toBeNull();
});
it("keeps restored or inactive recommendations directly accessible without a gift", () => {
  render(<StudyStrategyGift owner={owner} identity="saved" methodName="Active Recall" active={false}><a href="/training">Start Training</a></StudyStrategyGift>);
  expect(screen.getByRole("link", { name: "Start Training" })).toBeTruthy(); expect(screen.queryByRole("button")).toBeNull();
});
it("keeps the prototype motion scoped and provides a reduced-motion instant reveal", () => {
  const css = readFileSync("src/components/StudyStrategyGift.scss", "utf8");
  expect(css).toContain(".ai-adviser .strategy-gift");
  expect(css).toContain("prefers-reduced-motion: reduce");
  expect(css).toContain("transition: none !important; animation: none !important");
  expect(css).toContain("width: min(220px, 78%)");
  expect(css).toContain("overflow: clip");
});
