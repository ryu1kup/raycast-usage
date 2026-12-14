import { open, readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseClaude, parseCodex, record, type Snapshot } from "./quota.ts";

type Parser = (event: Record<string, unknown>, at: number) => Snapshot | undefined;

// Session files can contain large tool outputs. Only parse candidate events from recent tails.
async function readTail(path: string, size: number, marker: string, parse: Parser) {
  const file = await open(path, "r");
  try {
    const buffer = Buffer.alloc(Math.min(256 * 1024, size));
    const { bytesRead } = await file.read(buffer, 0, buffer.length, size - buffer.length);
    const lines = buffer.toString("utf8", 0, bytesRead).split("\n");
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes(marker)) continue;
      try {
        const event = JSON.parse(lines[i]);
        const at = Date.parse(event.timestamp);
        if (!Number.isFinite(at) || at > Date.now()) continue;
        const snapshot = parse(event, at);
        if (snapshot) return snapshot;
      } catch {
        // Boundary lines can be incomplete while a session is active.
      }
    }
  } finally {
    await file.close();
  }
}

async function latestEvent(root: string, marker: string, parse: Parser) {
  // Resumed sessions still live under their original start date.
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
  const logs = entries.filter((entry) => entry.isFile() && entry.name.endsWith(".jsonl"));
  const files = await Promise.all(
    logs.map(async (entry) => {
      const path = join(entry.parentPath, entry.name);
      const info = await stat(path).catch(() => undefined);
      return info && { path, mtime: info.mtimeMs, size: info.size };
    }),
  );
  const recent = files.filter((file) => file !== undefined).sort((a, b) => b.mtime - a.mtime);
  let latest: Snapshot | undefined;
  for (const file of recent.slice(0, 8)) {
    if (latest && file.mtime < latest.at - 1000) break;
    const snapshot = await readTail(file.path, file.size, marker, parse).catch(() => undefined);
    if (snapshot && (!latest || snapshot.at > latest.at)) latest = snapshot;
  }
  return latest;
}

export function localCodex(root = join(process.env.CODEX_HOME || join(homedir(), ".codex"), "sessions")) {
  return latestEvent(root, '"rate_limits"', (event, at) => {
    const payload = record(event.payload);
    if (event.type === "event_msg" && payload.type === "token_count") return parseCodex(payload.rate_limits, at);
  });
}

export async function cachedClaude(file = process.env.CLAUDE_CONFIG_DIR
  ? join(process.env.CLAUDE_CONFIG_DIR, ".claude.json")
  : join(homedir(), ".claude.json")) {
  try {
    const { cachedUsageUtilization: saved, oauthAccount } = JSON.parse(await readFile(file, "utf8"));
    if (!saved?.accountUuid || saved.accountUuid !== oauthAccount?.accountUuid) return;
    if (!Number.isFinite(saved.fetchedAtMs) || saved.fetchedAtMs > Date.now()) return;
    return parseClaude(saved.utilization, saved.fetchedAtMs);
  } catch {
    return undefined;
  }
}

export async function localClaude(dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")) {
  let status: Snapshot | undefined;
  try {
    const saved = JSON.parse(await readFile(join(dir, "raycast-usage.json"), "utf8"));
    if (Number.isFinite(saved.at) && saved.at <= Date.now()) status = parseClaude(saved.rate_limits, saved.at);
  } catch {
    // The status-line integration is optional.
  }

  const cached = await cachedClaude(dir === join(homedir(), ".claude") ? undefined : join(dir, ".claude.json"));
  // A first turn rejected at the limit may not have produced status-line data yet.
  const rejection = await latestEvent(join(dir, "projects"), '"rate_limit"', (event, at) => {
    if (event.type !== "assistant" || event.isApiErrorMessage !== true || event.error !== "rate_limit") return;
    const limit = record(event.quotaLimits ?? record(event.apiErrorParams).rate_limit_info);
    if (limit.status !== "rejected" || typeof limit.resetsAt !== "number" || limit.resetsAt * 1000 <= Date.now()) return;
    const key = limit.rateLimitType;
    if (key !== "five_hour" && key !== "seven_day") return;
    return parseClaude({ [key]: { utilization: 100, resets_at: limit.resetsAt } }, at);
  });
  if (rejection && rejection.at > Math.max(status?.at ?? 0, cached?.at ?? 0)) {
    return { data: rejection, source: "Session log" as const };
  }
  if (cached && (!status || cached.at >= status.at)) return { data: cached, source: "Claude Code" as const };
  if (status) return { data: status, source: "Status line" as const };
}
