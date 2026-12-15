import assert from "node:assert/strict";
import { test } from "node:test";
import { present } from "../src/presentation.ts";
import { parseSakana } from "../src/quota.ts";
import { querySakana } from "../src/sakana.ts";

test("Sakana Code maps subscription usage, optional resets and the prepaid balance", () => {
  const at = Date.parse("2026-12-15T00:00:00Z");
  const reset = "2026-12-21T00:00:00Z";
  const data = parseSakana({
    billing_mode: "subscription_then_payasyougo",
    window_seconds: 18_000,
    window_usage: { usage_percent: 0, reset_at: null },
    weekly_usage: { usage_percent: 70.25, reset_at: reset },
    pay_as_you_go: { available_amount_micro_usd: 12_345_678 },
  }, at);
  assert.deepEqual(data, {
    at,
    windows: [{ label: "5h", used: 0, reset: undefined }, { label: "7d", used: 70.25, reset: Date.parse(reset) }],
    balanceMicroUsd: 12_345_678,
  });
  const card = present({ provider: "Sakana Code", checked: at, data }, at);
  assert.equal(card.value, "29% left");
  assert.equal(card.balance, "$12.34");
});

test("Sakana Code renders a zero prepaid balance without a quota gauge and expires it", () => {
  const data = parseSakana({
    billing_mode: "payasyougo",
    window_usage: { usage_percent: 100 },
    pay_as_you_go: { available_amount_micro_usd: 0 },
  }, 100);
  const reading = { provider: "Sakana Code" as const, checked: 100, data };
  assert.deepEqual(data?.windows, []);
  assert.equal(present(reading, 100).value, "$0.00");
  assert.equal(present(reading, 100).fraction, undefined);
  assert.equal(present(reading, 100 + 86_400_001).value, "Outdated");
  assert.equal(parseSakana({ billing_mode: "postpaid_invoice" }), undefined);
});

test("Sakana Code uses the fixed usage URL and handles missing or rejected auth", async () => {
  const calls: Parameters<typeof fetch>[] = [];
  let response = new Response(null, { status: 401 });
  const request: typeof fetch = async (...args) => {
    calls.push(args);
    return response;
  };
  assert.equal(await querySakana(async () => undefined, request), undefined);
  assert.equal(calls.length, 0);
  assert.equal(await querySakana(async () => "test-key", request), undefined);
  assert.equal(calls.length, 1);
  const [url, options] = calls[0];
  assert.equal(url, "https://api.sakana.ai/v1/usage");
  assert.deepEqual(options?.headers, { Authorization: "Bearer test-key" });
  assert.equal(options?.redirect, "error");

  response = Response.json({ billing_mode: "payasyougo", pay_as_you_go: { available_amount_micro_usd: 1_000_000 } });
  assert.equal((await querySakana(async () => "test-key", request))?.balanceMicroUsd, 1_000_000);
});
