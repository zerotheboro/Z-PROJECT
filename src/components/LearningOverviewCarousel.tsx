import { useEffect, useId, useRef, useState } from "react";
import "./LearningOverviewCarousel.scss";

export type OverviewSlide = { id: string; title: string; value: string | number; description: string };
export default function LearningOverviewCarousel({ slides }: { slides: readonly OverviewSlide[] }) {
  const id = useId(), root = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0), [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");
  const [hidden, setHidden] = useState(document.hidden);
  const holds = useRef(new Set<string>()), [interacting, setInteracting] = useState(false);
  const [resumeAt, setResumeAt] = useState(0);
  const gesture = useRef<{ x: number; y: number } | null>(null);
  const current = Math.min(index, slides.length - 1);
  function hold(kind: string, active: boolean) {
    if (active) holds.current.add(kind); else holds.current.delete(kind);
    setInteracting(holds.current.size > 0);
    if (!active && holds.current.size === 0) setResumeAt(Date.now() + 8000);
  }
  function navigate(next: number) {
    setIndex((next + slides.length) % slides.length);
    setResumeAt(Date.now() + 8000);
  }
  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(query?.matches ?? false);
    query?.addEventListener?.("change", change);
    const visibility = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", visibility);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting && e.intersectionRatio > 0)), { threshold: .1 });
    if (root.current) observer?.observe(root.current);
    return () => { query?.removeEventListener?.("change", change); document.removeEventListener("visibilitychange", visibility); observer?.disconnect(); };
  }, []);
  useEffect(() => {
    if (paused || reduced || hidden || !visible || interacting || slides.length < 2) return;
    const timer = setTimeout(() => setIndex(i => (i + 1) % slides.length), Math.max(6000, resumeAt - Date.now()));
    return () => clearTimeout(timer);
  }, [index, paused, reduced, hidden, visible, interacting, resumeAt, slides.length]);
  return <div ref={root} className="profile-overview-carousel" role="region" aria-roledescription="carousel" aria-label="Learning overview highlights"
    onPointerEnter={e => { if (e.pointerType === "mouse") hold("hover", true); }}
    onPointerLeave={() => { gesture.current = null; hold("touch", false); hold("hover", false); }}
    onFocusCapture={() => hold("focus", true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold("focus", false); }}
    onPointerDown={e => { gesture.current = { x: e.clientX, y: e.clientY }; hold("touch", true); }}
    onPointerUp={e => {
      const start = gesture.current; gesture.current = null;
      if (start && Math.abs(e.clientX - start.x) > 40 && Math.abs(e.clientX - start.x) > Math.abs(e.clientY - start.y)) navigate(current + (e.clientX < start.x ? 1 : -1));
      hold("touch", false);
    }} onPointerCancel={() => { gesture.current = null; hold("touch", false); }}
    onKeyDown={e => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); navigate(current + (e.key === "ArrowRight" ? 1 : -1)); }
    }}>
    <div className="profile-overview-viewport" aria-live={paused || reduced || interacting ? "polite" : "off"}>
      <div className="profile-overview-track" style={{ transform: `translateX(-${current * 100}%)` }}>
        {slides.map((slide, i) => <article id={`${id}-${slide.id}`} key={slide.id} className="profile-overview-slide" role="group" aria-roledescription="slide"
          aria-label={`${i + 1} of ${slides.length}`} aria-hidden={i !== current} inert={i !== current}>
          <h3>{slide.title}</h3><strong className="profile-overview-value">{slide.value}</strong><p>{slide.description}</p>
        </article>)}
      </div>
    </div>
    <div className="profile-overview-controls">
      <button type="button" aria-label="Previous overview slide" onClick={() => navigate(current - 1)}>‹</button>
      <div className="profile-overview-dots" aria-label="Choose an overview slide">{slides.map((slide, i) => <button key={slide.id} type="button" aria-label={`Show ${slide.title}`}
        aria-current={i === current ? "true" : undefined} aria-controls={`${id}-${slide.id}`} onClick={() => navigate(i)}><span /></button>)}</div>
      <button type="button" aria-label="Next overview slide" onClick={() => navigate(current + 1)}>›</button>
      <button type="button" className="profile-overview-play" disabled={reduced} aria-label={reduced ? "Automatic slides off for reduced motion" : paused ? "Play automatic slides" : "Pause automatic slides"}
        onClick={() => { setPaused(p => !p); setResumeAt(Date.now() + 8000); }}>{paused || reduced ? "▶" : "Ⅱ"}</button>
    </div>
  </div>;
}
