// @vitest-environment jsdom
import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import Footer from "./footer";

afterEach(cleanup);

it("keeps existing social destinations and gives phones direct survey and policy links", () => {
  render(<Footer />);
  const footer = document.querySelector("#footer")!;
  expect(footer.querySelectorAll(".contact:not(.qr) a")).toHaveLength(5);
  expect(screen.getByRole("link", { name: "Facebook" }).getAttribute("href")).toBe("https://www.facebook.com/teo.tr.2025/");
  expect(screen.getByRole("link", { name: "Open Opinion Survey" }).getAttribute("href")).toBe("https://forms.gle/dfjrofp26qWphvJK7");
  expect(screen.getByRole("link", { name: "Read Legal Policy" }).getAttribute("href")).toBe("/privacy-policy.html");
  expect(footer.querySelectorAll(".footer-qr-link")).toHaveLength(2);
});
