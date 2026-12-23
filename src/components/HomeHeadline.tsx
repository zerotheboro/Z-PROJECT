import { useEffect, useRef, useState } from "react";
import "./HomeHeadline.scss";

const words = ["EDULIENCE", "FINDS", "YOUR", "SUITABLE", "STUDY", "STRATEGY!"];
const sentence = words.join(" ");
const mobileQuery = "(max-width: 899px)"; // Existing Home mobile/desktop boundary.

export default function HomeHeadline({ mascot }: { mascot: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [mobile, setMobile] = useState(() => window.matchMedia?.(mobileQuery).matches ?? false);
  const [reduced, setReduced] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  const [visible, setVisible] = useState(typeof IntersectionObserver === "undefined");
  const [pageHidden, setPageHidden] = useState(document.hidden);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const mobileMedia = window.matchMedia?.(mobileQuery), motionMedia = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const resize = () => setMobile(mobileMedia?.matches ?? false);
    const motion = () => setReduced(motionMedia?.matches ?? false);
    const visibility = () => setPageHidden(document.hidden);
    mobileMedia?.addEventListener?.("change", resize); motionMedia?.addEventListener?.("change", motion);
    document.addEventListener("visibilitychange", visibility);
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => setVisible(entries.some(e => e.isIntersecting && e.intersectionRatio > 0)));
    if (heading.current) observer?.observe(heading.current);
    return () => { mobileMedia?.removeEventListener?.("change", resize); motionMedia?.removeEventListener?.("change", motion); document.removeEventListener("visibilitychange", visibility); observer?.disconnect(); };
  }, []);
  useEffect(() => {
    if (!mobile || reduced || !visible || pageHidden) return;
    const timer = setInterval(() => setIndex(i => (i + 1) % words.length), 500);
    return () => clearInterval(timer);
  }, [mobile, reduced, visible, pageHidden]);
  return <h1 ref={heading} className="home-headline" aria-label={sentence}>
    {mobile ? <>
      {reduced ? <span className="home-rsvp-static" aria-hidden="true">{sentence}</span> :
        <span className="home-rsvp-frame" aria-hidden="true"><span key={index} className={`home-rsvp-word${index === 2 ? " home-rsvp-word--your" : ""}${index >= 3 ? " home-rsvp-word--emphasis" : ""}`}>{index === 2 ? <>Y<img src={mascot} className="home-rsvp-mascot" alt="" />UR</> : words[index]}</span></span>}
    </> : <>Edulience finds y<img src={mascot} className="heroimg" alt="" />ur<br/><u>suitable study strategy!</u><br/></>}
  </h1>;
}
