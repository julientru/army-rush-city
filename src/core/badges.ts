// Badges: earned from the scores a player has saved (see core/accounts.ts). Nothing new is stored in
// Supabase: a signed-in player's badges come from their scores on every device, and signed out
// from the rounds played on this device. The badges a player has seen are kept in this browser,
// so a new one pops up in the game once.
// The list is the same as kids-games' (the history on this device can hold rounds of its games).
// "Champion of the week" is only worked out on kids-games' Badges page (it reads everyone's
// scores): here it is never earned, but a champion badge seen there stays seen.
import type { Badge, BadgeStatus, ScoreRow } from "../types/accounts";
import { isArrayOf, isRecordOf, isString } from "../utils/guards";
import { el } from "../utils/dom";
import { loadJSON, saveJSON } from "../utils/storage";
import { dayKey } from "../utils/time";
import { currentPlayer, history, localBest, onChange, onScore, online, playerScores, redraw, waitingFor } from "./accounts";
import { addStrings, t } from "./i18n";

const ARMY = ["army", "army3d", "armyfps"];
const SEEN = "kids-games-badges"; // badges seen: { "<player id>" or "device": [badge ids] }
const isSeen = isRecordOf(isArrayOf(isString));

const wins = (rows: readonly ScoreRow[]): ScoreRow[] => rows.filter((r) => ARMY.includes(r.game));
const rounds = (rows: readonly ScoreRow[]): (ScoreRow & { played_at: string })[] =>
  rows.filter((r): r is ScoreRow & { played_at: string } => r.played_at !== undefined);
/** The days played, as "2026-10-27" on this device's calendar, in order. */
const days = (rows: readonly ScoreRow[]): string[] => [...new Set(rounds(rows).map((r) => dayKey(new Date(r.played_at))))].sort();

/** The most days in a row. */
function streak(list: readonly string[]): number {
  let best = 0, run = 0, last: string | null = null;
  list.forEach((d) => {
    const prev = new Date(d + "T12:00:00");
    prev.setDate(prev.getDate() - 1);
    run = last === dayKey(prev) ? run + 1 : 1;
    last = d;
    best = Math.max(best, run);
  });
  return best;
}

const scored = (game: string, min: number, level?: RegExp) => (r: readonly ScoreRow[]): boolean =>
  r.some((x) => x.game === game && x.score >= min && (!level || level.test(x.level)));

// test(rows) says if the scores earn it. Rows with no date (bests kept on this device from
// before the badges came) count for what was won, not for how many rounds or which days.
export const BADGES: readonly Badge[] = [
  { id: "first", emoji: "🎈", name: "First score", how: "Save your first score.", test: (r) => r.length >= 1 },
  { id: "ten", emoji: "🔟", name: "Ten scores", how: "Save 10 scores.", test: (r) => rounds(r).length >= 10 },
  { id: "days", emoji: "📅", name: "Three days", how: "Play on 3 different days.", test: (r) => days(r).length >= 3 },
  { id: "streak", emoji: "🔥", name: "On fire", how: "Play 3 days in a row.", test: (r) => streak(days(r)) >= 3 },
  { id: "king", emoji: "👑", name: "King Tank down", how: "Win a battle in Army Rush.", test: (r) => wins(r).length >= 1 },
  { id: "hard", emoji: "💪", name: "Tough soldier", how: "Win Army Rush on Hard.", test: (r) => wins(r).some((w) => /^(hard|mega)/.test(w.level)) },
  { id: "mega", emoji: "🦸", name: "Mega hero", how: "Win Army Rush on Mega-hard.", test: (r) => wins(r).some((w) => w.level.startsWith("mega")) },
  { id: "city", emoji: "🏘️", name: "City commander", how: "Win Army Rush City.", test: (r) => wins(r).some((w) => w.level.endsWith("-city")) },
  { id: "fast", emoji: "⚡", name: "Lightning", how: "Win Army Rush in less than 10 minutes.", test: (r) => wins(r).some((w) => w.score < 600) },
  { id: "three", emoji: "🎖️", name: "Three victories", how: "Win 3 battles in Army Rush.", test: (r) => wins(r).length >= 3 },
  { id: "math", emoji: "🧑‍🚀", name: "Math astronaut", how: "Get 30 stars in Math Rocket.", test: scored("math", 30) },
  { id: "tables", emoji: "🐣", name: "Egg hatcher", how: "Get 30 stars in Times Table Eggs.", test: scored("tables", 30) },
  { id: "wobbly", emoji: "🦒", name: "Tower builder", how: "Stack 10 characters in Wobbly Tower.", test: scored("wobbly", 10) },
  { id: "wobbly-hard", emoji: "🗼", name: "Wobbly master", how: "Stack 8 characters in Wobbly Tower on Hard or Mega-hard.", test: scored("wobbly", 8, /^(hard|mega)$/) },
  { id: "candy", emoji: "🍭", name: "Candy seller", how: "Get 30 stars in Candy Shop.", test: scored("candy", 30) },
  { id: "bricks", emoji: "🏗️", name: "Master builder", how: "Save a building of 100 bricks in Legoworld.", test: scored("bricks", 100) },
  { id: "champion", emoji: "🥇", name: "Champion of the week", how: "Be number 1 in a game when the week ends." },
];

const who = (): string => (online ? currentPlayer()?.id : undefined) ?? "device";

/** The scores that count: from every device when signed in, else from this one. */
async function scores(): Promise<ScoreRow[]> {
  const me = online ? currentPlayer() : null;
  if (me) {
    try {
      return (await playerScores(me.id)).concat(waitingFor(me.id));
    } catch {
      return history(me.id);
    }
  }
  const rows = history();
  // Bests kept here before there was a history still win their badges.
  return rows.concat(localBest().filter((b) => !rows.some((r) => r.game === b.game && r.level === b.level)));
}

/** Every badge with what the player did. fresh: earned and not seen before. */
export async function badgeList(): Promise<BadgeStatus[]> {
  const rows = await scores();
  const all = loadJSON(SEEN, isSeen, {});
  const key = who();
  const seen = all[key] ?? [];
  const out = BADGES.map((b): BadgeStatus => {
    const got = b.test ? b.test(rows) : false;
    return { ...b, got, times: 0, fresh: got && !seen.includes(b.id) };
  });
  // The champion badge is only known on kids-games' Badges page: keep what was seen there.
  const kept: string[] = seen.filter((id) => id === "champion");
  all[key] = [...new Set([...kept, ...out.filter((b) => b.got).map((b) => b.id)])];
  saveJSON(SEEN, all);
  return out;
}

// ---------- "New badge!" in a game ----------

let box: HTMLDivElement | null = null, hideAt = 0;
function pop(badges: readonly BadgeStatus[]): void {
  if (!box) {
    box = el("div", "badge-pop");
    box.setAttribute("role", "status");
    document.body.appendChild(box);
  }
  const shown = box;
  shown.replaceChildren(el("strong", null, badges.length > 1 ? t("🏅 New badges!") : t("🏅 New badge!")));
  badges.slice(0, 4).forEach((b) => shown.appendChild(el("span", null, b.emoji + " " + t(b.name))));
  shown.classList.add("show");
  hideAt = Date.now() + 4500;
  setTimeout(() => {
    if (Date.now() >= hideAt) shown.classList.remove("show");
  }, 4600);
}

// A player new to this browser (or the first visit since badges came): find the badges they
// already have without popping them up, so only the next ones are "new".
async function catchUp(): Promise<void> {
  if (loadJSON(SEEN, isSeen, {})[who()]) return;
  await badgeList();
  redraw();
}
onChange(() => { void catchUp(); });
void catchUp();

// After every score: show the badges it earned.
onScore(() => {
  void badgeList().then((list) => {
    const fresh = list.filter((b) => b.fresh);
    if (fresh.length) pop(fresh);
  });
});

addStrings({
  fr: {
    "🏅 New badge!": "🏅 Nouveau badge !",
    "🏅 New badges!": "🏅 Nouveaux badges !",
    "First score": "Premier score",
    "Save your first score.": "Enregistre ton premier score.",
    "Ten scores": "Dix scores",
    "Save 10 scores.": "Enregistre 10 scores.",
    "Three days": "Trois jours",
    "Play on 3 different days.": "Joue 3 jours différents.",
    "On fire": "En feu",
    "Play 3 days in a row.": "Joue 3 jours de suite.",
    "King Tank down": "Roi Tank K.O.",
    "Win a battle in Army Rush.": "Gagne une bataille dans Armée en folie.",
    "Tough soldier": "Soldat costaud",
    "Win Army Rush on Hard.": "Gagne Armée en folie en Difficile.",
    "Mega hero": "Méga héros",
    "Win Army Rush on Mega-hard.": "Gagne Armée en folie en Méga-difficile.",
    "City commander": "Chef de ville",
    "Win Army Rush City.": "Gagne Armée en folie : la ville.",
    "Lightning": "Éclair",
    "Win Army Rush in less than 10 minutes.": "Gagne Armée en folie en moins de 10 minutes.",
    "Three victories": "Trois victoires",
    "Win 3 battles in Army Rush.": "Gagne 3 batailles dans Armée en folie.",
    "Math astronaut": "Astronaute des maths",
    "Get 30 stars in Math Rocket.": "Gagne 30 étoiles dans La fusée des maths.",
    "Egg hatcher": "Pro de l'éclosion",
    "Get 30 stars in Times Table Eggs.": "Gagne 30 étoiles dans Les œufs des tables.",
    "Tower builder": "Bâtisseur de tour",
    "Stack 10 characters in Wobbly Tower.": "Empile 10 personnages dans Tour bancale.",
    "Wobbly master": "Roi de l'équilibre",
    "Stack 8 characters in Wobbly Tower on Hard or Mega-hard.": "Empile 8 personnages dans Tour bancale en Difficile ou Méga-difficile.",
    "Candy seller": "Pro de la confiserie",
    "Get 30 stars in Candy Shop.": "Gagne 30 étoiles dans La confiserie.",
    "Master builder": "Grand bâtisseur",
    "Save a building of 100 bricks in Legoworld.": "Enregistre une construction de 100 briques dans Legoworld.",
    "Champion of the week": "Champion de la semaine",
    "Be number 1 in a game when the week ends.": "Sois numéro 1 d'un jeu quand la semaine se termine.",
  },
  "zh-HK": {
    "🏅 New badge!": "🏅 新徽章！",
    "🏅 New badges!": "🏅 新徽章！",
    "First score": "第一個分數",
    "Save your first score.": "留低你第一個分數。",
    "Ten scores": "十個分數",
    "Save 10 scores.": "留低 10 個分數。",
    "Three days": "玩咗三日",
    "Play on 3 different days.": "喺 3 日唔同嘅日子玩。",
    "On fire": "火熱",
    "Play 3 days in a row.": "連續 3 日都玩。",
    "King Tank down": "打低坦克王",
    "Win a battle in Army Rush.": "喺軍隊大衝鋒贏一場仗。",
    "Tough soldier": "硬淨士兵",
    "Win Army Rush on Hard.": "用「困難」贏軍隊大衝鋒。",
    "Mega hero": "超級英雄",
    "Win Army Rush on Mega-hard.": "用「超級難」贏軍隊大衝鋒。",
    "City commander": "城市司令",
    "Win Army Rush City.": "贏軍隊大衝鋒：城市版。",
    "Lightning": "閃電",
    "Win Army Rush in less than 10 minutes.": "10 分鐘之內贏軍隊大衝鋒。",
    "Three victories": "三場勝仗",
    "Win 3 battles in Army Rush.": "喺軍隊大衝鋒贏 3 場仗。",
    "Math astronaut": "數學太空人",
    "Get 30 stars in Math Rocket.": "喺數學火箭攞 30 粒星。",
    "Egg hatcher": "孵蛋高手",
    "Get 30 stars in Times Table Eggs.": "喺乘數表孵蛋攞 30 粒星。",
    "Tower builder": "砌塔師傅",
    "Stack 10 characters in Wobbly Tower.": "喺搖搖塔疊 10 個公仔。",
    "Wobbly master": "平衡大師",
    "Stack 8 characters in Wobbly Tower on Hard or Mega-hard.": "用「困難」或者「超級難」喺搖搖塔疊 8 個公仔。",
    "Candy seller": "糖果舖老闆",
    "Get 30 stars in Candy Shop.": "喺糖果舖攞 30 粒星。",
    "Master builder": "建築大師",
    "Save a building of 100 bricks in Legoworld.": "喺 Legoworld 積木世界儲存一個有 100 粒積木嘅作品。",
    "Champion of the week": "本週冠軍",
    "Be number 1 in a game when the week ends.": "一個星期完嗰陣，喺一個遊戲排第一。",
  },
});
