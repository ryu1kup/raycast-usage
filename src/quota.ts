export type Provider = "Claude" | "Codex" | "Sakana Code";
export type Quota = { label: string; used: number; reset?: number };
export type Snapshot = { at: number; windows: Quota[]; balanceMicroUsd?: number };

export function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function quota(label: string, used: unknown, end: unknown): Quota[] {
  if (typeof used !== "number" || !Number.isFinite(used) || used < 0) return [];
  const reset = typeof end === "number" ? end * 1000 : typeof end === "string" ? Date.parse(end) : NaN;
  return [{ label, used: Math.min(used, 100), reset: reset > 0 && Number.isFinite(reset) ? reset : undefined }];
}

export function parseClaude(value: unknown, at = Date.now()): Snapshot | undefined {
  const limits = record(value);
  const entries = Array.isArray(limits.limits) ? limits.limits.map(record) : [];
  const windows = [
    ["five_hour", "session", "5h"],
    ["seven_day", "weekly_all", "7d"],
  ].flatMap(([key, kind, label]) => {
    const w = record(limits[key] ?? entries.find((item) => item.kind === kind));
    return quota(label, w.utilization_precise ?? w.utilization ?? w.used_percentage ?? w.percent, w.resets_at);
  });
  return windows.length ? { at, windows } : undefined;
}

function duration(minutes: unknown, fallback: string): string {
  if (typeof minutes !== "number" || minutes <= 0) return fallback;
  if (minutes % 1440 === 0) return minutes / 1440 + "d";
  return minutes % 60 === 0 ? minutes / 60 + "h" : minutes + "m";
}

export function parseSakana(value: unknown, at = Date.now()): Snapshot | undefined {
  const usage = record(value);
  const { billing_mode: mode, window_seconds: seconds } = usage;
  const subscribed = mode === "subscription" || mode === "subscription_then_payasyougo";
  if (!subscribed && mode !== "payasyougo") return;

  const windowLabel = typeof seconds === "number" && seconds > 0 && seconds % 60 === 0
    ? duration(seconds / 60, "Window")
    : "Window";
  const windows = subscribed
    ? ([[windowLabel, usage.window_usage], ["7d", usage.weekly_usage]] as const).flatMap(([label, value]) => {
        const limit = record(value);
        return quota(label, limit.usage_percent, limit.reset_at);
      })
    : [];
  const balance = record(usage.pay_as_you_go).available_amount_micro_usd;
  if (typeof balance === "number" && Number.isSafeInteger(balance) && balance >= 0) {
    return { at, windows, balanceMicroUsd: balance };
  }
  return windows.length ? { at, windows } : undefined;
}

export function parseCodex(value: unknown, at = Date.now()): Snapshot | undefined {
  const limits = record(value);
  const id = limits.limitId ?? limits.limit_id;
  if (id && id !== "codex") return;
  const windows = ["primary", "secondary"].flatMap((key) => {
    const w = record(limits[key]);
    const label = duration(w.windowDurationMins ?? w.window_minutes, key === "primary" ? "Primary" : "Secondary");
    return quota(label, w.usedPercent ?? w.used_percent, w.resetsAt ?? w.resets_at);
  });
  const reason = limits.rateLimitReachedType ?? limits.rate_limit_reached_type;
  if (limits.spendControlReached || limits.spend_control_reached || (reason && reason !== "rate_limit_reached")) {
    windows.push({ label: "Account", used: 100 });
  } else if ((reason || limits.ordinaryUsageAllowed === false) && !windows.some((w) => w.used === 100)) {
    windows.push({ label: "Usage limit", used: 100 });
  }
  return windows.length ? { at, windows } : undefined;
}

export function summarize(data: Snapshot | undefined, now: number) {
  const windows = data?.windows.filter((w) => w.reset === undefined || w.reset > now) ?? [];
  const blockers = windows.filter((w) => w.used >= 100);
  if (blockers.length) {
    // Every exhausted window must reopen before the plan is available again.
    const reset = blockers.every((w) => w.reset) ? Math.max(...blockers.map((w) => w.reset!)) : undefined;
    return { state: "limited", reset, windows } as const;
  }
  // After a reset a previous reading cannot establish current availability.
  if (!windows.length || windows.length !== data?.windows.length) return { state: "unknown", windows } as const;
  const tightest = windows.reduce((a, b) => (a.used >= b.used ? a : b));
  return { state: "available", remaining: 100 - tightest.used, label: tightest.label, windows } as const;
}

export function percent(remaining: number) {
  if (remaining > 0 && remaining < 1) return "<1%";
  return Math.floor(remaining) + "%";
}

export function localTime(ms: number) {
  const date = new Date(ms);
  return `${date.getMonth() + 1}/${date.getDate()} ${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}
