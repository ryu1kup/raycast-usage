import { query } from "./cli.ts";
import { localClaude, localCodex } from "./local.ts";
import type { Provider, Snapshot } from "./quota.ts";

export type Reading = {
  provider: Provider;
  checked: number;
  source?: "CLI" | "Claude Code" | "セッション" | "ステータスライン" | "前回の値";
  data?: Snapshot;
};

export const refreshMs = 5 * 60_000;

export function due(previous: Reading, now: number) {
  if (!previous.data) return true;
  if (now < previous.checked || now - previous.checked >= refreshMs) return true;
  return previous.data?.windows.some((w) => w.reset && previous.checked < w.reset && now >= w.reset) ?? false;
}

export async function readUsage(provider: Provider, previous?: Reading, force = false): Promise<Reading> {
  if (previous && !force && !due(previous, Date.now())) return previous;
  const live = await query(provider).catch(() => undefined);
  if (live) return { provider, checked: Date.now(), source: "CLI", data: live };

  const local = provider === "Claude"
    ? await localClaude().catch(() => undefined)
    : { data: await localCodex().catch(() => undefined), source: "セッション" as const };
  const checked = Date.now();
  if (local?.data && (!previous?.data || local.data.at >= previous.data.at)) {
    return { provider, checked, ...local };
  }
  return { provider, checked, source: "前回の値", data: previous?.data };
}
