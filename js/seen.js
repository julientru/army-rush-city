// "Still playing": while a game page is on screen and someone has touched it in the last 3 minutes, it tells Supabase
// about once a minute (supabase/update-12-site-stats.sql, site_seen), so the site's private stats can count players.
// A signed-in player is counted by their account; a signed-out one by a random id kept on this device
// (localStorage "jt-device", the same id for every game of the site). Nothing else is sent: no name, no score.
// The same file is in kids-games (js/seen.js) and army-rush-city (js/seen.js): change it here and copy it to the other.
// The page says which game it is with <body data-game="memory"> (else the game's folder name is used).
// Needs js/config.js (window.KIDS_GAMES_SUPABASE) and js/version.js (APP_VERSION) before it.
(function () {
  const cfg = window.KIDS_GAMES_SUPABASE || {};
  const url = String(cfg.url || "").replace(/\/+$/, "");
  const key = String(cfg.key || "");
  if (!url || !key) return;
  const folder = (location.pathname.match(/\/games\/([a-z0-9-]+)\//) || [])[1];
  const game = document.body.getAttribute("data-game") || folder;
  if (!game || !/^[a-z0-9-]{2,20}$/.test(game)) return;

  const EVERY = 60000, IDLE = 180000;
  let lastSent = 0, lastTouch = Date.now();
  ["pointerdown", "keydown", "touchstart", "wheel"].forEach(function (ev) {
    addEventListener(ev, function () { lastTouch = Date.now(); }, { passive: true, capture: true });
  });

  function device() {
    let id = null;
    try { id = localStorage.getItem("jt-device"); } catch (e) { /* private window */ }
    if (!id || !/^[A-Za-z0-9-]{8,40}$/.test(id)) {
      id = crypto.randomUUID ? crypto.randomUUID()
        : Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      try { localStorage.setItem("jt-device", id); } catch (e) { /* kept until the page closes */ }
    }
    return id;
  }
  function token() {
    try { const p = JSON.parse(localStorage.getItem("kids-games-player")); return (p && p.token) || null; } catch (e) { return null; }
  }
  function tick() {
    const t = Date.now();
    if (document.hidden || t - lastTouch > IDLE || t - lastSent < EVERY || navigator.onLine === false) return;
    lastSent = t;
    const h = { apikey: key, "Content-Type": "application/json" };
    if (key.indexOf("eyJ") === 0) h.Authorization = "Bearer " + key;
    fetch(url + "/rest/v1/rpc/site_seen", {
      method: "POST", headers: h, keepalive: true,
      body: JSON.stringify({ p_token: token(), p_device: device(), p_game: game, p_mode: "",
        p_version: typeof APP_VERSION === "string" ? APP_VERSION : "",
        p_phone: !!(window.matchMedia && matchMedia("(pointer: coarse)").matches) }),
    }).catch(function () { /* no internet: skip */ });
  }
  setInterval(tick, 10000);
  document.addEventListener("visibilitychange", tick);
  setTimeout(tick, 3000);
})();
