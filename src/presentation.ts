import { localTime, percent, summarize, type Provider, type Quota } from "./quota.ts";
import { refreshMs, type Reading } from "./readings.ts";

export const providers: Provider[] = ["Claude", "Codex"];
export const usageUrls = {
  Claude: "https://claude.ai/settings/usage",
  Codex: "https://chatgpt.com/codex/settings/usage",
};

export function windowLine(w: Quota) {
  const status = w.used >= 100 ? "制限中" : "残り " + percent(100 - w.used);
  return `${w.label}　${status}　${w.reset ? localTime(w.reset) + " 更新" : "更新時刻不明"}`;
}

export function present({ provider, data, source }: Reading, now: number) {
  const expired = data && now - data.at > 24 * 60 * 60_000;
  // A weekly block can outlive the last day of local activity.
  const activeBlock = data?.windows.some((w) => w.used >= 100 && w.reset && w.reset > now);
  const summary = summarize(expired && !activeBlock ? undefined : data, now);
  const stale = !!data && (source === "前回の値" || now - data.at >= 2 * refreshMs);
  const updated = data ? `${localTime(data.at)} 取得 · ${source}` : "取得できませんでした";
  const tooltip = [...summary.windows.map(windowLine), updated].join("\n");
  const common = { provider, updated, tooltip, stale, windows: summary.windows };
  if (summary.state === "unknown") {
    return { ...common, title: provider, value: data ? "要更新" : "未取得", fraction: undefined, tone: "gray" };
  }
  if (summary.state === "limited") {
    const value = summary.reset ? localTime(summary.reset) : "解除未定";
    const title = provider + " 制限中";
    return {
      ...common, title, value, fraction: 0, tone: "red",
      tooltip: (summary.reset ? value + " 解除予定" : "解除時刻不明") + "\n" + tooltip,
    };
  }
  return {
    ...common, title: provider + " · " + summary.label, value: "残り " + percent(summary.remaining),
    fraction: summary.remaining / 100,
    tone: summary.remaining <= 10 ? "orange" : provider === "Claude" ? "coral" : "blue",
  };
}
