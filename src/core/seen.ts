// "Still playing": while a game page is on screen and someone has touched it in the last 3 minutes, it tells Supabase
// about once a minute (kids-games' supabase/update-12-site-stats.sql, site_seen), so the site's private stats can count players.
// A signed-in player is counted by their account; a signed-out one by a random id kept on this device
// (localStorage "jt-device", the same id for every game of the site). Nothing else is sent: no name, no score.
// The page says which game it is with <body data-game="army">.
import { hasShape, isString } from "../utils/guards";
import { loadJSON, loadString, saveString } from "../utils/storage";
import { online, rpc } from "../utils/supabase";
import { APP_VERSION } from "./version";

const EVERY = 60000, IDLE = 180000;
const DEVICE = "jt-device";
const isSession = hasShape<{ token: string }>({ token: isString });

function device(): string {
  const had = loadString(DEVICE);
  if (had && /^[A-Za-z0-9-]{8,40}$/.test(had)) return had;
  const id = crypto.randomUUID();
  saveString(DEVICE, id);
  return id;
}

const token = (): string | null => loadJSON("kids-games-player", isSession, null)?.token ?? null;

/** Starts the "still playing" ping for this page's game. */
export function startSeen(): void {
  const game = document.body.dataset["game"] ?? "";
  if (!online || !/^[a-z0-9-]{2,20}$/.test(game)) return;
  let lastSent = 0, lastTouch = Date.now();
  (["pointerdown", "keydown", "touchstart", "wheel"] as const).forEach((ev) => {
    addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true, capture: true });
  });
  const tick = (): void => {
    const now = Date.now();
    if (document.hidden || now - lastTouch > IDLE || now - lastSent < EVERY || !navigator.onLine) return;
    lastSent = now;
    rpc("site_seen", {
      p_token: token(), p_device: device(), p_game: game, p_mode: "", p_version: APP_VERSION,
      p_phone: matchMedia("(pointer: coarse)").matches,
    }, true).catch(() => { /* no internet: skip */ });
  };
  setInterval(tick, 10000);
  document.addEventListener("visibilitychange", tick);
  setTimeout(tick, 3000);
}
