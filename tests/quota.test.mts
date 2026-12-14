import assert from "node:assert/strict";
import { test } from "node:test";
import { localTime, parseClaude, parseCodex, percent, summarize } from "../src/quota.ts";
import { present } from "../src/presentation.ts";
import { due, openMs, refreshMs } from "../src/readings.ts";

const now = Date.parse("2026-12-13T15:30:00Z");
const reset = now + 60_000;
const later = reset + 86400_000;

test("Claude: use the smaller allowance, not a sum or an average", () => {
  const data = parseClaude({
    five_hour: { utilization: 5, resets_at: new Date(reset).toISOString() },
    seven_day: { utilization: 78, resets_at: new Date(later).toISOString() },
    model_scoped: [{ utilization: 100 }],
  }, now);
  const card = present({ provider: "Claude", checked: now, source: "CLI", data }, now);
  assert.equal(card.value, "22% left");
  assert.equal(card.subtitle, "Claude · 7d");
  assert.equal(card.title, "Claude · 7d");
  assert.equal(card.fraction, 0.22);
  assert.equal(card.windows[0].reset, reset);
  assert.equal(card.tooltip, [
    `5h · 95% left · Resets ${localTime(reset)}`,
    `7d · 22% left · Resets ${localTime(later)}`,
    `Updated ${localTime(now)} · CLI`,
  ].join("\n"));
});

test("the ring follows the tighter window even when both percentages round down to the same value", () => {
  const data = parseCodex({
    primary: { usedPercent: 64.2, windowDurationMins: 10080 },
    secondary: { usedPercent: 64.8, windowDurationMins: 300 },
  }, now);
  const card = present({ provider: "Codex", checked: now, source: "CLI", data }, now);
  assert.equal(card.value, "35% left");
  assert.equal(card.subtitle, "Codex · 5h");
  assert.equal(card.title, "Codex · 5h");
});

test("the ring preserves an unfamiliar window instead of guessing its duration", () => {
  const data = parseCodex({ primary: { usedPercent: 99.5, windowDurationMins: 90 } }, now);
  const card = present({ provider: "Codex", checked: now, source: "CLI", data }, now);
  assert.equal(card.value, "<1% left");
  assert.equal(card.subtitle, "Codex · 90m");
});

test("both blocked: show the last reset, then invalidate expired data", () => {
  const data = parseClaude({
    five_hour: { used_percentage: 100, resets_at: reset / 1000 },
    seven_day: { used_percentage: 100, resets_at: later / 1000 },
  }, now);
  const reading = { provider: "Claude", checked: now, data } as const;
  const card = present(reading, now);
  assert.equal(card.title, "Claude · At limit");
  assert.equal(card.value, "At limit");
  assert.equal(card.subtitle, localTime(later));
  assert.equal(card.fraction, 0);
  assert.ok(card.tooltip.startsWith(`Unlocks ${localTime(later)}\n`));
  assert.equal(present(reading, reset).subtitle, localTime(later));
  assert.equal(summarize(data, later).state, "unknown");
  assert.equal(due(reading, reset - 1), false);
  assert.equal(due(reading, reset), true);
});

test("Claude: accepts typed limits and ignores model-only limits", () => {
  const data = parseClaude({ limits: [
    { kind: "session", percent: 0 },
    { kind: "weekly_all", percent: 20 },
    { kind: "weekly_scoped", percent: 100 },
  ] }, now);
  assert.deepEqual(data?.windows.map((w) => w.used), [0, 20]);
});

test("Codex: either saturated window blocks the plan with a null reached flag", () => {
  const data = parseCodex({
    primary: { usedPercent: 100, windowDurationMins: 300, resetsAt: reset / 1000 },
    secondary: { usedPercent: 20, windowDurationMins: 10080, resetsAt: later / 1000 },
    rateLimitReachedType: null,
  }, now);
  const card = present({ provider: "Codex", checked: now, data }, now);
  assert.equal(card.title, "Codex · At limit");
  assert.equal(card.subtitle, localTime(reset));
  assert.equal(summarize(data, reset).state, "unknown");
});

test("a missing reset is not replaced by another window's reset", () => {
  const data = parseCodex({ secondary: { usedPercent: 100 }, primary: { usedPercent: 100, resetsAt: reset / 1000 } });
  assert.equal(present({ provider: "Codex", checked: now, data }, now).subtitle, "Reset unknown");
  const blocked = parseCodex({ primary: { usedPercent: 1 }, rateLimitReachedType: "workspace_member_credits_depleted" });
  assert.equal(summarize(blocked, now).state, "limited");
  assert.deepEqual(blocked?.windows.map((w) => w.label), ["Primary", "Account"]);
});

test("absent data, malformed percentages and unrelated buckets are not free capacity", () => {
  assert.equal(parseClaude({ five_hour: { utilization: null } }), undefined);
  assert.equal(parseCodex({ primary: { usedPercent: -1 } }), undefined);
  assert.equal(parseCodex({ limitId: "premium", primary: { usedPercent: 100 } }), undefined);
  assert.equal(present({ provider: "Codex", checked: now }, now).value, "No data");
  assert.equal(percent(0.02), "<1%");
  assert.equal(percent(0), "0%");
});

test("single-window and stale readings are labeled, old availability expires", () => {
  const data = parseCodex({ primary: { usedPercent: 0, windowDurationMins: 10080 } }, now);
  const reading = { provider: "Codex", checked: now, data } as const;
  assert.equal(present(reading, now).value, "100% left");
  assert.equal(present(reading, now).subtitle, "Codex · 7d");
  assert.equal(present(reading, now + 2 * refreshMs).stale, true);
  assert.equal(present(reading, now + 86400_001).value, "Outdated");
  assert.equal(present(reading, now + 86400_001).subtitle, "Codex");
  assert.equal(due(reading, now + refreshMs), true);
});

test("a cached fallback is stale even if its timestamp is recent", () => {
  const data = parseCodex({ secondary: { usedPercent: 10 } }, now);
  const card = present({ provider: "Codex", checked: now, source: "Cached", data }, now);
  assert.equal(card.stale, true);
  assert.equal(card.tooltip, `Secondary · 90% left · Reset unknown\nUpdated ${localTime(now)} · Cached`);
});

test("reset dates follow local time with padded hours and minutes", () => {
  assert.equal(localTime(new Date(2026, 11, 15, 0, 3).getTime()), "12/15 00:03");
});

test("a known weekly block remains visible until its reset even after an idle day", () => {
  const data = parseCodex({ secondary: { usedPercent: 100, resetsAt: later / 1000 } }, now);
  const reading = { provider: "Codex", checked: now, data } as const;
  const card = present(reading, later - 1);
  assert.equal(card.title, "Codex · At limit");
  assert.equal(card.subtitle, localTime(later));
  assert.equal(card.stale, true);
  assert.equal(present(reading, later).value, "Outdated");
});

test("explicitly denied included usage cannot be shown as available", () => {
  const data = parseCodex({ ordinaryUsageAllowed: false, primary: { usedPercent: 98 } }, now);
  assert.equal(summarize(data, now).state, "limited");
  assert.equal(data?.windows.at(-1)?.label, "Usage limit");
});

test("retry on the next refresh after an empty first response", () => {
  assert.equal(due({ provider: "Claude", checked: now }, now + 1000), true);
});

test("opening Raycast refreshes sooner than the regular schedule", () => {
  const data = { at: now, windows: [{ label: "5h", used: 10, reset: later }] };
  const reading = { provider: "Claude", checked: now, data } as const;
  assert.equal(due(reading, now + openMs - 1, openMs), false);
  assert.equal(due(reading, now + openMs, openMs), true);
  assert.equal(due(reading, now + openMs), false);
  assert.equal(due(reading, now, 0), true);
});
