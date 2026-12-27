import test from "node:test";
import assert from "node:assert/strict";
const dir = new URL("../../public/runtime", import.meta.url).href;
const { LlmClient, openRouterFallbacks, isDailyLimit } = await import(dir + "/llm.js");

function sse(text) {
  const body = `data: ${JSON.stringify({ model: "m", choices: [{ delta: { content: text }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`;
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}
const busy = (msg = "Provider returned error") => new Response(JSON.stringify({ error: { message: msg, code: 429 } }), { status: 429, headers: { "Content-Type": "application/json", "Retry-After": "0.01" } });

test("free OpenRouter model gets openrouter/free as a backup", () => {
  assert.deepEqual(openRouterFallbacks("https://openrouter.ai/api/v1", "google/gemma-4-31b-it:free"), ["google/gemma-4-31b-it:free", "openrouter/free"]);
  assert.equal(openRouterFallbacks("https://openrouter.ai/api/v1", "openai/gpt-5"), null);
  assert.equal(openRouterFallbacks("https://api.otari.ai/api/v1", "x:free"), null);
  assert.equal(openRouterFallbacks("https://openrouter.ai/api/v1", "openrouter/free"), null);
});

test("busy reply is retried, then succeeds; body names the backups", async () => {
  const bodies = []; let n = 0;
  globalThis.fetch = async (_u, init) => { bodies.push(JSON.parse(init.body)); n++; return n < 3 ? busy() : sse("ok"); };
  const c = new LlmClient({ baseUrl: "https://openrouter.ai/api/v1", apiKey: "k" });
  const r = await c.chat({ model: "google/gemma-4-31b-it:free", messages: [{ role: "user", content: "hi" }] });
  assert.equal(r.content, "ok"); assert.equal(n, 3);
  assert.deepEqual(bodies[0].models, ["google/gemma-4-31b-it:free", "openrouter/free"]);
});

test("gives up after three retries with the usual message", async () => {
  let n = 0; globalThis.fetch = async () => { n++; return busy(); };
  const c = new LlmClient({ baseUrl: "https://openrouter.ai/api/v1", apiKey: "k" });
  await assert.rejects(c.chat({ model: "google/gemma-4-31b-it:free", messages: [] }), /limit/);
  assert.equal(n, 4);
});

test("a 503 from the model behind the router is retried too", async () => {
  let n = 0;
  globalThis.fetch = async () => { n++; return n < 2 ? new Response("{}", { status: 503, headers: { "Retry-After": "0.01" } }) : sse("ok"); };
  const c = new LlmClient({ baseUrl: "https://openrouter.ai/api/v1", apiKey: "k" });
  const r = await c.chat({ model: "google/gemma-4-31b-it:free", messages: [] });
  assert.equal(r.content, "ok"); assert.equal(n, 2);
});

test("daily allowance used up is not retried", async () => {
  let n = 0; globalThis.fetch = async () => { n++; return busy("Rate limit exceeded: free-models-per-day"); };
  const c = new LlmClient({ baseUrl: "https://openrouter.ai/api/v1", apiKey: "k" });
  await assert.rejects(c.chat({ model: "google/gemma-4-31b-it:free", messages: [] }), /used up.*5:30 AM/);
  assert.equal(n, 1); assert.ok(isDailyLimit("free-models-per-day"));
});
