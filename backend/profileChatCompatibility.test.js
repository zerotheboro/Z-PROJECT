// Offline only: real SDK serialization/error parsing, intercepted by a local
// fetch function. No credentials, provider traffic, token counting or Firebase.
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import OpenAI from "openai";
import { expect, it, vi } from "vitest";
import { prepareRevisedProfileChatOneShot } from "../scripts/prepare-profile-chat-one-shot.mjs";
import { assertOneShotApproval, oneShotHash, oneShotManifestHash } from "../scripts/profile-chat-one-shot-guard.mjs";
import { profileChatProviderDiagnostic, profileChatDiagnosticRedactions } from "../scripts/profile-chat-provider-diagnostics.mjs";
import { createProfileChatService, createFirebaseProfileChatReader } from "../profileChat.js";
import { offlineSyntheticProfileStore } from "../test-support/profileChatOneShotFixture.mjs";

const original = JSON.parse(await readFile(new URL("../PROFILE_CHAT_ONE_SHOT_PREVIEW.json", import.meta.url), "utf8"));
const output = { answer: "The recorded result is 13 out of 20, or 65%. This is task accuracy, not proof of mastery or a best method.",
  factIds: ["manual:synthetic-chat-one-shot-v1:active-recall:Lab"], supported: true };
function interceptedSDK({ status = 200, error } = {}) {
  const fetch = vi.fn(async () => new Response(JSON.stringify(error ? { error } : { id: "resp_mock_offline", object: "response", status: "completed", model: "gpt-6-luna",
    output: [{ id: "msg_mock_offline", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(output), annotations: [] }] }] }),
  { status, headers: { "content-type": "application/json", "x-request-id": "req_mock_offline_only" } }));
  return { fetch, sdk: new OpenAI({ apiKey: "offline-compatibility-test-not-a-real-key", baseURL: "https://api.openai.com/v1", maxRetries: 0, fetch }) };
}

it("preserves the consumed original preview and changes only the incompatible caching field on the wire", async () => {
  expect(oneShotHash(original.providerRequest)).toBe("9d4566ae917e8b93db51d0f44e97033325c756d0b3b23011aa4f7d6614c202d0");
  expect(oneShotManifestHash(original)).toBe("ce76a1d14a127a7b6e5a141f81bb4a0eab0db1d38ff3dacc599417bb29f31a67");
  const revised = await prepareRevisedProfileChatOneShot();
  const { prompt_cache_retention, ...oldBody } = original.providerRequest;
  const { prompt_cache_options, ...newBody } = revised.providerRequest;
  expect(prompt_cache_retention).toBe("in_memory");
  expect(prompt_cache_options).toEqual({ mode: "explicit" });
  expect(newBody).toEqual(oldBody);
  expect(revised.tokenCountRequest).toEqual(original.tokenCountRequest);
  expect(revised.syntheticDocuments).toEqual(original.syntheticDocuments);
  expect(revised.readableInput).toEqual(original.readableInput);
});

it("keeps documented Luna reasoning, standard tier, strict response schema and spending controls", async () => {
  const { providerRequest: wire, limits } = await prepareRevisedProfileChatOneShot();
  expect(wire).toMatchObject({ model: "gpt-6-luna", reasoning: { effort: "none" }, service_tier: "default", max_output_tokens: 800,
    store: false, stream: false, background: false, truncation: "disabled", tools: [], tool_choice: "none", parallel_tool_calls: false });
  expect(limits).toMatchObject({ inputTokens: 4096, outputTokens: 800, attempts: 1, reservationMicrousd: 10000, timeoutMs: 15000 });
  expect(wire.text.format).toEqual(original.providerRequest.text.format);
  const { schema } = wire.text.format;
  expect(wire.text.format).toMatchObject({ type: "json_schema", name: "edulience_profile_chat", strict: true });
  expect(schema.type).toBe("object"); expect(schema.additionalProperties).toBe(false);
  expect([...schema.required].sort()).toEqual(Object.keys(schema.properties).sort());
  expect(schema.properties).toEqual({ answer: { type: "string" }, factIds: { type: "array", items: { type: "string" } }, supported: { type: "boolean" } });
  expect(wire).not.toHaveProperty("response_format"); expect(wire).not.toHaveProperty("reasoning_effort");
  expect(wire).not.toHaveProperty("temperature"); expect(wire).not.toHaveProperty("top_p");
  // No explicit input/content breakpoints exist, so explicit-only mode writes none.
  expect(typeof wire.input).toBe("string"); expect(typeof wire.instructions).toBe("string");
  expect(wire).not.toHaveProperty("prompt_cache_retention");
  expect(wire.input).not.toContain("prompt_cache_breakpoint");
});

it("creates deterministic new review hashes without renewing the original authorization", async () => {
  const a = await prepareRevisedProfileChatOneShot(), b = await prepareRevisedProfileChatOneShot();
  expect(a).toEqual(b); expect(a.runId).not.toBe(original.runId);
  expect(a.approvalStatus).toBe("pending"); expect(a.liveEnabled).toBe(false);
  expect(a.executionStatus).toContain("disabled");
  expect(oneShotHash(a.providerRequest)).toBe(a.requestSha256);
  expect(oneShotManifestHash(a)).toBe(a.approvalManifestSha256);
  expect(createHash("sha256").update(JSON.stringify(a.providerRequest)).digest("hex")).toBe(a.serializedRequestSha256);
  expect(a.requestSha256).not.toBe(original.requestSha256);
  const now = Date.now(), consumedApproval = { status: "owner-approved", runId: original.runId, requestSha256: original.requestSha256,
    manifestSha256: original.approvalManifestSha256, reservationMicrousd: 10000, approvedAt: now - 100, expiresAt: now + 1000 };
  expect(() => assertOneShotApproval(a, consumedApproval)).toThrow("not owner-approved");
});

it.each(["original", "revised"])("proves openai 6.46.0 serializes the %s JSON unchanged (mock transport only)", async version => {
  const wire = (version === "original" ? original : await prepareRevisedProfileChatOneShot()).providerRequest;
  const { sdk, fetch } = interceptedSDK();
  const result = await sdk.responses.create(wire, { timeout: 15000, maxRetries: 0 }).withResponse();
  expect(fetch).toHaveBeenCalledTimes(1);
  const [url, options] = fetch.mock.calls[0];
  expect(String(url)).toBe("https://api.openai.com/v1/responses"); expect(options.method).toBe("POST");
  expect(options.body).toBe(JSON.stringify(wire));
  expect(JSON.parse(options.body)).toEqual(wire);
  expect(result.data.output_text).toBe(JSON.stringify(output));
});

it("captures actual SDK message/param/code/type and camel-case requestID from a mocked 400", async () => {
  const { sdk, fetch } = interceptedSDK({ status: 400, error: { message: "Unsupported value for 'prompt_cache_retention': 'in_memory'.",
    param: "prompt_cache_retention", code: "invalid_parameter", type: "invalid_request_error" } });
  let error; try { await sdk.responses.create(original.providerRequest).withResponse(); } catch (e) { error = e; }
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(error.requestID).toBe("req_mock_offline_only"); expect(error.request_id).toBeUndefined();
  expect(profileChatProviderDiagnostic(error)).toMatchObject({ status: 400, message: "Unsupported value for 'prompt_cache_retention': 'in_memory'.",
    code: "invalid_parameter", type: "invalid_request_error", param: "prompt_cache_retention", requestId: "req_mock_offline_only" });
});

it("redacts credentials and prompt data before truncation, without dumping headers or SDK internals", () => {
  const question = "PRIVATE SYNTHETIC QUESTION", secret = "a-test-credential-" + "x".repeat(1200);
  const body = { instructions: "PRIVATE INSTRUCTIONS", input: JSON.stringify({ question, SERVER_PROFILE: { facts: [{ label: "PRIVATE LABEL" }] } }) };
  const diagnostics = profileChatProviderDiagnostic({ status: 400, message: `${secret} ${question} PRIVATE LABEL Bearer abc.def email@example.invalid sk-test-secret123 eyJ0ZXN0.aW5mby.signature\n`,
    code: "invalid_parameter", param: "input", requestID: "req_test", headers: { authorization: secret }, request: body },
  { redactValues: profileChatDiagnosticRedactions(body, secret) });
  const text = JSON.stringify(diagnostics);
  for (const sensitive of [secret, question, "PRIVATE LABEL", "abc.def", "email@example.invalid", "sk-test-secret123", "eyJ0ZXN0", "authorization", "SERVER_PROFILE"])
    expect(text).not.toContain(sensitive);
  expect(diagnostics.message).toContain("[REDACTED]"); expect(diagnostics.param).toBe("input");
  expect(diagnostics.message.length).toBeLessThanOrEqual(1000);
  expect(Object.keys(diagnostics).sort()).toEqual(["name", "status", "message", "code", "type", "param", "requestId"].sort());
});

it("preserves missing error detail as unknown and supports nested/header-only SDK diagnostics", () => {
  expect(profileChatProviderDiagnostic({ status: 400, code: "invalid_parameter" })).toMatchObject({ status: 400, code: "invalid_parameter", message: null, param: null, requestId: null });
  expect(profileChatProviderDiagnostic({ error: { message: "Unsupported parameter", param: "input", code: "invalid_parameter" }, headers: new Headers({ "x-request-id": "req_header_only" }) }))
    .toMatchObject({ message: "Unsupported parameter", param: "input", code: "invalid_parameter", requestId: "req_header_only" });
  expect(profileChatProviderDiagnostic({ param: "input[0].content[0]", message: "input" }, { redactValues: ["input"] }))
    .toMatchObject({ param: "input[0].content[0]", message: "[REDACTED]" });
});

it("keeps provider diagnostics out of the student response and preserves fail-closed semantics", async () => {
  const { sdk, fetch } = interceptedSDK({ status: 400, error: { message: "INTERNAL MOCK ERROR", code: "invalid_parameter", param: "input", type: "invalid_request_error" } });
  const service = createProfileChatService({ enabled: true, model: "gpt-6-luna", client: sdk,
    readProfile: createFirebaseProfileChatReader({ getFirestore: offlineSyntheticProfileStore }) });
  const result = await service.answer(original.syntheticUid, original.localRequest);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(result).toMatchObject({ status: 503, body: { code: "chat_unavailable" } });
  expect(JSON.stringify(result)).not.toMatch(/INTERNAL MOCK ERROR|req_mock|invalid_parameter/);
});
