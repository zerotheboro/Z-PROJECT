// Shared, reviewed Responses API wire contract. No credentials, synthetic
// fixtures, authorization activation or network side effects.
export function profileChatWireRequest(backendRequest) {
  const allowed = ["model", "instructions", "input", "store", "max_output_tokens", "text"];
  if (Object.keys(backendRequest).some(k => !allowed.includes(k)) || backendRequest.model !== "gpt-6-luna" || backendRequest.store !== false ||
    backendRequest.max_output_tokens !== 800 || typeof backendRequest.instructions !== "string" || typeof backendRequest.input !== "string")
    throw new Error("Unreviewed backend request");
  return { ...structuredClone(backendRequest), reasoning: { effort: "none" }, service_tier: "default", prompt_cache_options: { mode: "explicit" },
    tools: [], tool_choice: "none", parallel_tool_calls: false, stream: false, background: false, truncation: "disabled" };
}
export function profileChatTokenCountRequest(wire) {
  return Object.fromEntries(["model", "instructions", "input", "text", "reasoning", "tools", "tool_choice", "parallel_tool_calls", "truncation"].map(k => [k, structuredClone(wire[k])]));
}
