import type { ReactNode } from "react";

// Small, text-only presentation: no HTML injection, scripts or model links.
function inline(text: string): ReactNode {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) => part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : part);
}
const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map(c => c.trim());
export default function ProfileChatAnswer({ text }: { text: string }) {
  const lines = text.split(/\r?\n/), blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length;) {
    if (!lines[i].trim()) { i++; continue; }
    if (lines[i].includes("|") && i + 1 < lines.length && cells(lines[i + 1]).every(c => /^:?-{3,}:?$/.test(c))) {
      const headers = cells(lines[i]), rows: string[][] = []; i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      blocks.push(<div className="profile-chat-table" role="region" aria-label="Recorded session results" tabIndex={0} key={i}><table><thead><tr>{headers.map((h, j) => <th key={j} scope="col">{inline(h)}</th>)}</tr></thead>
        <tbody>{rows.map((row, j) => <tr key={j}>{headers.map((_, k) => <td key={k}>{inline(row[k] ?? "")}</td>)}</tr>)}</tbody></table></div>);
    } else if (/^\s*[-*•]\s+/.test(lines[i])) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) items.push(lines[i++].replace(/^\s*[-*•]\s+/, ""));
      blocks.push(<ul className="profile-chat-answer-list" key={i}>{items.map((item, j) => <li key={j}>{inline(item)}</li>)}</ul>);
    } else {
      blocks.push(<p key={i}>{inline(lines[i++].replace(/^#{1,4}\s+/, ""))}</p>);
    }
  }
  return <div className="profile-chat-answer">{blocks}</div>;
}
