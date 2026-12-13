import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { localCodex } from "../src/local.ts";

async function sessions(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "codex-rollouts-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

const now = Math.floor(Date.now() / 1000);
function event(at: number, used: number, id: string | null = "codex") {
  return JSON.stringify({
    type: "event_msg",
    timestamp: new Date(at * 1000).toISOString(),
    payload: {
      type: "token_count",
      rate_limits: {
        ...(id === null ? {} : { limit_id: id }),
        primary: { used_percent: used, window_minutes: 300, resets_at: now + 900 },
        secondary: { used_percent: 34, window_minutes: 10080, resets_at: now + 3600 },
      },
    },
  });
}

test("reads the latest Codex event in a resumed session even when a newer file was touched", async (t) => {
  const root = await sessions(t);
  const resumed = join(root, "2025", "12", "31");
  const other = join(root, "2026", "01", "01");
  await mkdir(resumed, { recursive: true });
  await mkdir(other, { recursive: true });
  const lines = [
    "x".repeat(500_000),
    event(now - 90, 71),
    event(now - 20, 100),
    event(now - 15, 12, "premium"),
    event(now - 10, 23).replace("event_msg", "response_item"),
    event(now - 5, 22).replace("token_count", "message"),
    event(now, 11).slice(0, -3),
  ];
  await writeFile(join(resumed, "rollout-a.jsonl"), lines.join("\n"));
  const touched = join(other, "rollout-b.jsonl");
  await writeFile(touched, event(now - 50, 85));
  await utimes(touched, now + 1, now + 1);
  const snapshot = await localCodex(root);
  assert.equal(snapshot?.at, (now - 20) * 1000);
  assert.deepEqual(snapshot.windows.map(({ used, reset }) => [used, reset]), [
    [100, (now + 900) * 1000],
    [34, (now + 3600) * 1000],
  ]);
});

test("accepts legacy events with no bucket identifier", async (t) => {
  const root = await sessions(t);
  await writeFile(join(root, "rollout.jsonl"), event(now, 40, null));
  assert.equal((await localCodex(root))?.windows[0].used, 40);
});

test("returns no snapshot for missing, empty, or unrelated logs", async (t) => {
  const root = await sessions(t);
  assert.equal(await localCodex(join(root, "absent")), undefined);
  assert.equal(await localCodex(root), undefined);
  await writeFile(join(root, "rollout.jsonl"), event(now, 10, "premium"));
  assert.equal(await localCodex(root), undefined);
});
