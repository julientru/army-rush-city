// Type guards for data that comes from outside the code (localStorage, JSON from Supabase), so
// what is read is checked before it is trusted.

export type Guard<T> = (value: unknown) => value is T;

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
export const isString = (v: unknown): v is string => typeof v === "string";
export const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

export function isArrayOf<T>(guard: Guard<T>): Guard<T[]> {
  return (v: unknown): v is T[] => Array.isArray(v) && v.every(guard);
}

export function isRecordOf<T>(guard: Guard<T>): Guard<Record<string, T>> {
  return (v: unknown): v is Record<string, T> => isRecord(v) && Object.values(v).every(guard);
}

export function isNullable<T>(guard: Guard<T>): Guard<T | null> {
  return (v: unknown): v is T | null => v === null || guard(v);
}

/** An object with at least these keys, each passing its guard. */
export function hasShape<T extends object>(shape: { [K in keyof T]-?: Guard<T[K]> }): Guard<T> {
  return (v: unknown): v is T =>
    isRecord(v) && (Object.keys(shape) as (keyof T & string)[]).every((k) => shape[k](v[k]));
}

/** Keys of an object, typed as its own keys (Object.keys only gives string[]). */
export function keysOf<T extends object>(o: T): (keyof T & string)[] {
  return Object.keys(o) as (keyof T & string)[];
}
