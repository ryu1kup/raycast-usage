import { localTime, percent, summarize, type Provider, type Quota } from "./quota.ts";
import { refreshMs, type Reading } from "./readings.ts";

export const providers: Provider[] = ["Claude", "Codex", "Sakana Code"];
export const usageUrls: Record<Provider, string> = {
  Claude: "https://claude.ai/settings/usage",
  Codex: "https://chatgpt.com/codex/settings/usage",
  "Sakana Code": "https://console.sakana.ai/billing",
};
export const usageHelp: Record<Provider, string> = {
  Claude: "Sign in to Claude Code and run /usage",
  Codex: "Sign in to Codex and run /status",
  "Sakana Code": "Run sakana login and allow Keychain access if prompted",
};
const balanceFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function remainingLabel(remaining: number) {
  return `${percent(remaining)} left`;
}

export function resetLabel(w: Quota) {
  if (!w.reset) return "Reset unknown";
  return `${w.used >= 100 ? "Unlocks" : "Resets"} ${localTime(w.reset)}`;
}

export function windowLine(w: Quota) {
  const status = w.used >= 100 ? "At limit" : remainingLabel(100 - w.used);
  return `${w.label} · ${status} · ${resetLabel(w)}`;
}

export function present({ provider, data, source }: Reading, now: number) {
  const expired = data && now - data.at > 24 * 60 * 60_000;
  // A weekly block can outlive the last day of local activity.
  const activeBlock = data?.windows.some((w) => w.used >= 100 && w.reset && w.reset > now);
  const summary = summarize(expired && !activeBlock ? undefined : data, now);
  const stale = !!data && (source === "Cached" || now - data.at >= 2 * refreshMs);
  const updated = data ? `Updated ${localTime(data.at)}${source ? " · " + source : ""}` : "Could not load usage";
  const balance = !expired && data?.balanceMicroUsd !== undefined
    ? balanceFormat.format(Math.floor(data.balanceMicroUsd / 10_000) / 100)
    : undefined;
  const tooltip = [
    ...summary.windows.map(windowLine),
    ...(balance === undefined ? [] : [`Prepaid balance · ${balance}`]),
    updated,
  ].join("\n");
  const common = { provider, updated, tooltip, stale, windows: summary.windows, balance };
  if (summary.state === "unknown") {
    if (balance !== undefined && data?.windows.length === 0) {
      return { ...common, title: `${provider} · Prepaid balance`, value: balance, subtitle: provider,
        fraction: undefined, tone: "gray" };
    }
    return {
      ...common, title: provider, value: data ? "Outdated" : "No data", subtitle: provider,
      fraction: undefined, tone: "gray",
    };
  }
  if (summary.state === "limited") {
    const subtitle = summary.reset ? localTime(summary.reset) : "Reset unknown";
    return {
      ...common, title: `${provider} · At limit`, value: "At limit", subtitle, fraction: 0, tone: "red",
      tooltip: (summary.reset ? `Unlocks ${subtitle}` : subtitle) + "\n" + tooltip,
    };
  }
  // With an icon, Raycast shows the subtitle on the ring and the title on hover.
  const title = `${provider} · ${summary.label}`;
  return {
    ...common,
    title,
    value: remainingLabel(summary.remaining),
    subtitle: title,
    fraction: summary.remaining / 100,
    tone: summary.remaining <= 10 ? "orange" : provider === "Claude" ? "coral" : "blue",
  };
}
