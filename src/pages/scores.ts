// Army Rush City's Best scores page (scores.html), in two tabs: this week's top 10 of each level,
// and the best of all time (my best on each level, the top 10 of each level, and the bests on this
// device). The game sends its wins as "army" with a "-city" level, the score being the seconds it
// took to win, so the fastest is the best (see core/accounts.ts). scores.html#week and #best open a tab.
import "../styles/style.css";
import "../styles/pages.css";
import { bestOf, bestScores, boards, currentPlayer, levelName, localBest, logOut, onChange, online, scoresBetween, showScore, waitingFor } from "../core/accounts";
import { addStrings, t, translatePage } from "../core/i18n";
import { addFooter } from "../core/version";
import type { Board, Player, ScoreRow } from "../types/accounts";
import { button, byId, el, findAll, setPressed } from "../utils/dom";
import { weekStart } from "../utils/time";
import { startOffline } from "../core/offline";

// The log in and log out texts come with core/accounts.ts.
addStrings({
  fr: {
    "Best scores · Army Rush City": "Records · Army Rush City",
    "Back to the game": "Retour au jeu",
    "Player": "Joueur",
    "Scores": "Scores",
    "⭐ My best": "⭐ Mes records",
    "🏆 Top 10": "🏆 Top 10",
    "📱 On this device": "📱 Sur cet appareil",
    "Loading…": "Chargement…",
    "No wins yet. Knock out the King Tank to get on the list!": "Pas encore de victoire. Détruis le Tank Roi pour être sur la liste !",
    "Log in to keep your scores and see everyone's.": "Connecte-toi pour garder tes scores et voir ceux des autres.",
    "⏱️ Time to win: the fastest wins.": "⏱️ Temps pour gagner : le plus rapide gagne.",
    "📅 This week": "📅 Cette semaine",
    "🏆 All time": "🏆 Depuis toujours",
    "Nobody has won this week yet. Be the first!": "Personne n'a encore gagné cette semaine. Sois le premier !",
    "A new week starts on Monday: {n} days left.": "Une nouvelle semaine commence lundi : encore {n} jours.",
    "A new week starts on Monday: last day!": "Une nouvelle semaine commence lundi : dernier jour !",
    "▶️ Play": "▶️ Jouer",
  },
  "zh-HK": {
    "Best scores · Army Rush City": "最高分 · Army Rush City",
    "Back to the game": "返去遊戲",
    "Player": "玩家",
    "Scores": "分數",
    "⭐ My best": "⭐ 我嘅最高分",
    "🏆 Top 10": "🏆 頭十名",
    "📱 On this device": "📱 喺呢部機",
    "Loading…": "載入緊…",
    "No wins yet. Knock out the King Tank to get on the list!": "仲未有人贏。打低坦克王就可以上榜！",
    "Log in to keep your scores and see everyone's.": "登入就可以留住你嘅分數，同埋睇到大家嘅分數。",
    "⏱️ Time to win: the fastest wins.": "⏱️ 幾耐贏到：最快嗰個贏。",
    "📅 This week": "📅 今個星期",
    "🏆 All time": "🏆 歷來",
    "Nobody has won this week yet. Be the first!": "今個星期仲未有人贏，快啲做第一個！",
    "A new week starts on Monday: {n} days left.": "新一個星期喺星期一開始：仲有 {n} 日。",
    "A new week starts on Monday: last day!": "新一個星期喺星期一開始：最後一日！",
    "▶️ Play": "▶️ 開始",
  },
});

const main = byId("scores");
const tabsEl = byId("tabs");
const accountEl = byId("account");

function link(href: string, text: string, cls?: string): HTMLAnchorElement {
  const a = el("a", "btn" + (cls ? " " + cls : ""), text);
  a.href = href;
  return a;
}

/** Who is signed in, with Log in (the log in page, which comes back here) or Log out. */
function drawAccount(): void {
  const me = online ? currentPlayer() : null;
  accountEl.replaceChildren();
  if (me) accountEl.appendChild(el("span", "me", "👤 " + me.name));
  accountEl.appendChild(link("index.html", t("▶️ Play")));
  if (!online) return;
  if (me) {
    const b = button("btn", t("👋 Log out"));
    b.addEventListener("click", () => { logOut(); });
    accountEl.appendChild(b);
  } else {
    accountEl.appendChild(link("login.html?next=scores.html", t("👤 Log in"), "go"));
  }
}

type Tab = "week" | "best";
// This week first: there everyone has a chance. Without Supabase there is no week to share.
const TABS: readonly (readonly [Tab, string])[] = [...(online ? [["week", "📅 This week"] as const] : []), ["best", "🏆 All time"]];
const tabFromHash = (): Tab => TABS.find(([id]) => "#" + id === location.hash)?.[0] ?? (online ? "week" : "best");
let tab = tabFromHash();
TABS.forEach(([id, label]) => {
  const b = button("btn", t(label));
  b.dataset["tab"] = id;
  b.addEventListener("click", () => {
    history.replaceState(null, "", "#" + id);
    show(id);
  });
  tabsEl.appendChild(b);
});
function show(id: Tab): void {
  tab = id;
  findAll(tabsEl, "[data-tab]", HTMLButtonElement).forEach((b) => { setPressed(b, b.dataset["tab"] === tab); });
  draw();
}
window.addEventListener("hashchange", () => { show(tabFromHash()); });

/** Only this game's lists, one per level: Easy, Normal, Hard, Mega-hard. */
const cityBoards = (rows: readonly ScoreRow[]): Board[] => boards(rows).filter((b) => b.game.id === "armycity");

const heading = (text: string): void => { main.appendChild(el("h2", null, text)); };
const note = (text: string): void => { main.appendChild(el("p", "empty", text)); };

/** A card for one level: "⚔️ Hard". */
function card(board: Board): HTMLElement {
  const c = el("section", "score-card");
  c.appendChild(el("h3", null, "⚔️ " + (levelName(board.level) || t(board.game.name ?? ""))));
  main.appendChild(c);
  return c;
}

/** One big time: my best, or the best on this device. */
function bigCard(board: Board): void {
  const best = board.rows[0];
  if (best) card(board).appendChild(el("p", "big", "⏱️ " + showScore(board.game.id, best.score)));
}

function localSection(): boolean {
  const list = cityBoards(localBest());
  if (!list.length) return false;
  heading(t("📱 On this device"));
  list.forEach(bigCard);
  return true;
}

const MEDALS = ["🥇", "🥈", "🥉"] as const;

/** The top 10 of one level. Equal times share a place. If I'm further down, my place comes after. */
function topList(board: Board, me: Player | null): void {
  const list = el("ol");
  let place = 0, last: number | null = null;
  board.rows.forEach((r, i) => {
    if (r.score !== last) place = i + 1;
    last = r.score;
    const isMe = me !== null && r.player_id === me.id;
    if (i >= 10 && !isMe) return;
    if (i >= 10) list.appendChild(el("li", "gap", "…"));
    const li = el("li", isMe ? "mine" : null);
    li.appendChild(el("span", "rank", MEDALS[place - 1] ?? String(place) + "."));
    li.appendChild(el("span", "who", r.username ?? ""));
    li.appendChild(el("span", "pts", showScore(r.game, r.score)));
    list.appendChild(li);
  });
  card(board).appendChild(list);
}

let drawing = 0;
function draw(): void {
  drawAccount();
  void (tab === "week" ? drawWeek() : drawBest());
}

/** Rows from Supabase, or null with no internet. */
async function tryRead(read: () => Promise<ScoreRow[]>): Promise<ScoreRow[] | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

// ---------- This week (since Monday, local time) ----------
async function drawWeek(): Promise<void> {
  const mine = ++drawing;
  main.replaceChildren();
  note(t("Loading…"));
  const start = weekStart();
  const rows = await tryRead(() => scoresBetween(start));
  if (mine !== drawing) return;
  main.replaceChildren();
  if (!rows) { note(t("Can't reach the internet. Try again later.")); return; }
  const next = new Date(start);
  next.setDate(next.getDate() + 7);
  const left = Math.ceil((next.getTime() - Date.now()) / 86400000);
  note(left > 1 ? t("A new week starts on Monday: {n} days left.", { n: left }) : t("A new week starts on Monday: last day!"));
  note(t("⏱️ Time to win: the fastest wins."));
  const list = cityBoards(bestOf(rows));
  if (!list.length) { note(t("Nobody has won this week yet. Be the first!")); return; }
  list.forEach((board) => { topList(board, currentPlayer()); });
}

// ---------- All time ----------
async function drawBest(): Promise<void> {
  const mine = ++drawing;
  main.replaceChildren();
  if (!online) {
    if (!localSection()) note(t("No wins yet. Knock out the King Tank to get on the list!"));
    return;
  }
  note(t("Loading…"));
  const rows = await tryRead(bestScores);
  if (mine !== drawing) return;
  main.replaceChildren();
  const me = currentPlayer();

  if (!rows) {
    note(t("Can't reach the internet. Try again later."));
    localSection();
    return;
  }

  if (me) {
    // Wins not sent yet (no internet) count too. boards() puts the fastest first.
    const myBoards = cityBoards(rows.filter((r) => r.player_id === me.id).concat(waitingFor(me.id)));
    if (myBoards.length) {
      heading(t("⭐ My best"));
      myBoards.forEach(bigCard);
    }
  } else {
    note(t("Log in to keep your scores and see everyone's."));
    localSection();
  }

  const list = cityBoards(rows);
  heading(t("🏆 Top 10"));
  if (!list.length) { note(t("No wins yet. Knock out the King Tank to get on the list!")); return; }
  note(t("⏱️ Time to win: the fastest wins."));
  list.forEach((board) => { topList(board, me); });
}

onChange(draw);
translatePage(document.body);
show(tab);
addFooter();
startOffline();
