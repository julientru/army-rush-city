// Supabase project for player accounts and best scores (see supabase/README.md in kids-games).
// The project's URL and its public key (Project Settings → API Keys: the "publishable" key, or the
// legacy "anon public" key). Both are safe to publish: row-level security in kids-games'
// supabase/setup.sql decides what anyone can do. Left empty, the game still works and keeps best
// scores on this device only.
export interface SupabaseConfig {
  readonly url: string;
  readonly key: string;
}

export const SUPABASE: SupabaseConfig = {
  url: "https://evwcfqrhrfvaovboevto.supabase.co",
  key: "sb_publishable_gfw0jfYXsgoG7uCF5edgMg_Wui6a95e",
};
