import { useState } from "react";
import type { EconomicsLearningPassage } from "./learningPassages";
import { economicsPassageVisuals } from "./passageVisuals";

const bundled = import.meta.glob<string>("../../image/economics9708/*.{png,svg}", { eager: true, query: "?url", import: "default" });

function PassageFigure({ src, alt, caption, vector }: { src: string; alt: string; caption: string; vector: boolean }) {
  const [failed, setFailed] = useState(false);
  return failed ? null : <figure className={`economics-topic-image${vector ? " economics-topic-diagram" : ""}`}>
    <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    <figcaption>{caption}</figcaption>
  </figure>;
}

/** Genuine existing figures only. Text-only objectives intentionally have none.
 * Failed images never remove the normal, selectable educational passage. */
export default function EconomicsPassageImages({ passages, assets = bundled }: {
  passages: readonly EconomicsLearningPassage[]; assets?: Readonly<Record<string, string>>;
}) {
  const filenames = [...new Set(passages.flatMap(p => p.diagram ? [p.diagram] : []))];
  const images = filenames.flatMap(filename => {
    const request = economicsPassageVisuals.find(image => image.filename === filename);
    const key = `../../image/economics9708/${filename}`;
    return request && Object.hasOwn(assets, key) && typeof assets[key] === "string" && assets[key]
      ? [<PassageFigure key={`${filename}:${assets[key]}`} src={assets[key]} alt={request.alt} caption={request.caption} vector={filename.endsWith(".svg")} />] : [];
  });
  return images.length ? <div className="economics-topic-images">{images}</div> : null;
}
