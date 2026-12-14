import { randomUUID } from "node:crypto";
import { chmodSync, linkSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

function save(file, data, previous) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = file + "." + randomUUID();
  try {
    writeFileSync(temp, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
    // An initial install must not replace a settings file created by another process.
    if (previous === null) return linkSync(temp, file);
    if (previous) {
      if (readFileSync(file, "utf8") !== previous.text) throw new Error("Settings changed. Retry the operation.");
      chmodSync(temp, previous.mode & 0o777);
    }
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function configure(action) {
  const file = join(dir, "settings.json");
  const stat = lstatSync(file, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error("Expected a regular settings.json file.");
  const text = stat ? readFileSync(file, "utf8") : "{}";
  let settings;
  try {
    settings = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON in settings.json.");
  }
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) throw new Error("Invalid settings.json.");

  const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  const command = [process.execPath, fileURLToPath(import.meta.url)].map(quote).join(" ");
  const statusLine = { type: "command", command };
  const installed = Object.hasOwn(settings, "statusLine");
  if (installed && !isDeepStrictEqual(settings.statusLine, statusLine)) {
    throw new Error("A different statusLine is configured. Settings were left unchanged.");
  }
  if (action === "install" && !installed) settings.statusLine = statusLine;
  else if (action === "uninstall" && installed) delete settings.statusLine;
  else return;
  save(file, settings, stat ? { text, mode: stat.mode } : null);
}

function capture() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return;
  }
  const at = Date.now();
  const rate_limits = {};
  const parts = [];
  for (const [key, label] of [["five_hour", "5h"], ["seven_day", "7d"]]) {
    const { used_percentage: used, resets_at: reset } = input?.rate_limits?.[key] ?? {};
    if (!Number.isFinite(used) || used < 0 || used > 100) continue;
    if (!Number.isSafeInteger(reset) || reset <= at / 1000 || reset >= 1e11) continue;
    rate_limits[key] = { used_percentage: used, resets_at: reset };
    const remaining = Math.round((100 - used) * 10) / 10;
    const status = used === 100 ? "At limit" : `${remaining || "<0.1"}% left`;
    parts.push(`${label} ${status}`);
  }
  if (!parts.length) return;
  save(join(dir, "raycast-usage.json"), { at, rate_limits });
  console.log(parts.join(" · "));
}

try {
  const args = process.argv.slice(2);
  if (!args.length) capture();
  else if (args.length === 1 && ["install", "uninstall"].includes(args[0])) configure(args[0]);
  else throw new Error("Usage: node scripts/claude-status.mjs [install|uninstall]");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
