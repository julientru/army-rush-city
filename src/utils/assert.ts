// Small checks that turn "this can't be missing" into a clear error instead of a silent undefined.

/** The value, or an Error naming what was missing. */
export function defined<T>(value: T | null | undefined, what = "value"): T {
  if (value === null || value === undefined) throw new Error(`Missing ${what}`);
  return value;
}

/** list[i], or an Error when i is out of range (with noUncheckedIndexedAccess every index can miss). */
export function at<T>(list: readonly T[], i: number, what = "item"): T {
  const value = list[i];
  if (value === undefined) throw new Error(`No ${what} at ${i} (of ${list.length})`);
  return value;
}

/** For the default branch of an exhaustive switch: TypeScript fails to build if a case is missing. */
export function unreachable(value: never): never {
  throw new Error(`Unexpected value: ${String(value)}`);
}
