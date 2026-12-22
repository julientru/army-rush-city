/** Monday 00:00 of the week `d` is in, on this device's clock. */
export function weekStart(d: Date | string | number = Date.now()): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** "2026-10-27" on this device's calendar. */
export function dayKey(d: Date): string {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
