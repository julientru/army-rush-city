// Player accounts and best scores, kept in Supabase (see supabase/README.md in kids-games).
// The sign-in window of kids-games (makeBar) is not used here: login.html has its own form.
// Kids sign in with a name and a 4 to 6 digit PIN. The game calls submit(game, score, level)
// when a round ends. The score is kept on this device first (for its best scores and in case
// the internet is down), then sent to Supabase when someone is signed in. Scores made while
// signed out are sent the next time someone signs in on this device.
// With no project in core/config.ts, everything stays on this device.
import type { Board, GameInfo, LocalScore, Player, ScoreRow } from "../types/accounts";
import { formatTime } from "../utils/format";
import { hasShape, isArrayOf, isNullable, isNumber, isRecord, isRecordOf, isString, type Guard } from "../utils/guards";
import { loadJSON, saveJSON } from "../utils/storage";
import { online as hasProject, read, rpc } from "../utils/supabase";
import { addStrings, t } from "./i18n";

export const online = hasProject;

const SESSION = "kids-games-player";   // Player
const WAITING = "kids-games-waiting";  // scores not sent yet: LocalScore[]
const LOCAL = "kids-games-bests";      // bests on this device: { "game|level": score }
const HISTORY = "kids-games-history";  // every round on this device, for badges: LocalScore[]

const isPlayer: Guard<Player> = hasShape<Player>({ token: isString, id: isString, name: isString });
const isLocalScore: Guard<LocalScore> = (v): v is LocalScore =>
  isRecord(v) && isString(v["game"]) && isString(v["level"]) && isNumber(v["score"]) && isString(v["played_at"]) &&
  (v["owner"] === null || isString(v["owner"])) && (v["at"] === undefined || isNumber(v["at"]));
const isLocalScores = isArrayOf(isLocalScore);
const isBests = isRecordOf(isNumber);
const isScoreRow: Guard<ScoreRow> = (v): v is ScoreRow =>
  isRecord(v) && isString(v["game"]) && isString(v["level"]) && isNumber(v["score"]) &&
  (v["played_at"] === undefined || isString(v["played_at"])) &&
  (v["player_id"] === undefined || isString(v["player_id"])) && (v["username"] === undefined || isString(v["username"]));
const isScoreRows = isArrayOf(isScoreRow);

// The games with a score, in the order the Best scores page shows them.
// fastest: the score is the seconds it took to win, and the smallest is the best.
// Those games have one list for each level (and mode), since only the same level compares.
// also: older games that are now part of this one, whose scores count in its lists (Army Rush
// 3D and Army Rush FPS are now views of Army Rush, so their wins are Army Rush wins).
// pick: only the rows of those games this list takes. Army Rush City sends its wins as "army"
// with a "-city" level (as "Manage my city" did when it was a box in Army Rush), and has its own lists.
const isCity = (r: ScoreRow): boolean => r.level.endsWith("-city");
export const GAMES: readonly GameInfo[] = [
  { id: "army", emoji: "🪖", name: "Army Rush", unit: "⏱️ Time to win", fastest: true, also: ["army3d", "armyfps"], pick: (r) => !isCity(r) },
  { id: "armycity", emoji: "🏰", name: "Army Rush City", unit: "⏱️ Time to win", fastest: true, also: ["army"], pick: isCity },
  { id: "tetris", emoji: "🎉", name: "Block Party", unit: "⭐ Points" },
  { id: "jump", emoji: "🐸", name: "Jumpy Frog", unit: "🪨 Rocks" },
  { id: "simon", emoji: "🎵", name: "Copy Me", unit: "🎵 Copied" },
  { id: "odd", emoji: "🔍", name: "Odd One Out", unit: "⭐ Stars" },
  { id: "ferries", emoji: "⛴️", name: "Hong Kong Ferries", unit: "⭐ Stars" },
  { id: "math", emoji: "🚀", name: "Math Rocket", unit: "⭐ Stars" },
  { id: "tables", emoji: "🥚", name: "Times Table Eggs", unit: "⭐ Stars" },
  { id: "wobbly", emoji: "🦒", name: "Wobbly Tower", unit: "🦒 Characters stacked" },
  { id: "candy", emoji: "🍭", name: "Candy Shop", unit: "⭐ Stars" },
  { id: "bricks", emoji: "🧱", name: "Legoworld", unit: "🧱 Bricks" },
];

const gameOf = (id: string): GameInfo => GAMES.find((g) => g.id === id || (g.also ?? []).includes(id)) ?? { id };
/** Is score a better than score b in this game? */
export const better = (id: string, a: number, b: number): boolean => (gameOf(id).fastest ? a < b : a > b);
// The order of the lists on the Best scores page: easiest first, then the same with a city.
const LEVELS = ["", "easy", "normal", "hard", "mega"];
const levelOrder = (l: string): number => LEVELS.indexOf(l.replace(/-city$/, "")) + (l.endsWith("-city") ? LEVELS.length : 0);

let player: Player | null = loadJSON(SESSION, isNullable(isPlayer), null);
const listeners: ((p: Player | null) => void)[] = [];
// Called once a new score has been sent (or kept here if it couldn't be): the badges check then.
const scoreListeners: (() => void)[] = [];

function changed(): void {
  listeners.forEach((fn) => { fn(player); });
}

/** The signed-in player, or null. */
export const currentPlayer = (): Player | null => player;
/** The signed-in player when there is a Supabase project, else null. */
export const signedIn = (): Player | null => (online ? player : null);

const ERRORS: Readonly<Record<string, string>> = {
  bad_name: "Names are 2 to 16 letters or numbers, no spaces.",
  bad_pin: "The PIN is 4 to 6 numbers.",
  name_taken: "Someone already has that name. Try another one!",
  wrong: "That name and PIN don't match. Try again!",
  locked: "Too many wrong PINs. Wait 10 minutes and try again.",
};

const isEntered = hasShape<{ token: string; player_id: string; username: string }>({ token: isString, player_id: isString, username: isString });
const errorOf = (out: unknown): string | null => (isRecord(out) && isString(out["error"]) ? out["error"] : null);

async function enter(fn: "log_in" | "sign_up", rawName: string, rawPin: string): Promise<Player> {
  if (!online) throw new Error(t("Scores are only kept on this device for now."));
  const name = rawName.trim(), pin = rawPin.trim();
  if (!/^[A-Za-z0-9]{2,16}$/.test(name)) throw new Error(t(ERRORS["bad_name"] ?? ""));
  if (!/^[0-9]{4,6}$/.test(pin)) throw new Error(t(ERRORS["bad_pin"] ?? ""));
  let out: unknown;
  try {
    out = await rpc(fn, { p_username: name, p_pin: pin });
  } catch {
    throw new Error(t("Can't reach the internet. Try again later."));
  }
  const error = errorOf(out);
  if (error !== null || !isEntered(out)) throw new Error(t((error !== null ? ERRORS[error] : undefined) ?? "Something went wrong. Try again!"));
  player = { token: out.token, id: out.player_id, name: out.username };
  saveJSON(SESSION, player);
  await send();
  changed();
  return player;
}

/** Signs in an existing player: gives the player, or throws an Error whose message is ready to show. */
export const logIn = (name: string, pin: string): Promise<Player> => enter("log_in", name, pin);
/** Makes a new player: gives the player, or throws an Error whose message is ready to show. */
export const signUp = (name: string, pin: string): Promise<Player> => enter("sign_up", name, pin);

export function logOut(): void {
  if (player && online) rpc("log_out", { p_token: player.token }).catch(() => undefined);
  player = null;
  saveJSON(SESSION, null);
  changed();
}

// Two scores are the same score if they were made at the same moment in the same game.
const sameScore = (a: LocalScore, b: LocalScore): boolean =>
  a.game === b.game && a.level === b.level && a.score === b.score && a.played_at === b.played_at && a.at === b.at;

// Sends the scores waiting on this device: the signed-in player's own, and any made signed out.
let sending = false;
async function send(): Promise<void> {
  if (!online || !player || sending) return;
  const me = player;
  const mine = loadJSON(WAITING, isLocalScores, []).filter((s) => !s.owner || s.owner === me.id);
  if (!mine.length) return;
  sending = true;
  try {
    const batch = mine.slice(0, 50);
    const out = await rpc("add_scores", {
      p_token: me.token,
      p_scores: batch.map((s) => ({ game: s.game, level: s.level, score: s.score, played_at: s.played_at })),
    });
    if (errorOf(out) === "signed_out") {
      if (player === me) logOut();
      return;
    }
    // Sent (or not a possible score): drop them. Read the list again, a new score may have come in.
    saveJSON(WAITING, loadJSON(WAITING, isLocalScores, []).filter((s) => !batch.some((b) => sameScore(b, s))));
    if (mine.length > batch.length) setTimeout(() => { void send(); }, 0);
  } catch {
    // No internet: they stay on this device and go next time.
  } finally {
    sending = false;
  }
}

/** The game calls this when a round ends. level is the difficulty, like "easy" ("" if none). */
export function submit(game: string, rawScore: number, level = ""): void {
  const score = Math.floor(rawScore);
  if (!(score > 0)) return;
  const best = loadJSON(LOCAL, isBests, {});
  const k = game + "|" + level;
  const was = best[k];
  if (was === undefined || better(game, score, was)) {
    best[k] = score;
    saveJSON(LOCAL, best);
  }
  const played_at = new Date().toISOString();
  const owner = player ? player.id : null;
  const waiting = loadJSON(WAITING, isLocalScores, []);
  waiting.push({ game, level, score, played_at, at: Date.now(), owner });
  // Keep the list small if nobody signs in for a long time: the latest 200.
  saveJSON(WAITING, waiting.slice(-200));
  saveJSON(HISTORY, loadJSON(HISTORY, isLocalScores, []).concat({ game, level, score, played_at, owner }).slice(-500));
  void send().finally(() => { scoreListeners.forEach((fn) => { fn(); }); });
}

/** The rounds played on this device (the latest 500). With a player, theirs and the ones played signed out. */
export function history(owner?: string): ScoreRow[] {
  const all = loadJSON(HISTORY, isLocalScores, []);
  return (owner ? all.filter((s) => !s.owner || s.owner === owner) : all).map(toRow);
}

const toRow = (s: LocalScore): ScoreRow => ({ game: s.game, level: s.level, score: s.score, played_at: s.played_at });

/** The signed-in player's scores not sent yet. */
export function waitingFor(id: string): ScoreRow[] {
  return loadJSON(WAITING, isLocalScores, []).filter((s) => !s.owner || s.owner === id).map(toRow);
}

async function readRows(path: string): Promise<ScoreRow[]> {
  const rows = await read(path);
  if (!isScoreRows(rows)) throw new Error("Supabase: unexpected rows");
  return rows;
}

/** Every score of one player, from every device, the oldest first. */
export function playerScores(id: string): Promise<ScoreRow[]> {
  return readRows("scores?select=game,level,score,played_at&player_id=eq." + encodeURIComponent(id) + "&order=played_at.asc&limit=5000");
}

const isPeople = isArrayOf(hasShape<{ id: string; username: string }>({ id: isString, username: isString }));

/** Every score played from `from` and before `to` (or now), with the player's name, the oldest first. */
export async function scoresBetween(from: Date, to?: Date): Promise<ScoreRow[]> {
  let when = "played_at=gte." + encodeURIComponent(from.toISOString());
  if (to) when = "and=(played_at.gte." + encodeURIComponent(from.toISOString()) + ",played_at.lt." + encodeURIComponent(to.toISOString()) + ")";
  const rows = await readRows("scores?select=game,level,score,played_at,player_id&" + when + "&order=played_at.asc&limit=10000");
  const ids = [...new Set(rows.map((r) => r.player_id).filter(isString))];
  const names = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 100) {
    const people = await read("players?select=id,username&id=in.(" + ids.slice(i, i + 100).join(",") + ")");
    if (!isPeople(people)) throw new Error("Supabase: unexpected players");
    people.forEach((p) => names.set(p.id, p.username));
  }
  return rows.flatMap((r) => {
    const username = r.player_id === undefined ? undefined : names.get(r.player_id);
    return username === undefined ? [] : [{ ...r, username }];
  });
}

/** Each player's best in each game and level, out of a list of scores (the oldest first): a tie goes to whoever got there first. */
export function bestOf(rows: readonly ScoreRow[]): ScoreRow[] {
  const best = new Map<string, ScoreRow>();
  rows.forEach((r) => {
    const k = r.game + "|" + r.level + "|" + (r.player_id ?? "");
    const was = best.get(k);
    if (!was || better(r.game, r.score, was.score)) best.set(k, r);
  });
  return [...best.values()];
}

/** Every player's best in every game and level. */
export function bestScores(): Promise<ScoreRow[]> {
  return readRows("best_scores?select=game,player_id,username,level,score&order=played_at.asc");
}

/**
 * Rows in lists, one per game and level, in the page's order, the best first in each.
 * Equal scores keep the order they came in (the earliest first). With the older games of a game
 * folded in, each player keeps only their best of them all.
 */
export function boards(rows: readonly ScoreRow[]): Board[] {
  const out: Board[] = [];
  GAMES.forEach((g) => {
    const ids = [g.id, ...(g.also ?? [])];
    const mine = rows.filter((r) => ids.includes(r.game) && (!g.pick || g.pick(r)));
    [...new Set(mine.map((r) => r.level))].sort((a, b) => levelOrder(a) - levelOrder(b)).forEach((level) => {
      let list = mine.filter((r) => r.level === level);
      list.sort((a, b) => (g.fastest ? a.score - b.score : b.score - a.score));
      if (g.also) list = list.filter((r, i) => list.findIndex((o) => (o.player_id ?? "") === (r.player_id ?? "")) === i);
      out.push({ game: g, level, rows: list });
    });
  });
  return out;
}

/** The bests kept on this device. */
export function localBest(): ScoreRow[] {
  return Object.entries(loadJSON(LOCAL, isBests, {})).map(([k, score]) => {
    const [game = "", level = ""] = k.split("|");
    return { game, level, score };
  });
}

/** How a score reads: a time for the games you win the fastest, else the number. */
export const showScore = (id: string, score: number): string => (gameOf(id).fastest ? formatTime(score) : String(score));

/** Level names for the Best scores page. */
export function levelName(level: string): string {
  if (!level) return "";
  const names: Readonly<Record<string, string>> = { easy: "Easy", normal: "Normal", hard: "Hard", mega: "Mega-hard" };
  const base = level.replace(/-city$/, "");
  return t(names[base] ?? base);
}

export const onChange = (fn: (p: Player | null) => void): void => { listeners.push(fn); };
export const onScore = (fn: () => void): void => { scoreListeners.push(fn); };
export const redraw = changed;

addStrings({
  fr: {
    "Names are 2 to 16 letters or numbers, no spaces.": "Un nom, c'est 2 à 16 lettres ou chiffres, sans espace.",
    "The PIN is 4 to 6 numbers.": "Le code, c'est 4 à 6 chiffres.",
    "Someone already has that name. Try another one!": "Quelqu'un a déjà ce nom. Essaie un autre !",
    "That name and PIN don't match. Try again!": "Ce nom et ce code ne vont pas ensemble. Réessaie !",
    "Too many wrong PINs. Wait 10 minutes and try again.": "Trop de mauvais codes. Attends 10 minutes et réessaie.",
    "Something went wrong. Try again!": "Oups, ça n'a pas marché. Réessaie !",
    "Can't reach the internet. Try again later.": "Pas d'internet. Réessaie plus tard.",
    "Scores are only kept on this device for now.": "Pour l'instant, les scores restent sur cet appareil.",
    "Only letters and numbers, no spaces or special characters.": "Seulement des lettres et des chiffres, sans espace ni caractère spécial.",
    "Close": "Fermer",
    "Who is playing?": "Qui joue ?",
    "Your name": "Ton nom",
    "Your secret PIN": "Ton code secret",
    "▶️ Log in": "▶️ Entrer",
    "🆕 I'm new": "🆕 Je suis nouveau",
    "New here? Pick a name and a PIN of 4 to 6 numbers, then tap “I'm new”. Don't use your real full name!":
      "Nouveau ? Choisis un nom et un code de 4 à 6 chiffres, puis touche « Je suis nouveau ». N'utilise pas ton vrai nom complet !",
    "🏆 Best scores": "🏆 Records",
    "🏅 Badges": "🏅 Badges",
    "👋 Log out": "👋 Sortir",
    "👤 Log in": "👤 Se connecter",
    "Normal": "Normal",
    "Mega-hard": "Méga-difficile",
  },
  "zh-HK": {
    "Names are 2 to 16 letters or numbers, no spaces.": "名要 2 至 16 個英文字母或者數字，唔可以有空格。",
    "The PIN is 4 to 6 numbers.": "密碼係 4 至 6 個數字。",
    "Someone already has that name. Try another one!": "已經有人用咗呢個名，試吓第二個啦！",
    "That name and PIN don't match. Try again!": "個名同密碼對唔上，再試吓！",
    "Too many wrong PINs. Wait 10 minutes and try again.": "錯咗太多次密碼，等 10 分鐘再試啦。",
    "Something went wrong. Try again!": "出咗啲問題，再試吓！",
    "Can't reach the internet. Try again later.": "上唔到網，遲啲再試啦。",
    "Scores are only kept on this device for now.": "暫時分數只會留喺呢部機。",
    "Only letters and numbers, no spaces or special characters.": "只可以用英文字母同數字，唔可以有空格或者特別符號。",
    "Close": "關閉",
    "Who is playing?": "邊個玩緊？",
    "Your name": "你個名",
    "Your secret PIN": "你嘅秘密密碼",
    "▶️ Log in": "▶️ 登入",
    "🆕 I'm new": "🆕 我係新嚟嘅",
    "New here? Pick a name and a PIN of 4 to 6 numbers, then tap “I'm new”. Don't use your real full name!":
      "第一次嚟？揀個名同 4 至 6 個數字嘅密碼，再撳「我係新嚟嘅」。唔好用你嘅真實全名！",
    "🏆 Best scores": "🏆 最高分",
    "🏅 Badges": "🏅 徽章",
    "👋 Log out": "👋 登出",
    "👤 Log in": "👤 登入",
    "Normal": "普通",
    "Mega-hard": "超級難",
  },
});

// Scores left waiting last time (no internet, or made signed out) go now.
void send();
