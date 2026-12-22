// Languages: English, French and Cantonese (written in Traditional Chinese, zh-HK).
// The first visit picks a language from the browser settings; a choice made with the
// switch on the hub is remembered in this browser. ?lang=fr (or en, zh-HK) forces one.
//
// The English text is the key: t("Easy") gives "Facile" in French, and anything
// with no translation stays in English. "{n}" in a text is filled from the second
// argument: t("Wave {n} done!", { n: 3 }).
// Each module adds its own texts with addStrings when it loads. Once every module has loaded, the
// page calls translatePage(document.body): every text and aria-label in it that has a translation
// is swapped, so plain HTML needs no markup.
import { loadString, saveString } from "../utils/storage";

export type LangCode = "en" | "fr" | "zh-HK";
/** The languages with a table of translations (English is the key). */
export type TranslatedLang = Exclude<LangCode, "en">;
/** Texts for one language: a translation, or a list of them (see list()). */
export type StringTable = Readonly<Record<string, string | readonly string[]>>;
export type StringTables = Partial<Record<TranslatedLang, StringTable>>;
export type Vars = Readonly<Record<string, string | number>>;

export const LANGS: readonly { code: LangCode; label: string }[] = [
  { code: "en", label: "English" },
  { code: "fr", label: "Français" },
  { code: "zh-HK", label: "廣東話" },
];
const STORE = "kids-games-lang";
const dict: Record<TranslatedLang, Record<string, string | readonly string[]>> = { fr: {}, "zh-HK": {} };

function known(code: string | null): LangCode | null {
  return LANGS.find((l) => l.code === code)?.code ?? null;
}

// Browser language tags to one of ours: fr-CA → fr, yue / zh-HK / zh-MO / zh-Hant → zh-HK.
function fromTag(raw: string | undefined): LangCode | null {
  const tag = (raw ?? "").toLowerCase();
  if (tag === "fr" || tag.startsWith("fr-")) return "fr";
  if (tag === "yue" || tag.startsWith("yue-") || tag.startsWith("zh-hk") || tag.startsWith("zh-mo") || tag.startsWith("zh-hant")) return "zh-HK";
  if (tag === "en" || tag.startsWith("en-")) return "en";
  return null;
}

function detect(): LangCode {
  const forced = new URLSearchParams(location.search).get("lang");
  if (forced) {
    const code = known(forced) ?? fromTag(forced);
    if (code) return code;
  }
  const mine = known(loadString(STORE));
  if (mine) return mine;
  const tags = navigator.languages.length ? navigator.languages : [navigator.language];
  for (const tag of tags) {
    const code = fromTag(tag);
    if (code) return code;
  }
  return "en";
}

export const lang: LangCode = detect();
document.documentElement.lang = lang;

const squash = (s: string): string => s.replace(/\s+/g, " ").trim();
const table = (): Record<string, string | readonly string[]> | null => (lang === "en" ? null : dict[lang]);

/** The translation of text (or text itself), with {name} filled from vars. */
export function t(text: string, vars?: Vars): string {
  const found = table()?.[squash(text)];
  const out = typeof found === "string" ? found : text;
  if (!vars) return out;
  return out.replace(/\{(\w+)\}/g, (m: string, k: string) => {
    const v = vars[k];
    return v === undefined ? m : String(v);
  });
}

/** A list of texts (like random cheers): the translated list, or the English one. */
export function list(texts: readonly string[]): readonly string[] {
  const found = table()?.["[" + texts.join("|") + "]"];
  return Array.isArray(found) ? found : texts;
}

/** Adds translations. A list is kept under its own key, a text under its squashed English. */
export function addStrings(tables: StringTables): void {
  for (const code of ["fr", "zh-HK"] as const) {
    const from = tables[code];
    if (!from) continue;
    for (const [k, v] of Object.entries(from)) dict[code][Array.isArray(v) ? k : squash(k)] = v;
  }
}

/** Swaps every translated text node, aria-label and title under root, keeping the spaces around them. */
export function translatePage(root: HTMLElement): void {
  if (lang === "en") return;
  const words = dict[lang];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) if (walker.currentNode instanceof Text) nodes.push(walker.currentNode);
  nodes.forEach((node) => {
    const raw = node.nodeValue ?? "";
    const found = words[squash(raw)];
    if (typeof found !== "string") return;
    node.nodeValue = (/^\s*/.exec(raw)?.[0] ?? "") + found + (/\s*$/.exec(raw)?.[0] ?? "");
  });
  root.querySelectorAll("[aria-label]").forEach((e) => {
    e.setAttribute("aria-label", t(e.getAttribute("aria-label") ?? ""));
  });
  root.querySelectorAll<HTMLElement>("[title]").forEach((e) => {
    e.title = t(e.title);
  });
  document.title = t(document.title);
}

function choose(code: LangCode): void {
  saveString(STORE, code);
  // Drop a forced ?lang= so the new choice wins, then reload in the new language.
  // Going to the same address only jumps to its #hash (the hub keeps #players=2 there)
  // without reloading, so that case needs a real reload.
  const url = new URL(location.href);
  url.searchParams.delete("lang");
  if (url.href !== location.href) location.href = url.href;
  else if (code !== lang) location.reload();
}

/** Buttons to pick a language, filled into an element on the page (the hub has one). */
export function makeSwitch(holder: HTMLElement): void {
  LANGS.forEach((l) => {
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.lang = l.code;
    btn.textContent = l.label;
    btn.setAttribute("aria-pressed", String(l.code === lang));
    btn.addEventListener("click", () => { choose(l.code); });
    holder.appendChild(btn);
  });
}

// Texts shared by many games.
addStrings({
  fr: {
    "Back to games": "Retour aux jeux",
    "Julien's projects": "Projets de Julien",
    "Easy": "Facile",
    "Medium": "Moyen",
    "Hard": "Difficile",
    "New game": "Nouvelle partie",
    "Play": "Jouer",
    "Play again": "Rejouer",
    "Restart": "Recommencer",
    "▶️ Play": "▶️ Jouer",
    "🔄 Again": "🔄 Encore",
    "😊 Good try!": "😊 Bien essayé !",
    "🏆 You win!": "🏆 Tu as gagné !",
    "⭐ Score:": "⭐ Score :",
    "🏆 Best:": "🏆 Record :",
    "👆 Moves:": "👆 Coups :",
    "⭐ Stars:": "⭐ Étoiles :",
    "Row {r} column {c}": "Ligne {r} colonne {c}",
    "Choose the board size": "Choisis la taille du plateau",
  },
  "zh-HK": {
    "Back to games": "返去遊戲",
    "Julien's projects": "Julien 嘅作品",
    "Easy": "容易",
    "Medium": "中等",
    "Hard": "困難",
    "New game": "新一局",
    "Play": "開始",
    "Play again": "再玩",
    "Restart": "重新開始",
    "▶️ Play": "▶️ 開始",
    "🔄 Again": "🔄 再嚟",
    "😊 Good try!": "😊 好叻呀，下次再嚟！",
    "🏆 You win!": "🏆 你贏咗！",
    "⭐ Score:": "⭐ 分數：",
    "🏆 Best:": "🏆 最高分：",
    "👆 Moves:": "👆 步數：",
    "⭐ Stars:": "⭐ 星星：",
    "Row {r} column {c}": "第 {r} 排，第 {c} 個",
    "Choose the board size": "揀板嘅大細",
  },
});
