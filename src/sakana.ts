import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { parseSakana, record } from "./quota.ts";

const exec = promisify(execFile);
const credential = "system/api_key";

async function loadApiKey() {
  const envKey = process.env.SAKANA_API_KEY?.trim();
  if (envKey) return envKey;

  // Signed releases store the API key in Keychain. macOS may ask for access.
  const saved = await exec("/usr/bin/security", [
    "find-generic-password", "-s", "sakanacode", "-a", `cred:${credential}`, "-w",
  ], { timeout: 30_000 }).catch(() => undefined);
  const key = saved?.stdout.trim();
  if (key) return key;

  // Source builds use Sakana Code's credential file instead.
  const root = process.env.SAKANA_HOME || join(homedir(), ".sakana");
  const json = await readFile(join(root, "credentials.json"), "utf8").catch(() => undefined);
  if (!json) return;
  const stored = record(record(JSON.parse(json)).credentials)[credential];
  if (typeof stored === "string") return stored.trim();
}

export async function querySakana(loadKey = loadApiKey, request = fetch) {
  try {
    const key = await loadKey();
    if (!key) return;
    const response = await request("https://api.sakana.ai/v1/usage", {
      headers: { Authorization: `Bearer ${key}` },
      redirect: "error",
      signal: AbortSignal.timeout(7000),
    });
    if (response.ok) return parseSakana(await response.json());
  } catch {
    // Never log credential reads or API responses.
  }
}
