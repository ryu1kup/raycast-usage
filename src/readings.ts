import { query } from "./cli.ts";
import { localClaude, localCodex } from "./local.ts";
import type { Provider, Snapshot } from "./quota.ts";
import { querySakana } from "./sakana.ts";

export type Reading = {
  provider: Provider;
  checked: number;
  source?: "CLI" | "Usage API" | "Claude Code" | "Session log" | "Status line" | "Cached";
  data?: Snapshot;
};

export const refreshMs = 5 * 60_000;
// Opening Raycast starts a new run. Accept only a reading this recent, so quick reopening stays cheap.
export const openMs = 30_000;

export function due(previous: Reading, now: number, maxAge = refreshMs) {
  if (!previous.data) return true;
  if (now < previous.checked || now - previous.checked >= maxAge) return true;
  return previous.data?.windows.some((w) => w.reset && previous.checked < w.reset && now >= w.reset) ?? false;
}

export async function readUsage(provider: Provider, previous?: Reading, maxAge = refreshMs): Promise<Reading> {
  if (previous && !due(previous, Date.now(), maxAge)) return previous;
  if (provider === "Sakana Code") {
    const data = await querySakana();
    const checked = Date.now();
    return data
      ? { provider, checked, source: "Usage API", data }
      : { provider, checked, source: "Cached", data: previous?.data };
  }
  const live = await query(provider).catch(() => undefined);
  if (live) return { provider, checked: Date.now(), source: "CLI", data: live };

  const local = provider === "Claude"
    ? await localClaude().catch(() => undefined)
    : { data: await localCodex().catch(() => undefined), source: "Session log" as const };
  const checked = Date.now();
  if (local?.data && (!previous?.data || local.data.at >= previous.data.at)) {
    return { provider, checked, ...local };
  }
  return { provider, checked, source: "Cached", data: previous?.data };
}
