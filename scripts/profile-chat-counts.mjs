// Additional grounding for fractions: a matching percentage (or another
// phase's counts) cannot establish this phase's numerator and denominator.
export function unsupportedProfileCounts(answer, cited) {
  const smallCounts = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
  answer = answer.replace(new RegExp(`\\b(${smallCounts.join("|")})\\b`, "gi"), word => String(smallCounts.indexOf(word.toLowerCase())));
  for (const match of answer.matchAll(/(?<![\d.])(\d+)\s*(?:(?:correct|questions?|answers?)\s*){0,3}(?:\/|out\s+of)\s*(\d+)\b/gi)) {
    const numerator = Number(match[1]), denominator = Number(match[2]);
    const before = answer.slice(0, match.index), lineStart = before.lastIndexOf("\n") + 1;
    const lineEnd = answer.indexOf("\n", match.index), line = answer.slice(lineStart, lineEnd < 0 ? undefined : lineEnd);
    let hint = before.slice(Math.max(lineStart, before.lastIndexOf(";") + 1));
    if (line.includes("|")) {
      const lines = before.slice(0, lineStart).trimEnd().split("\n");
      const separator = lines.findLastIndex(s => /^\s*\|?\s*:?-{3,}/.test(s));
      if (separator > 0) {
        const headers = lines[separator - 1].replace(/^\s*\||\|\s*$/g, "").split("|");
        const column = line.slice(0, match.index - lineStart).replace(/^\s*\|/, "").split("|").length - 1;
        hint = headers[column] ?? hint;
      }
    }
    const phases = [...hint.matchAll(/\b(Verification|Lab|Baseline)(?=\W|\d|$)/gi)];
    const suffixPhase = /^\s*(?:(?:in|on|for)\s+)?(Verification|Lab|Baseline)\b/i.exec(answer.slice(match.index + match[0].length));
    const phase = suffixPhase?.[1] ?? phases.at(-1)?.[1];
    const rating = /confidence|willingness|ease|rating/i.test(hint);
    const questionCount = /correct|questions?|answers?/i.test(`${hint} ${answer.slice(match.index + match[0].length, match.index + match[0].length + 25)}`);
    const matches = cited.some(f => !questionCount && (rating || !phase && f.unit === "rating")
      ? f.unit === "rating" && f.value === numerator && denominator === 5
      : f.unit !== "rating" && f.correct === numerator && f.total === denominator &&
        (!phase || (f.provenance?.phase ?? /Verification|Lab|Baseline/i.exec(f.label)?.[0])?.toLowerCase() === phase.toLowerCase()));
    if (!matches) return true;
  }
  return false;
}
