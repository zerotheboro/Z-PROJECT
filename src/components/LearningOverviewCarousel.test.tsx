// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import LearningOverviewCarousel from "./LearningOverviewCarousel";
const slides = Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, title: `Category ${i}`, value: i + 10, description: `Recorded context ${i}` }));
const active = () => document.querySelector('[aria-roledescription="slide"][aria-hidden="false"]')!.textContent;
beforeEach(() => {
  vi.useFakeTimers();vi.stubGlobal("IntersectionObserver", undefined);
  vi.spyOn(document,"hidden","get").mockReturnValue(false);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn() })));
  class Pointer extends MouseEvent { pointerType:string; constructor(type:string,init:PointerEventInit={}) { super(type,init);this.pointerType=init.pointerType??"touch"; } }
  vi.stubGlobal("PointerEvent",Pointer);
});
afterEach(() => { cleanup();vi.useRealTimers();vi.restoreAllMocks();vi.unstubAllGlobals(); });
const tick = (ms:number) => act(()=>vi.advanceTimersByTime(ms));
it("shows one of six categories, rotates every six seconds and loops",()=>{
  render(<LearningOverviewCarousel slides={slides}/>);expect(active()).toContain("Category 0");
  expect(document.querySelectorAll('[aria-roledescription="slide"]')).toHaveLength(6);
  tick(5999);expect(active()).toContain("Category 0");tick(1);expect(active()).toContain("Category 1");
  for(let i=0;i<5;i++)tick(6000);expect(active()).toContain("Category 0");
});
it("pauses during hover and focus, resumes after eight inactive seconds, and resets after manual navigation",()=>{
  render(<LearningOverviewCarousel slides={slides}/>);const region=screen.getByRole("region");
  fireEvent.pointerEnter(region,{pointerType:"mouse"});tick(20000);expect(active()).toContain("Category 0");
  fireEvent.pointerLeave(region,{pointerType:"mouse"});tick(7999);expect(active()).toContain("Category 0");tick(1);expect(active()).toContain("Category 1");
  const next=screen.getByRole("button",{name:"Next overview slide"});fireEvent.focus(next);fireEvent.click(next);tick(20000);expect(active()).toContain("Category 2");
  fireEvent.blur(next,{relatedTarget:document.body});tick(8000);expect(active()).toContain("Category 3");
  fireEvent.click(screen.getByRole("button",{name:"Show Category 5"}));tick(7999);expect(active()).toContain("Category 5");tick(1);expect(active()).toContain("Category 0");
});
it("supports touch swipe, arrows, keyboard navigation and pause/play",()=>{
  render(<LearningOverviewCarousel slides={slides}/>);const region=screen.getByRole("region");
  fireEvent.pointerDown(region,{clientX:200,clientY:60,pointerType:"touch"});tick(20000);expect(active()).toContain("Category 0");
  fireEvent.pointerUp(region,{clientX:80,clientY:62,pointerType:"touch"});expect(active()).toContain("Category 1");
  fireEvent.keyDown(region,{key:"ArrowLeft"});expect(active()).toContain("Category 0");
  fireEvent.click(screen.getByRole("button",{name:"Previous overview slide"}));expect(active()).toContain("Category 5");
  fireEvent.click(screen.getByRole("button",{name:"Pause automatic slides"}));tick(60000);expect(active()).toContain("Category 5");
  fireEvent.click(screen.getByRole("button",{name:"Play automatic slides"}));tick(8000);expect(active()).toContain("Category 0");
});
it("pauses outside the viewport or on a hidden page",()=>{
  let observer!:(entries:{isIntersecting:boolean;intersectionRatio:number}[])=>void;
  vi.stubGlobal("IntersectionObserver",class { constructor(callback:typeof observer){observer=callback;}observe(){}disconnect(){} });
  render(<LearningOverviewCarousel slides={slides}/>);tick(12000);expect(active()).toContain("Category 0");
  act(()=>observer([{isIntersecting:true,intersectionRatio:1}]));tick(6000);expect(active()).toContain("Category 1");
  act(()=>observer([{isIntersecting:false,intersectionRatio:0}]));tick(12000);expect(active()).toContain("Category 1");
  act(()=>{observer([{isIntersecting:true,intersectionRatio:1}]);vi.spyOn(document,"hidden","get").mockReturnValue(true);document.dispatchEvent(new Event("visibilitychange"));});
  tick(12000);expect(active()).toContain("Category 1");
});
it("disables rotation with reduced motion while retaining manual controls",()=>{
  vi.stubGlobal("matchMedia",vi.fn(()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})));
  render(<LearningOverviewCarousel slides={slides}/>);tick(60000);expect(active()).toContain("Category 0");
  expect(screen.getByRole("button",{name:"Automatic slides off for reduced motion"}).hasAttribute("disabled")).toBe(true);
  fireEvent.click(screen.getByRole("button",{name:"Next overview slide"}));expect(active()).toContain("Category 1");
});
