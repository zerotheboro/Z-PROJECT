import { useEffect, useId, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import "./StudyStrategyGift.scss";

export function localStrategyGiftEnabled(env: Readonly<Record<string, unknown>> = import.meta.env,
  hostname = typeof window === "undefined" ? "" : window.location.hostname) {
  return env.DEV === true && env.PROD !== true && env.VITE_AI_SUGGESTION_GIFT === "local-only" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
}

// Geometry, colors and opening movement adapted from the owner's existing
// review/edulience_strategy_gift_demo.html. No recommendation is generated here.
const sparks = Array.from({ length: 32 }, (_, i) => {
  const angle = 2 * Math.PI * i / 32 + (i % 3 - 1) * .14, distance = 70 + i % 4 * 28;
  return { symbol: i % 5 === 0 ? "✧" : "✦", style: {
    "--gift-dx": `${Math.cos(angle) * distance}px`, "--gift-dy": `${Math.sin(angle) * distance}px`,
    "--gift-size": `${11 + i % 5 * 4}px`, "--gift-delay": `${i % 6 * 40}ms`,
    "--gift-color": ["#FFD63A", "#20B2AA", "#F75A5A"][i % 3]
  } as CSSProperties };
});

export default function StudyStrategyGift({ owner, identity, methodName, children, onReveal, active = true }: {
  owner: object | null; identity: string; methodName: string; children: ReactNode; onReveal?: () => boolean | void; active?: boolean;
}) {
  const enabled = active && localStrategyGiftEnabled(), id = useId(), audio = useRef<HTMLAudioElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [reveal, setReveal] = useState({ owner, identity, opened: false, instant: false });
  const [muted, setMuted] = useState(false);
  const opened = reveal.owner === owner && reveal.identity === identity && reveal.opened;

  useEffect(() => {
    const sound = audio.current;
    // Owner/source changes stop sound as well as closing the visual reveal.
    return () => { if (sound) { sound.pause(); sound.currentTime = 0; } };
  }, [owner, identity, enabled]);
  useEffect(() => { if (opened) content.current?.focus({ preventScroll: true }); }, [opened]);

  if (!enabled) return <>{children}</>;

  function open(playSound: boolean) {
    if (opened) return;
    if (onReveal?.() === false) return;
    setReveal({ owner, identity, opened: true, instant: !playSound });
    if (playSound && !muted && audio.current) {
      try {
        audio.current.volume = .38;
        audio.current.currentTime = 0;
        // A browser audio failure must never delay or block the real suggestion.
        void audio.current.play()?.catch(() => {});
      } catch { /* Visual reveal and Training remain available without audio. */ }
    }
  }

  return <div className={`strategy-gift${opened ? " strategy-gift--open" : ""}${opened && reveal.instant ? " strategy-gift--instant" : ""}`}>
    <div className="strategy-gift-stage" aria-hidden={opened || undefined}>
      <div className="strategy-gift-sparks" aria-hidden="true">
        {sparks.map((spark, i) => <span key={i} style={spark.style}>{spark.symbol}</span>)}
      </div>
      <button className="strategy-gift-button" type="button" disabled={opened} tabIndex={opened ? -1 : 0}
        aria-label="Open your study suggestion" aria-controls={`${id}-suggestion`} aria-expanded={opened} onClick={() => open(true)}>
        <span className="strategy-gift-lid" aria-hidden="true" />
        <span className="strategy-gift-bow" aria-hidden="true" />
        <span className="strategy-gift-body" aria-hidden="true"><span className="strategy-gift-ribbon-v" /><span className="strategy-gift-ribbon-h" /><span className="strategy-gift-seal">E</span></span>
      </button>
    </div>
    {!opened && <div className="strategy-gift-controls">
      <p>Your study suggestion is ready.</p>
      <div><button type="button" className="strategy-gift-control" aria-pressed={!muted} onClick={() => {
        setMuted(value => !value);
        if (!muted) audio.current?.pause();
      }}>Sound {muted ? "off" : "on"}</button>
        <button type="button" className="strategy-gift-control" onClick={() => open(false)}>Show suggestion now</button></div>
    </div>}
    <div id={`${id}-suggestion`} ref={content} tabIndex={-1} hidden={!opened}>{children}</div>
    <span className="strategy-gift-status" role="status">{opened ? `${methodName}. Study suggestion revealed.` : ""}</span>
    <audio ref={audio} preload="none" src={`${import.meta.env.BASE_URL}sounds/strategy-gift-open.mp3`} />
  </div>;
}
