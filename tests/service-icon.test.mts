import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { serviceIcon } from "../src/service-icon.ts";

test("reads the matching icon and reports a missing one", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "service-icon-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "claude-app-icon-hash.png"), "image");
  const dirs = [join(dir, "missing"), dir];
  assert.equal(serviceIcon("Claude", dirs), "data:image/png;base64," + Buffer.from("image").toString("base64"));
  assert.equal(serviceIcon("Codex", dirs), undefined);
});
