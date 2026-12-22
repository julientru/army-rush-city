// How numbers and times read on screen.

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatTime(seconds: number): string {
  const secs = Math.round(seconds);
  const h = Math.floor(secs / 3600), m = Math.floor(secs / 60) % 60, s = secs % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * A short number: 999, 1.5k, 12k, 3.4M. round says which way a fraction goes: "up" for what is
 * still needed (a box's life), "down" for what you have (resources).
 */
export function shortNumber(value: number, round: "up" | "down"): string {
  const n = round === "up" ? Math.ceil(value) : Math.floor(value);
  const trim = (s: string): string => s.replace(/\.0$/, "");
  if (n < 1000) return String(n);
  if (n < 1e4) return trim((n / 1000).toFixed(1)) + "k";
  if (n < 1e6) return Math.round(n / 1000) + "k";
  return trim((n / 1e6).toFixed(1)) + "M";
}
