// The one place that talks to Supabase's REST API (accounts, scores and the "still playing" ping).
import { SUPABASE } from "../core/config";

const url = SUPABASE.url.replace(/\/+$/, "");
const key = SUPABASE.key;

/** True when a Supabase project is set in config.ts. */
export const online = Boolean(url && key);

/** The headers every request needs. Legacy "anon" keys are JWTs and go in Authorization too; new publishable keys don't. */
export function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = { apikey: key };
  if (json) h["Content-Type"] = "application/json";
  if (key.startsWith("eyJ")) h["Authorization"] = "Bearer " + key;
  return h;
}

/** Calls one of the functions in kids-games' supabase/setup.sql. */
export async function rpc(name: string, args: Record<string, unknown>, keepalive = false): Promise<unknown> {
  const res = await fetch(url + "/rest/v1/rpc/" + name, { method: "POST", headers: headers(true), body: JSON.stringify(args), keepalive });
  if (!res.ok) throw new Error("Supabase " + res.status);
  return res.json() as Promise<unknown>;
}

/** Reads rows from a table or view (path is "table?select=...&filters"). */
export async function read(path: string): Promise<unknown> {
  const res = await fetch(url + "/rest/v1/" + path, { headers: headers(false) });
  if (!res.ok) throw new Error("Supabase " + res.status);
  return res.json() as Promise<unknown>;
}
