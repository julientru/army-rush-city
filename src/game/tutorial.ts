// A short tutorial, a few big cards with a picture and one or two lines each.
// Only the cards about the controls change with the view (2D, 3D or FPS).
//
// The first time someone plays, it shows the battle cards, then the city cards. Switching to
// another view later shows only its own controls card. The ❓ button shows it all again.
// What was seen is kept in this browser.
//
//   const tutorial = createTutorial({ view, placeButton(btn) {…}, cityOn() {…} });
//   tutorial.open      // true while a card is up: the game stops its battle meanwhile
//   tutorial.view(v)   // the game switched to view v: its controls card, the first time
import { t } from "../core/i18n";
import type { ViewMode } from "../types/game";
import { at as itemAt } from "../utils/assert";
import { button, el, find, keepTap } from "../utils/dom";
import { isBoolean, isRecord, isRecordOf, type Guard } from "../utils/guards";
import { loadJSON, saveJSON } from "../utils/storage";

const STORE = "kids-games-army-tutorial";

/** One card: a big picture (emoji), and a line in English (translated when shown). anim moves the picture. */
export interface Card {
  readonly pic: string;
  readonly text: string;
  readonly anim?: "slide" | "aim" | "pop";
}

interface Seen {
  battle?: boolean;
  switch?: boolean;
  city?: boolean;
  views?: Partial<Record<ViewMode, boolean>>;
}
const maybe = (v: unknown): v is boolean | undefined => v === undefined || isBoolean(v);
const isSeen: Guard<Seen> = (v): v is Seen =>
  isRecord(v) && maybe(v["battle"]) && maybe(v["switch"]) && maybe(v["city"]) && (v["views"] === undefined || isRecordOf(isBoolean)(v["views"]));

// How to aim, for each view. 2D and 3D have the same controls.
const SLIDE: Card = {
  pic: "👆", anim: "slide",
  text: "Slide your finger on the field to move your army. You can also hold ⬅️ ➡️, or use the arrow keys.",
};
const CONTROLS: Readonly<Record<ViewMode, Card>> = {
  "2d": SLIDE,
  "3d": SLIDE,
  fps: {
    pic: "🎯", anim: "aim",
    text: "You are behind the wall! Tap or drag to move the cross-hair: your army shoots where it points. Hold ⬅️ ➡️ to look around.",
  },
};

// The 2D / 3D / FPS buttons. People who played before they came see it on its own, once.
const SWITCH: Card = { pic: "👀", text: "Tap 2D, 3D or FPS at the top to see the battle another way. It goes on just as it was!" };

function battleCards(view: ViewMode): Card[] {
  return [
    { pic: "🪖", text: "Your army shoots all by itself! Stop the enemy before it breaks in." },
    CONTROLS[view],
    SWITCH,
    { pic: "📦", anim: "pop", text: "Shoot a box to open it: a new weapon, more soldiers, a bigger wall or a shield." },
    { pic: "🧱❤️", text: "The enemy breaks your wall first, then hits your ❤️. Don't let it reach zero!" },
    { pic: "👑", anim: "pop", text: "Knock out the King Tank to win the game. Tap the field to start!" },
  ];
}

function cityCards(view: ViewMode): Card[] {
  const cards: Card[] = [
    { pic: "🏘️", text: "Tap 🏘️ to open your city. Careful: the battle goes on while you are there!" },
    { pic: "👷", text: "Give your people jobs. Farmers 🌾 make the food that everyone eats." },
    { pic: "🏠", anim: "pop", text: "Build houses so more people come. Your city grows through 20 ages, from the Stone Age to the AI Empire!" },
    { pic: "⚔️", text: "Your city makes your army: barracks train soldiers, the lab finds weapons, bricks fix the wall." },
  ];
  if (view !== "2d") cards.push({ pic: "🔭", text: "Tap the map to explore your city: fly over it like a bird, or walk in its streets." });
  return cards;
}

export interface TutorialOptions {
  view: ViewMode;
  placeButton(btn: HTMLButtonElement): void;
  cityOn(): boolean;
}

export interface Tutorial {
  readonly open: boolean;
  go(step: number): void;
  close(): void;
  /** Shows a list of cards: "battle", "city", "controls", "all", or the cards themselves. */
  show(what: "battle" | "city" | "controls" | "all" | Card[]): void;
  view(v: ViewMode): void;
}

// Keys while a card is up are for the card only (Enter / → next, ← back, Escape skips).
// Set up when this module loads, before the game and the city add their own keys, so it runs first.
let current: Tutorial | null = null;
window.addEventListener("keydown", (e) => {
  if (!current) return;
  e.stopImmediatePropagation();
  if (e.key === "Tab") return;
  e.preventDefault();
  if (e.key === "Escape") current.close();
  else if (e.key === "ArrowLeft") current.go(-1);
  else if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
    if (e.repeat) return;
    current.go(1);
  }
}, true);
window.addEventListener("keyup", (e) => { if (current) e.stopImmediatePropagation(); }, true);

export function createTutorial(opts: TutorialOptions): Tutorial {
  let view = opts.view;
  const seen = loadJSON(STORE, isSeen, {});

  const box = el("div", "tuto");
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `
    <div class="tuto-card">
      <div class="tuto-pic" aria-hidden="true"></div>
      <p class="tuto-text" aria-live="polite"></p>
      <div class="tuto-dots" aria-hidden="true"></div>
      <div class="tuto-btns">
        <button class="btn tuto-skip" type="button"></button>
        <button class="btn tuto-back" type="button">◀️</button>
        <button class="btn tuto-next" type="button"></button>
      </div>
    </div>`;
  document.body.appendChild(box);
  const ui = {
    pic: find(box, ".tuto-pic"), text: find(box, ".tuto-text"), dots: find(box, ".tuto-dots"),
    skip: find(box, ".tuto-skip", HTMLButtonElement), back: find(box, ".tuto-back", HTMLButtonElement), next: find(box, ".tuto-next", HTMLButtonElement),
  };
  ui.skip.textContent = t("Skip");
  ui.back.setAttribute("aria-label", t("Back"));
  box.setAttribute("aria-label", t("How to play"));

  let cards: Card[] = [], at = 0;

  function paint(): void {
    const card = itemAt(cards, at);
    ui.pic.textContent = card.pic;
    ui.pic.className = "tuto-pic" + (card.anim ? " " + card.anim : "");
    ui.text.textContent = t(card.text);
    ui.dots.textContent = "";
    cards.forEach((_c, i) => { ui.dots.appendChild(el("i", i === at ? "on" : null)); });
    ui.dots.hidden = cards.length < 2;
    ui.back.hidden = at === 0;
    ui.skip.hidden = at === cards.length - 1;
    ui.next.textContent = at === cards.length - 1 ? t("👍 Got it!") : t("Next ▶️");
  }

  const help = button("btn tuto-help", "❓", t("How to play"));

  const api: Tutorial = {
    get open() { return current === api; },
    go(step) {
      if (at + step >= cards.length) { api.close(); return; }
      at = Math.max(0, at + step);
      paint();
    },
    close() {
      if (current !== api) return;
      current = null;
      box.hidden = true;
      help.focus();
    },
    show(what) {
      if (Array.isArray(what)) cards = what;
      else if (what === "battle") cards = battleCards(view);
      else if (what === "city") cards = cityCards(view);
      else if (what === "controls") cards = [CONTROLS[view]];
      else cards = battleCards(view).concat(opts.cityOn() ? cityCards(view) : []);
      at = 0;
      current = api;
      box.hidden = false;
      paint();
      ui.next.focus();
    },
    view(v) {
      if (v === view) return;
      view = v;
      firstTime();
    },
  };

  ui.next.addEventListener("click", () => { api.go(1); });
  ui.back.addEventListener("click", () => { api.go(-1); });
  ui.skip.addEventListener("click", () => { api.close(); });
  // A tap on the card must never reach the battle behind it.
  keepTap(box);

  keepTap(help);
  help.addEventListener("click", (e) => {
    e.stopPropagation();
    help.blur();
    api.show("all");
  });
  opts.placeButton(help);

  // First time in any view: the battle cards. First time in this view only: its controls
  // (and the 2D / 3D / FPS card for people who played before it came).
  function firstTime(): void {
    const views = seen.views ?? {};
    seen.views = views;
    let list: Card[] = [];
    if (!seen.battle) list = battleCards(view);
    else {
      if (!views[view]) list.push(CONTROLS[view]);
      if (!seen.switch) list.push(SWITCH);
    }
    // The city cards come after the battle ones, the first time.
    if (opts.cityOn() && !seen.city) {
      list = list.concat(cityCards(view));
      seen.city = true;
    }
    seen.battle = seen.switch = true;
    views[view] = true;
    // 2D and 3D have the same controls, so seeing one is seeing both.
    if (view !== "fps") views["2d"] = views["3d"] = true;
    saveJSON(STORE, seen);
    if (!list.length) return;
    // A card already up (the city cards, say) is not cut short: these come after it.
    if (current && current !== api) return;
    if (current === api) {
      cards = cards.concat(list.filter((c) => !cards.includes(c)));
      paint();
    } else api.show(list);
  }
  firstTime();

  return api;
}
