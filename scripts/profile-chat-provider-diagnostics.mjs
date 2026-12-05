// Operator-only diagnostics. Never return provider errors directly to a student.
// No SDK, credentials, filesystem, network or activation side effects.
export function profileChatProviderDiagnostic(error, { redactValues = [] } = {}) {
  const secrets = [...new Set(redactValues.filter(v => typeof v === "string" && v.length))].sort((a, b) => b.length - a.length);
  const clean = (value, limit = 200, redactPrompt = true) => {
    if (typeof value !== "string") return null;
    let text = value;
    // Redact before truncation so a truncated secret cannot leak its prefix.
    if (redactPrompt) for (const secret of secrets) text = text.split(secret).join("[REDACTED]");
    return text
      .replace(/\bBearer\s+[^\s,;"']+/gi, "Bearer [REDACTED]")
      .replace(/\bsk-[A-Za-z0-9_-]+/g, "[REDACTED_KEY]")
      .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]*)?/g, "[REDACTED_TOKEN]")
      .replace(/[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
      .replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, limit);
  };
  const nested = error?.error && typeof error.error === "object" ? error.error : {};
  // APIError in openai 6.46.0 uses requestID, not response.request_id.
  const requestId = error?.requestID ?? error?.request_id ?? error?.headers?.get?.("x-request-id");
  const param = error?.param ?? nested.param;
  // A question such as "input" must not hide the provider's field name "input".
  // Only recognized request-field paths bypass prompt-string masking, never the
  // credential/token/email filters or arbitrary provider-supplied values.
  const fieldPath = typeof param === "string" && /^(model|instructions|input|text|max_output_tokens|reasoning|service_tier|prompt_cache_retention|prompt_cache_options|tools|tool_choice|parallel_tool_calls|store|stream|background|truncation)(?:[.\[][A-Za-z0-9_.\[\]-]+)?$/.test(param);
  return { name: clean(error?.name), status: Number.isSafeInteger(error?.status) ? error.status : null,
    message: clean(nested.message ?? error?.message, 1000), code: clean(error?.code ?? nested.code),
    type: clean(error?.type ?? nested.type), param: clean(param, 200, !fieldPath), requestId: clean(requestId) };
}

/** Redact provider-echoed synthetic prompt strings as well as the credential.
 * This runner is synthetic-only; this helper does not authorize real data use. */
export function profileChatDiagnosticRedactions(body, credential) {
  const values = [credential, body?.instructions, body?.input];
  const visit = value => {
    if (typeof value === "string") values.push(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  try { visit(JSON.parse(body?.input)); } catch { /* the complete input is still redacted */ }
  return values;
}
