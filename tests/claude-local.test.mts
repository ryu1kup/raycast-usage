import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { localClaude } from "../src/local.ts";

test("only a recent, unexpired plan rejection supersedes the status line", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "claude-usage-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "projects"));
  const at = Date.now() - 3000;
  const reset = Math.floor(Date.now() / 1000) + 60;
  const saved = { at, rate_limits: { five_hour: { used_percentage: 27, resets_at: reset } } };
  await writeFile(join(dir, "raycast-usage.json"), JSON.stringify(saved));
  const path = join(dir, "projects", "session.jsonl");
  const rejection = (time: number, resetsAt: number, rateLimitType = "five_hour") => JSON.stringify({
    type: "assistant", error: "rate_limit", isApiErrorMessage: true, timestamp: new Date(time).toISOString(),
    quotaLimits: { status: "rejected", resetsAt, rateLimitType },
  });
  await writeFile(path, [rejection(at - 1, reset), rejection(at + 1, reset - 100), rejection(at + 2, reset, "model")].join("\n"));
  const status = await localClaude(dir);
  assert.equal(status?.data.windows[0].used, 27);
  assert.equal(status?.source, "Status line");
  await writeFile(path, rejection(at + 3, reset));
  const local = await localClaude(dir);
  assert.equal(local?.source, "Session log");
  assert.equal(local?.data.windows[0].used, 100);
  assert.equal(local?.data.windows[0].reset, reset * 1000);
});

test("a failed live request can use only the signed-in Claude account's usage cache", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "claude-cache-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, ".claude.json");
  const now = Date.now();
  const saved = {
    oauthAccount: { accountUuid: "current" },
    cachedUsageUtilization: {
      accountUuid: "old", fetchedAtMs: now,
      utilization: {
        five_hour: { utilization: 100, utilization_precise: 99.5, resets_at: new Date(now + 60000).toISOString() },
        seven_day: { utilization: 37 },
      },
    },
  };
  await writeFile(file, JSON.stringify(saved));
  assert.equal(await localClaude(dir), undefined);
  saved.cachedUsageUtilization.accountUuid = "current";
  await writeFile(file, JSON.stringify(saved));
  const reading = await localClaude(dir);
  assert.equal(reading?.data.at, now);
  assert.deepEqual(reading?.data.windows.map((w) => w.used), [99.5, 37]);
  assert.equal(reading?.data.windows[0].reset, now + 60000);
  assert.equal(reading?.source, "Claude Code");
  assert.ok(!JSON.stringify(reading).includes("current"));
});
