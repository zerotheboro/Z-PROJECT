// @vitest-environment jsdom
import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { compile } from "sass";
import { parse } from "postcss";
import HomeHeadline from "./HomeHeadline";
const words=["EDULIENCE","FINDS","YOUR","SUITABLE","STUDY","STRATEGY!"];
const media=()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()});
let mobile=media(),motion=media();
const tick=(ms:number)=>act(()=>vi.advanceTimersByTime(ms));
const word=()=>{
  const frame=document.querySelector(".home-rsvp-word");
  return frame?.querySelector(".home-rsvp-mascot") ? "YOUR" : frame?.textContent;
};
beforeEach(()=>{
  vi.useFakeTimers();mobile=media();mobile.matches=true;motion=media();
  vi.stubGlobal("matchMedia",vi.fn(query=>query==="(max-width: 899px)"?mobile:motion));
  vi.stubGlobal("IntersectionObserver",undefined);vi.spyOn(document,"hidden","get").mockReturnValue(false);
});
afterEach(()=>{cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals();});
it("repeats all six words continuously at 500 ms each and gives screen readers the complete sentence",()=>{
  render(<HomeHeadline mascot="/existing-mascot.png"/>);
  expect(screen.getByRole("heading",{name:words.join(" ")})).toBeTruthy();
  for(let i=0;i<18;i++) {
    expect(word()).toBe(words[i%6]);tick(499);expect(word()).toBe(words[i%6]);tick(1);expect(word()).toBe(words[(i+1)%6]);
  }
  expect(document.querySelector(".home-rsvp-static")).toBeNull();
  expect(document.querySelector(".home-rsvp-frame")?.getAttribute("aria-hidden")).toBe("true");
  expect(document.querySelector("img")).toBeNull();
});
it("replaces only the O in mobile YOUR with the original mascot in one row for 500 ms",()=>{
  render(<HomeHeadline mascot="/existing-mascot.png"/>);
  tick(1000);
  const frame=document.querySelector(".home-rsvp-word--your")!;
  expect(frame.textContent).toBe("YUR");
  expect(frame.childNodes[0].textContent).toBe("Y");
  expect(frame.childNodes[2].textContent).toBe("UR");
  expect(frame.querySelector("img")?.getAttribute("src")).toBe("/existing-mascot.png");
  expect(document.querySelectorAll(".home-headline img")).toHaveLength(1);
  tick(499);expect(document.querySelector(".home-rsvp-word--your")).toBe(frame);
  tick(1);expect(word()).toBe("SUITABLE");expect(document.querySelector(".home-headline img")).toBeNull();
});
it("pauses offscreen and on a hidden page, resumes without a static headline, and cleans up on navigation away",()=>{
  let intersection!:(entries:{isIntersecting:boolean;intersectionRatio:number}[])=>void;
  vi.stubGlobal("IntersectionObserver",class {constructor(callback:typeof intersection){intersection=callback;}observe(){}disconnect(){}});
  const page=render(<HomeHeadline mascot="/existing-mascot.png"/>);tick(1000);expect(word()).toBe(words[0]);
  act(()=>intersection([{isIntersecting:true,intersectionRatio:1}]));tick(500);expect(word()).toBe(words[1]);
  act(()=>intersection([{isIntersecting:false,intersectionRatio:0}]));tick(3000);expect(word()).toBe(words[1]);
  act(()=>{intersection([{isIntersecting:true,intersectionRatio:1}]);vi.spyOn(document,"hidden","get").mockReturnValue(true);document.dispatchEvent(new Event("visibilitychange"));});
  tick(3000);expect(word()).toBe(words[1]);
  act(()=>{vi.spyOn(document,"hidden","get").mockReturnValue(false);document.dispatchEvent(new Event("visibilitychange"));});tick(500);expect(word()).toBe(words[2]);
  page.unmount();expect(vi.getTimerCount()).toBe(0);
});
it("keeps the desktop headline, line breaks, underlining and mascot unchanged without running RSVP",()=>{
  mobile.matches=false;render(<HomeHeadline mascot="/existing-mascot.png"/>);tick(5000);
  const heading=screen.getByRole("heading");expect(heading.textContent).toBe("Edulience finds yursuitable study strategy!");
  expect(heading.querySelectorAll("br")).toHaveLength(2);expect(heading.querySelector("u")?.textContent).toBe("suitable study strategy!");
  expect(heading.querySelector("img")?.className).toBe("heroimg");expect(word()).toBeUndefined();expect(vi.getTimerCount()).toBe(0);
});
it("uses a complete stationary sentence with reduced motion",()=>{
  motion.matches=true;render(<HomeHeadline mascot="/existing-mascot.png"/>);tick(10000);
  expect(screen.getByText(words.join(" "))).toBeTruthy();expect(word()).toBeUndefined();expect(vi.getTimerCount()).toBe(0);
});
it("dips and returns each mobile word within its unchanged 500 ms slot",()=>{
  render(<HomeHeadline mascot="/existing-mascot.png"/>);
  const first=document.querySelector(".home-rsvp-word");
  tick(500);
  expect(document.querySelector(".home-rsvp-word")).not.toBe(first);
  const sheet=parse(compile("src/components/HomeHeadline.scss").css);
  let animation="", start="", middle="";
  sheet.walkRules(rule=>{
    if(rule.selector===".home-headline .home-rsvp-word") rule.walkDecls("animation",decl=>{animation=decl.value;});
    if(rule.selector==="0%, 100%") rule.walkDecls("transform",decl=>{start=decl.value;});
    if(rule.selector==="50%") rule.walkDecls("transform",decl=>{middle=decl.value;});
  });
  expect(animation).toContain("500ms");
  expect(start).toBe("translateY(0)");
  expect(middle).toBe("translateY(0.16em)");
});
it("reserves a fixed centered word slot and scales long words within narrow mobile content (CSS, not browser QA)",()=>{
  const sheet=parse(compile("src/components/HomeHeadline.scss").css),rules:Record<string,Record<string,string>>={};
  sheet.walkRules(rule=>{expect(rule.parent?.type).toBe("atrule");const declarations:Record<string,string>={};rule.walkDecls(d=>{declarations[d.prop]=d.value;});rules[rule.selector]=declarations;});
  expect(rules[".home-headline .home-rsvp-frame"]).toMatchObject({display:"grid","place-items":"center","block-size":"clamp(3.5rem, 16vw, 6rem)","inline-size":"100%",font:"inherit"});
  expect(rules[".home-headline .home-rsvp-word"]).toMatchObject({"font-size":"clamp(1rem, 10cqi, 4rem)","white-space":"nowrap","font-family":"inherit"});
  expect(rules[".home-headline .home-rsvp-word--your"]).toMatchObject({display:"inline-flex","align-items":"center"});
  expect(rules[".home-headline .home-rsvp-mascot"]).toMatchObject({"block-size":"1cap",margin:"0"});
  for(const width of [280,320,323,375,390,430]) {
    const content=width-2*Math.max(48,Math.min(width*.06,80)),font=Math.max(16,Math.min(content*.1,64));
    expect(9*font+8*.02*font).toBeLessThanOrEqual(content);
  }
});
