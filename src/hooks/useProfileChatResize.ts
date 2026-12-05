import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

const STORAGE_KEY = "edulience-profile-chat-width";
const MIN_WIDTH = 280;
const savedWidth = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY), value = raw === null ? NaN : Number(raw);
    return Number.isFinite(value) && value >= MIN_WIDTH && value <= 10000 ? value : null;
  } catch { return null; }
};

/** Stores a presentation preference only; never stores an account or chat data. */
export function useProfileChatResize(enabled: boolean) {
  const slot = useRef<HTMLElement>(null);
  const [preferred, setPreferred] = useState(savedWidth);
  const [viewport, setViewport] = useState(() => window.innerWidth);
  const maximum = Math.max(MIN_WIDTH, Math.floor(viewport * .4));
  const clamp = (value: number) => Math.round(Math.max(MIN_WIDTH, Math.min(maximum, value)));
  const [measured, setMeasured] = useState(() => clamp(preferred ?? viewport * .23));
  const currentWidth = useRef(preferred);
  const drag = useRef<{ pointerId: number; x: number; width: number } | null>(null);
  useEffect(() => {
    const resize = () => setViewport(window.innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  useEffect(() => {
    if (!enabled || !slot.current) { drag.current = null; return; }
    const measure = () => {
      const width = slot.current?.getBoundingClientRect().width;
      if (width) setMeasured(Math.round(width));
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(slot.current);
    return () => observer?.disconnect();
  }, [enabled, preferred, viewport]);
  const update = (value: number, persist = false) => {
    const width = clamp(value);
    currentWidth.current = width; setPreferred(width); setMeasured(width);
    if (persist) { try { localStorage.setItem(STORAGE_KEY, String(width)); } catch { /* Resizing still works without browser storage. */ } }
  };
  const finish = (event: PointerEvent<HTMLElement>) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;
    drag.current = null;
    update(currentWidth.current ?? measured, true);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  return {
    slot, width: preferred === null ? undefined : clamp(preferred),
    minimum: MIN_WIDTH, maximum, measured: clamp(measured),
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (!enabled || event.button !== 0) return;
      event.preventDefault(); event.currentTarget.focus();
      const width = slot.current?.getBoundingClientRect().width || clamp(preferred ?? measured);
      currentWidth.current = width;
      drag.current = { pointerId: event.pointerId, x: event.clientX, width };
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      if (enabled && drag.current && drag.current.pointerId === event.pointerId) update(drag.current.width + event.clientX - drag.current.x);
    },
    onPointerUp: finish, onPointerCancel: finish, onLostPointerCapture: finish,
    onKeyDown(event: KeyboardEvent<HTMLElement>) {
      const delta = event.shiftKey ? 50 : 20;
      const next = event.key === "ArrowLeft" ? measured - delta : event.key === "ArrowRight" ? measured + delta
        : event.key === "Home" ? MIN_WIDTH : event.key === "End" ? maximum : null;
      if (!enabled || next === null) return;
      event.preventDefault(); update(next, true);
    }
  };
}
