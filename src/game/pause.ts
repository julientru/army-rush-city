// Pause and save, in every view.
// The ⏸️ button (or P / Escape) stops the battle and the city. While a battle is on, it is saved
// in this browser (localStorage, nothing is sent anywhere) every second, and when the page is
// hidden. Switching between 2D, 3D and FPS keeps the same battle, so the save has no view in it.
// When the page opens with a saved battle, it asks: keep playing, or start again?
//
// The game calls createPause({...}) once, skips update() while pause.paused, and gives a
// resume(saved) that puts the saved battle back (see restoreBattle).
import { ERAS } from "../city/data";
import { t } from "../core/i18n";
import type { City, CityState } from "../types/city";
import type { Battle, GameState, LevelId, SavedBattle, TransientList } from "../types/game";
import { el, find, keepTap } from "../utils/dom";
import { isNumber, isRecord, type Guard } from "../utils/guards";
import { loadJSON, removeKey, saveJSON } from "../utils/storage";

const VERSION = 1;
/** What flies around for a moment is not saved. */
const SKIP_LISTS: readonly TransientList[] = ["bullets", "shots", "fx", "tumblers"];

/** A saved battle, as kept in this browser. */
export interface SaveFile {
  v: typeof VERSION;
  at: number;
  level: LevelId;
  city: CityState | null;
  g: SavedBattle;
}

/** Only what describe() reads is checked: the rest is put into a fresh battle, which has every field. */
const isSaveFile: Guard<SaveFile> = (v): v is SaveFile =>
  isRecord(v) && v["v"] === VERSION && isRecord(v["g"]) && isNumber(v["g"]["wave"]) &&
  (v["city"] === null || (isRecord(v["city"]) && isNumber(v["city"]["round"]) && isNumber(v["city"]["era"])));

/** The battle as plain data. */
function pack(g: Battle): SavedBattle {
  const { missed, bullets: _b, shots: _s, fx: _f, tumblers: _t, ...rest } = g;
  return JSON.parse(JSON.stringify({ ...rest, missed: Array.from(missed) })) as SavedBattle;
}

/** Puts a saved battle into a fresh one (so a field one version has and another lacks gets its start value). */
export function restoreBattle(fresh: Battle, saved: SavedBattle): Battle {
  Object.assign(fresh, saved);
  fresh.missed = new Set(saved.missed);
  SKIP_LISTS.forEach((k) => { fresh[k] = []; });
  fresh.banner = null;
  fresh.shake = 0;
  fresh.hurt = 0;
  return fresh;
}

export interface PauseOptions {
  /** Where the battle is kept in this browser. */
  key: string;
  game(): Battle;
  state(): GameState;
  level(): LevelId;
  levelName(id: LevelId): string;
  city: City;
  /** Puts a saved battle back and plays it. */
  resume(saved: SaveFile): void;
  /** Goes back to the start screen. */
  restart(): void;
}

export interface Pause {
  readonly paused: boolean;
  pause(): void;
  save(): void;
  clear(): void;
  resume(): void;
}

export function createPause(opts: PauseOptions): Pause {
  const read = (): SaveFile | null => loadJSON<SaveFile | null>(opts.key, (v): v is SaveFile | null => isSaveFile(v), null);
  const write = (s: SaveFile): void => { saveJSON(opts.key, s); };
  const clear = (): void => { removeKey(opts.key); };
  let paused = false;

  // One ⏸️ on the battle, one on the city (the battle goes on behind the city).
  function pauseButton(after: Element): HTMLButtonElement {
    const b = el("button", "btn pause-btn", "⏸️");
    b.type = "button";
    b.setAttribute("aria-label", t("Pause"));
    b.hidden = true;
    after.after(b);
    b.addEventListener("click", (e) => { e.stopPropagation(); pause(); b.blur(); });
    keepTap(b);
    return b;
  }
  const btns = [pauseButton(find(document, ".hud .home")), pauseButton(find(document, ".city .city-back"))];

  const box = el("div", "pause");
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `
    <div class="pause-card">
      <div class="pause-title"></div>
      <div class="pause-info"></div>
      <div class="pause-note"></div>
      <div class="pause-btns">
        <button class="btn go" type="button" data-act="play"></button>
        <button class="btn warn" type="button" data-act="again"></button>
        <a class="btn home" href="../index.html"></a>
      </div>
    </div>`;
  document.body.appendChild(box);
  const ui = {
    title: find(box, ".pause-title"),
    info: find(box, ".pause-info"),
    note: find(box, ".pause-note"),
    play: find(box, "[data-act=play]", HTMLButtonElement),
    again: find(box, "[data-act=again]", HTMLButtonElement),
    home: find(box, ".home", HTMLAnchorElement),
  };
  ui.play.textContent = t("▶️ Keep playing");
  ui.again.textContent = t("🔄 Start again");
  // Same "Julien's projects" grid icon as the top bar and the other games.
  ui.home.innerHTML = find(document, ".hud .home svg", SVGElement).outerHTML;
  ui.home.append(t("Julien's projects"));
  const PAUSE_NOTE = t("💾 Your battle is saved on this device.");
  ui.note.textContent = PAUSE_NOTE;
  // Taps on the box must not reach the battle behind it.
  keepTap(box);

  let onPlay = (): void => undefined, onAgain = (): void => undefined;
  function ask(title: string, info: string, play: () => void, again: () => void, home: boolean): void {
    ui.title.textContent = title;
    ui.info.textContent = info;
    ui.home.hidden = !home;
    onPlay = play;
    onAgain = again;
    box.hidden = false;
    document.documentElement.classList.add("paused");
    ui.play.focus();
  }
  function close(): void {
    box.hidden = true;
    document.documentElement.classList.remove("paused");
  }
  ui.play.addEventListener("click", () => { close(); onPlay(); });
  ui.again.addEventListener("click", () => { close(); onAgain(); });

  // "🌊 Wave 4 · Normal · 🏛️ Ancient Greece"
  function describe(s: SaveFile): string {
    const parts = ["🌊 " + t("Wave {n}", { n: s.city ? s.city.round + 1 : s.g.wave + 1 }), opts.levelName(s.level)];
    const era = s.city ? ERAS[s.city.era] : undefined;
    if (era) parts.push(era.emoji + " " + era.name);
    return parts.join(" · ");
  }

  const snapshot = (): SaveFile => ({ v: VERSION, at: Date.now(), level: opts.level(), city: opts.city.save(), g: pack(opts.game()) });

  function save(): void {
    if (opts.state() === "playing") write(snapshot());
  }

  function play(): void {
    paused = false;
  }

  function pause(): void {
    if (paused || opts.state() !== "playing") return;
    paused = true;
    save();
    ask(t("⏸️ Paused"), describe(snapshot()), play, () => { paused = false; clear(); opts.restart(); }, true);
  }

  // P or Escape pauses and goes on. Only those keys are kept from the page, and only when they do something.
  window.addEventListener("keydown", (e) => {
    if (e.key !== "p" && e.key !== "P" && e.key !== "Escape") return;
    if (box.hidden && opts.state() === "playing") { e.preventDefault(); pause(); }
    else if (paused) { e.preventDefault(); close(); play(); }
  });

  // A phone that goes to sleep, or a switch to another app: pause and save straight away.
  document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });
  window.addEventListener("pagehide", save);

  // Every second while the battle is on: save it. A lost or won battle has nothing to come back to.
  let lastState = opts.state(), ticks = 0;
  setInterval(() => {
    const st = opts.state();
    btns.forEach((b) => { b.hidden = st !== "playing"; });
    if (st === "playing" && !paused && ++ticks % 4 === 0) save();
    else if ((st === "over" || st === "won") && st !== lastState) clear();
    lastState = st;
  }, 250);

  // A saved battle from last time: go on, or start again?
  const saved = read();
  if (saved) {
    ask(t("👋 Welcome back!"), describe(saved), () => { opts.resume(saved); }, clear, false);
    ui.note.textContent = t("You have a battle saved on this device.");
  }
  // Once the welcome question is answered, the note is about the pause again.
  box.addEventListener("click", (e) => {
    if (e.target instanceof Element && e.target.closest("[data-act]")) ui.note.textContent = PAUSE_NOTE;
  });

  return {
    get paused() { return paused; },
    pause, save, clear,
    resume() { close(); play(); },
  };
}

/** True while a dialog of the pause (the pause card or the welcome question) is up. */
export const pauseOpen = (): boolean => document.documentElement.classList.contains("paused");
