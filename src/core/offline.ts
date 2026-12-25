// Turns on the service worker (src/sw/sw.ts), which keeps the whole site in the browser so the game
// works with no internet. Only in the built site: `npm run dev` has no sw.js, and a worker would
// keep old files while you edit.

/** Registers sw.js, which sits next to the pages. */
export function startOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => { /* no offline copy this time; the game still works online */ });
  });
}
