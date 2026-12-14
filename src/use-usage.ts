import { Cache, Color } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { present, providers } from "./presentation";
import { openMs, readUsage, refreshMs, type Reading } from "./readings";

// Older readings contain localized window and source labels.
const cache = new Cache({ namespace: "limits-v2" });

export function tint(tone: string) {
  switch (tone) {
    case "red": return Color.Red;
    case "orange": return Color.Orange;
    case "coral": return "#ED9064";
    case "blue": return Color.Blue;
    default: return Color.SecondaryText;
  }
}

function cached(): Reading[] {
  try {
    return JSON.parse(cache.get("readings") ?? "[]");
  } catch {
    return [];
  }
}

export function useUsage() {
  const [readings, setReadings] = useState(cached);
  const [isLoading, setLoading] = useState(true);
  const busy = useRef(false);
  const refresh = useCallback(async (maxAge: number) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const previous = cached();
      const next = await Promise.all(
        providers.map((name) => readUsage(name, previous.find((p) => p.provider === name), maxAge)),
      );
      setReadings(next);
      cache.set("readings", JSON.stringify(next));
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh(openMs);
    const timer = setInterval(() => void refresh(refreshMs), 60_000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { isLoading, refresh: () => refresh(0), cards: readings.map((r) => present(r, Date.now())) };
}
