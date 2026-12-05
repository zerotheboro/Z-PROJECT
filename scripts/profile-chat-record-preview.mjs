// Pure deterministic Preview explanations. No storage, provider, credentials or evidence activation.
export function createRecordGroundedPreviewClient() {
  return { responses: { create({ input, model }) { return { async withResponse() {
    const { SERVER_PROFILE: profile, question } = JSON.parse(input);
    const q = question.toLowerCase(), facts = profile.facts;
    let answer, answerKind = "missing-profile-evidence", cited = [];
    if (/observations|how many.*task/.test(q)) {
      const count = facts.find(f => f.id === "loaded-history-observations");
      if (count?.value !== null && Number.isSafeInteger(count?.value)) {
        answer = `There are ${count.value} Task observations in loaded history. These are historical task observations, not qualified/published Profile evidence or proof of improvement. The latest assessment snapshot and repeated first scores are not counted again.`;
        answerKind = "profile-evidence"; cited = [count.id];
      } else answer = `The Task observation count is unavailable, not zero. ${count?.definition ?? "Enable Profile context and refresh the loaded history."}`;
    } else if (/how many|\bcount\b/.test(q)) {
      answer = "This Preview can verify Task observations in loaded history. It cannot substitute that number for completed sessions, questions, or qualified evidence. Ask for the recorded measure explicitly.";
    } else if (/improv|progress|retention|strongest|weakest|best|pillar|skills/.test(q)) {
      answer = "These records do not establish learning improvement, mastery or a personally best method. Qualified pillar and comparable progress evidence are not authorized for this chat. Different tasks and repeated questions cannot be combined into a skill ranking.";
    } else if (/recommend|suggest|why|practise next|practice next/.test(q)) {
      const suggestions = profile.state.suggestions ?? [];
      answer = suggestions.length ? suggestions.map(s => `Saved Edulience Suggestion: ${s.name}.${s.reason ? ` Its saved rationale says: “${s.reason}”` : " Open Edulience Suggestion to inspect its original rationale."}`).join(" ") + " This is saved advice, not verified personal method effectiveness. Your Study Strategy uses its separate authorized evidence gates."
        : "No saved suggestion is available to this preview. Choose a whole topic in Your Study Strategy for its existing curriculum-based guidance. Legacy scores alone do not establish a personally best method.";
      answerKind = "curriculum-guidance";
    } else {
      const scores = facts.filter(f => f.unit === "ratio");
      const selected = (/individual|practice|method/.test(q) ? scores.filter(f => /individual/.test(f.source)) : /test me|assessment|baseline/.test(q) ? scores.filter(f => !/individual/.test(f.source)) : scores).slice(0, 4);
      if (selected.length) {
        cited = selected.map(f => f.id); answerKind = "profile-evidence";
        answer = selected.map(f => `${f.label}: ${f.value === null ? "score not recorded" : `${Math.round(f.value * 100)}%`}${f.correct != null && f.total != null ? ` (${f.correct} out of ${f.total})` : ""}. Source: ${f.source}.${f.date ? ` Recorded date: ${f.date.slice(0, 10)}.` : " Completion date not recorded."}`).join(" ") + " These are separate recorded task results, not mastery or proof that a method caused improvement.";
      } else answer = "No matching saved task results are available in this bounded read. Missing results are not zero scores. Complete or refresh your Training history; older or inaccessible records may contain less detail.";
    }
    return { data: { model, output_text: JSON.stringify({ answer: `Preview explanation — ${answer}`, answerKind, supported: true, factIds: cited }) } };
  } }; } } };
}
