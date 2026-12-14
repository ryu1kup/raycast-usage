import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/claude-status.mjs", import.meta.url));

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "claude status-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const settings = join(dir, "settings.json");
  const cache = join(dir, "raycast-usage.json");
  function run(args: string[], input = "") {
    return spawnSync(process.execPath, [script, ...args], {
      env: { HOME: dir, CLAUDE_CONFIG_DIR: dir },
      input,
      encoding: "utf8",
    });
  }
  return { run, settings, cache };
}

test("install and uninstall preserve other settings and file mode", (t) => {
  const { run, settings } = fixture(t);
  const original = { hooks: { Stop: [] }, theme: "light" };
  writeFileSync(settings, JSON.stringify(original), { mode: 0o640 });
  const mode = statSync(settings).mode;
  assert.equal(run(["install"]).status, 0);
  const { statusLine, ...rest } = JSON.parse(readFileSync(settings, "utf8"));
  assert.deepEqual(rest, original);
  assert.equal(statusLine.type, "command");
  assert.ok(statusLine.command.includes(process.execPath));
  assert.ok(statusLine.command.includes(script));
  assert.equal(statSync(settings).mode, mode);
  assert.equal(run(["install"]).status, 0);
  assert.equal(run(["uninstall"]).status, 0);
  assert.deepEqual(JSON.parse(readFileSync(settings, "utf8")), original);
  assert.equal(statSync(settings).mode, mode);
});

test("a new install runs the bridge from any directory without a PATH lookup", (t) => {
  const { run, settings, cache } = fixture(t);
  assert.equal(run(["uninstall"]).status, 0);
  assert.ok(!existsSync(settings));
  assert.equal(run(["install"]).status, 0);
  const { statusLine } = JSON.parse(readFileSync(settings, "utf8"));
  const dir = dirname(settings);
  const five_hour = { used_percentage: 20, resets_at: Math.floor(Date.now() / 1000) + 60 };
  const result = spawnSync("/bin/sh", ["-c", statusLine.command], {
    cwd: dir,
    env: { HOME: dir, CLAUDE_CONFIG_DIR: dir, PATH: "" },
    input: JSON.stringify({ rate_limits: { five_hour } }),
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "5h 80% left");
  assert.deepEqual(JSON.parse(readFileSync(cache, "utf8")).rate_limits, { five_hour });
});

test("leave invalid settings, symlinks and other status lines intact", (t) => {
  const { run, settings } = fixture(t);
  for (const content of ['{"statusLine":{"type":"command","command":"custom"}}', "{bad", "[]"]) {
    writeFileSync(settings, content);
    for (const action of ["install", "uninstall"]) {
      assert.notEqual(run([action]).status, 0);
      assert.equal(readFileSync(settings, "utf8"), content);
    }
  }
  rmSync(settings);
  writeFileSync(settings + ".target", "{}");
  symlinkSync(settings + ".target", settings);
  assert.notEqual(run(["install"]).status, 0);
  assert.equal(readFileSync(settings, "utf8"), "{}");
});

test("save only current quota fields and never read or write settings during capture", (t) => {
  const { run, settings, cache } = fixture(t);
  const before = Date.now();
  const resets_at = Math.floor(before / 1000) + 1200;
  const five_hour = { used_percentage: 37.5, resets_at };
  const seven_day = { used_percentage: 100, resets_at };
  const input = { cwd: "private", rate_limits: { five_hour: { ...five_hour, extra: "private" }, seven_day } };
  const result = run([], JSON.stringify(input));
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), "5h 62.5% left · 7d At limit");
  const { at, ...saved } = JSON.parse(readFileSync(cache, "utf8"));
  assert.ok(before <= at && at <= Date.now());
  assert.deepEqual(saved, { rate_limits: { five_hour, seven_day } });
  assert.equal(statSync(cache).mode & 0o777, 0o600);
  assert.ok(!existsSync(settings));
});

test("skip invalid windows and keep the last reading on empty or malformed input", (t) => {
  const { run, cache } = fixture(t);
  const resets_at = Math.floor(Date.now() / 1000) + 1200;
  const seven_day = { used_percentage: 0, resets_at };
  const five_hour = { used_percentage: "3", resets_at };
  assert.equal(run([], JSON.stringify({ rate_limits: { five_hour, seven_day } })).status, 0);
  const snapshot = readFileSync(cache, "utf8");
  assert.deepEqual(JSON.parse(snapshot).rate_limits, { seven_day });
  for (const input of [
    "{}", "{private", "null",
    JSON.stringify({ rate_limits: { five_hour: { used_percentage: 101, resets_at } } }),
    JSON.stringify({ rate_limits: { five_hour: { used_percentage: 2, resets_at: 1 } } }),
  ]) {
    const result = run([], input);
    assert.doesNotMatch(result.stdout + result.stderr, /private/);
    assert.equal(readFileSync(cache, "utf8"), snapshot);
  }
});
