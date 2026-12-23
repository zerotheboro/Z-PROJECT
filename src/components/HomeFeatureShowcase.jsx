import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import libraryImage from "../image/Library.png";
import shortsImage from "../image/short-icon.png";
import "./HomeFeatureShowcase.scss";

const question = "I study a lot, but I forget things. What can I try?";
const cues = "What is scarcity?";
const notes = "Resources are limited, but wants are unlimited.";
const summary = "Scarcity forces choices and opportunity cost.";

function useDemoTimeline(duration, loop = false) {
  const section = useRef(null);
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const [elapsed, setElapsed] = useState(0);
  const [replay, setReplay] = useState(0);

  useEffect(() => {
    const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const updateMotion = () => setReducedMotion(media?.matches ?? false);
    media?.addEventListener?.("change", updateMotion);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      setVisible(entries.some(entry => entry.isIntersecting));
    }, { threshold: 0.15 });
    if (section.current) observer?.observe(section.current);
    return () => { observer?.disconnect(); media?.removeEventListener?.("change", updateMotion); };
  }, []);

  useEffect(() => {
    if (!visible) { setElapsed(0); return; }
    if (reducedMotion) { setElapsed(duration); return; }
    setElapsed(0);
    const started = performance.now();
    const timer = window.setInterval(() => {
      const next = loop ? (performance.now() - started) % duration : Math.min(duration, performance.now() - started);
      setElapsed(next);
      if (!loop && next >= duration) window.clearInterval(timer);
    }, 40);
    return () => window.clearInterval(timer);
  }, [duration, loop, visible, replay, reducedMotion]);

  return { section, elapsed, reducedMotion, replay: () => setReplay(value => value + 1) };
}

function DemoLabel() {
  return <span className="home-showcase__demo-label">Example only · no credits or scores used</span>;
}

function AISuggestionFeature({ mascot }) {
  const demo = useDemoTimeline(4500);
  const typed = question.slice(0, Math.max(0, Math.floor((demo.elapsed - 250) / 38)));
  const sent = demo.elapsed >= 2550;
  const loading = demo.elapsed >= 2900 && demo.elapsed < 3900;
  const revealed = demo.elapsed >= 3900;
  return <article className="home-showcase__feature home-showcase__feature--ai" ref={demo.section}>
    <div className="home-showcase__copy">
      <span className="home-showcase__eyebrow">01 · AI SUGGESTION</span>
      <h2>A place to start when you feel stuck.</h2>
      <p>Tell Edulience what you're working on and get a study method worth trying.</p>
      <Link className="home-showcase__cta" to="/library#AI-recommendation">Get your suggestion <span aria-hidden="true">→</span></Link>
    </div>
    <div className="home-showcase__stage" role="group" aria-label="Example AI Suggestion: a sample question leads to Active Recall advice without using AI credits">
      <div className="home-showcase__ai-scene" aria-hidden="true">
        <img src={mascot} className={`home-showcase__mascot ${revealed && !demo.reducedMotion ? "home-showcase__mascot--happy" : ""}`} alt="" />
        <div className="home-showcase__mini-app">
          <strong>EDULIENCE SUGGESTION</strong>
          <div className="home-showcase__fake-input">{typed}<span className="home-showcase__caret">▍</span></div>
          <div className={`home-showcase__fake-button ${demo.elapsed >= 2300 && !sent ? "home-showcase__fake-button--click" : ""}`}>Get suggestion</div>
          {demo.elapsed >= 2100 && !sent && <span className="home-showcase__cursor">➤</span>}
          {loading && <div className="home-showcase__loading">Thinking <span>•••</span></div>}
          {revealed && <div className="home-showcase__answer"><strong>Try Active Recall</strong><p>Test what you remember, then check what you missed.</p></div>}
        </div>
      </div>
    </div>
  </article>;
}

function TrainingFeature() {
  const demo = useDemoTimeline(11000, true);
  const time = demo.elapsed;
  const methodStep = time < 1800;
  const topicStep = time >= 1800 && time < 3000;
  const notesStep = time >= 3000 && time < 6200;
  return <article className="home-showcase__feature home-showcase__feature--training" ref={demo.section}>
    <div className="home-showcase__copy">
      <span className="home-showcase__eyebrow">02 · TRAINING</span>
      <h2>See a method in action.</h2>
      <p>Try a learning method with real study content, then check what you remember.</p>
      <Link className="home-showcase__cta" to="/training">Try Training <span aria-hidden="true">→</span></Link>
    </div>
    <div className="home-showcase__stage" role="group" aria-label="Example Training: Cornell Notes on scarcity, followed by practice questions without saving a score">
      <div className="home-showcase__training-scene" aria-hidden="true">
        {demo.reducedMotion ? <div className="home-showcase__cornell"><strong>Cornell Notes · Scarcity</strong><div className="home-showcase__cornell-grid"><div><b>Cues</b><p>{cues}</p></div><div><b>Notes</b><p>{notes}</p></div></div><div><b>Summary</b><p>{summary}</p></div><small className="home-showcase__static-result">Example check: “Choices” ✓</small></div> : <>
        {methodStep && <div className="home-showcase__method-list"><strong>Choose a method</strong>{["Active Recall", "Cornell Notes", "Feynman Technique"].map(name => <div key={name} className={name === "Cornell Notes" ? (time >= 850 ? "is-selected" : time >= 450 ? "has-cursor" : "") : ""}>{name === "Cornell Notes" && time >= 850 ? "●" : "○"} {name}</div>)}</div>}
        {topicStep && <div className="home-showcase__topic"><strong>Choose a topic</strong><div className={time >= 2200 ? "is-selected" : time >= 2050 ? "has-cursor" : ""}>○ Economics · Scarcity</div><span className={time >= 2600 ? "is-pressed" : time >= 2300 ? "has-cursor" : ""}>Apply</span></div>}
        {notesStep && <div className="home-showcase__cornell"><strong>Cornell Notes · Scarcity</strong><div className="home-showcase__cornell-grid"><div><b>Cues</b><p>{cues.slice(0, Math.max(0, Math.floor((time - 3200) / 36)))}</p></div><div><b>Notes</b><p>{notes.slice(0, Math.max(0, Math.floor((time - 3800) / 36)))}</p></div></div><div><b>Summary</b><p>{summary.slice(0, Math.max(0, Math.floor((time - 4900) / 36)))}</p></div></div>}
        {time >= 6200 && <div className="home-showcase__questions"><strong>Check what you learned</strong>{time < 7400 ? <><p>Does scarcity mean resources are unlimited?</p><span className="home-showcase__wrong">Yes ✕</span>{time >= 6800 && <small>Not quite. Resources are limited.</small>}</> : <><p>What does scarcity force us to make?</p><span className="home-showcase__right">Choices ✓</span></>}</div>}
        </>}
      </div>
    </div>
  </article>;
}

function ExploreFeature() {
  const [format, setFormat] = useState("read");
  const reading = format === "read";
  return <article className="home-showcase__feature home-showcase__feature--explore">
    <div className="home-showcase__copy">
      <span className="home-showcase__eyebrow">03 · EXPLORE</span>
      <h2>How do you want to explore?</h2>
      <p>Read or watch today. You can switch whenever you like.</p>
      <div className="home-showcase__choice" role="group" aria-label="Choose a format to preview"><button type="button" aria-pressed={reading} onClick={() => setFormat("read")}>Read</button><button type="button" aria-pressed={!reading} onClick={() => setFormat("watch")}>Watch</button></div>
    </div>
    <div className="home-showcase__stage home-showcase__explore-stage">
      <div className="home-showcase__preview" key={format}>
        <img src={reading ? libraryImage : shortsImage} alt="" />
        <div><span>{reading ? "READ · METHOD LIBRARY" : "WATCH · EDULIENCE SHORTS"}</span><h3>{reading ? "Explore the Library" : "Discover Edulience Shorts"}</h3><p>{reading ? "Browse study methods and find an idea to try." : "Watch short explanations when you want a quick introduction."}</p><Link className="home-showcase__cta" to={reading ? "/library" : "/shorts"}>{reading ? "Explore the Library" : "Watch Shorts"} <span aria-hidden="true">→</span></Link></div>
      </div>
    </div>
  </article>;
}

export default function HomeFeatureShowcase({ mascot }) {
  return <div className="home-showcase">
    <div className="home-showcase__intro"><span>FIND YOUR WAY</span><h1>Find what helps you learn.</h1><p>Get a suggestion, try a method, or explore at your own pace.</p></div>
    <AISuggestionFeature mascot={mascot} />
    <TrainingFeature />
    <ExploreFeature />
  </div>;
}
