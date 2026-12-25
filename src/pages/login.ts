// The log in page (login.html): the same name and PIN as kids-games, in the same Supabase project,
// so a player made here plays in kids-games too and the other way round. "I'm new" makes a new
// player (sign_up in kids-games' supabase/setup.sql); "Log in" signs in an existing one (log_in).
// Scores made on this device while signed out go to whoever signs in next (see core/accounts.ts).
// login.html?next=scores.html comes back to the Best scores page once signed in; otherwise the game.
import "../styles/style.css";
import "../styles/pages.css";
import { currentPlayer, logIn, logOut, onChange, online, signUp } from "../core/accounts";
import { addStrings, t, translatePage } from "../core/i18n";
import { addFooter } from "../core/version";
import { byId, cleanName, cleanPin, findAll, inputOf, keepOnly, setPressed } from "../utils/dom";
import { startOffline } from "../core/offline";

type Mode = "login" | "new";
const MSG: Readonly<Record<Mode, string>> = {
  login: "Welcome back! Type your name and your secret PIN.",
  new: "New here? Pick a name and a PIN of 4 to 6 numbers. Don't use your real full name!",
};
// The name, PIN and button texts come with core/accounts.ts.
addStrings({
  fr: {
    "Log in · Army Rush City": "Se connecter · Army Rush City",
    "Back to the game": "Retour au jeu",
    "👤 Who is playing?": "👤 Qui joue ?",
    "Log in or new player": "Se connecter ou nouveau joueur",
    "Your secret PIN again": "Ton code secret encore une fois",
    "🆕 Make my player": "🆕 Créer mon joueur",
    [MSG.login]: "Te revoilà ! Tape ton nom et ton code secret.",
    [MSG.new]: "Nouveau ? Choisis un nom et un code de 4 à 6 chiffres. N'utilise pas ton vrai nom complet !",
    "The two PINs are not the same. Try again!": "Les deux codes ne sont pas pareils. Réessaie !",
    "Hi {name}! 👋": "Salut {name} ! 👋",
  },
  "zh-HK": {
    "Log in · Army Rush City": "登入 · Army Rush City",
    "Back to the game": "返去遊戲",
    "👤 Who is playing?": "👤 邊個玩緊？",
    "Log in or new player": "登入或者新玩家",
    "Your secret PIN again": "再打多次你嘅秘密密碼",
    "🆕 Make my player": "🆕 開我嘅玩家",
    [MSG.login]: "歡迎返嚟！打你個名同你嘅秘密密碼。",
    [MSG.new]: "第一次嚟？揀個名同 4 至 6 個數字嘅密碼。唔好用你嘅真實全名！",
    "The two PINs are not the same. Try again!": "兩個密碼唔一樣，再試吓！",
    "Hi {name}! 👋": "你好 {name}！👋",
  },
});

const form = byId("form", HTMLFormElement);
const errorEl = byId("error");
const go = byId("go");
const modeBtns = findAll(form, "[data-mode]", HTMLButtonElement);
const nameIn = inputOf(form, "player"), pinIn = inputOf(form, "pin"), againIn = inputOf(form, "again");

// Only these pages are a place to come back to.
const back = new URLSearchParams(location.search).get("next") === "scores.html" ? "scores.html" : "index.html";

let mode: Mode = "login";
function setMode(m: Mode): void {
  mode = m;
  modeBtns.forEach((b) => { setPressed(b, b.dataset["mode"] === m); });
  byId("againLabel").hidden = m !== "new";
  pinIn.autocomplete = m === "new" ? "new-password" : "current-password";
  byId("intro").textContent = t(MSG[m]);
  go.textContent = t(m === "new" ? "🆕 Make my player" : "▶️ Log in");
  errorEl.textContent = "";
}
modeBtns.forEach((b) => {
  b.addEventListener("click", () => {
    setMode(b.dataset["mode"] === "new" ? "new" : "login");
    nameIn.focus();
  });
});

// Names are only letters A to Z and numbers, and PINs only numbers: anything else is dropped
// as it is typed (or pasted). "Léa" becomes "Lea".
keepOnly(nameIn, cleanName, () => { errorEl.textContent = t("Only letters and numbers, no spaces or special characters."); });
[pinIn, againIn].forEach((input) => { keepOnly(input, cleanPin, () => { errorEl.textContent = t("The PIN is 4 to 6 numbers."); }); });

form.addEventListener("submit", (e) => {
  e.preventDefault();
  errorEl.textContent = "";
  if (mode === "new" && pinIn.value !== againIn.value) {
    errorEl.textContent = t("The two PINs are not the same. Try again!");
    return;
  }
  const buttons = findAll(form, "button", HTMLButtonElement);
  buttons.forEach((b) => { b.disabled = true; });
  (mode === "new" ? signUp : logIn)(nameIn.value, pinIn.value).then(() => {
    location.href = back;
  }, (err: unknown) => {
    errorEl.textContent = err instanceof Error ? err.message : String(err);
    buttons.forEach((b) => { b.disabled = false; });
  });
});

byId("logOut").addEventListener("click", () => { logOut(); });

function draw(): void {
  const me = online ? currentPlayer() : null;
  byId("offline").hidden = online;
  byId("signedIn").hidden = !me;
  form.hidden = !online || !!me;
  if (me) {
    byId("hello").textContent = t("Hi {name}! 👋", { name: me.name });
  } else if (online) {
    form.reset();
    setMode(mode);
    nameIn.focus();
  }
}
onChange(draw);
translatePage(document.body);
// #new opens straight on "I'm new".
setMode(location.hash === "#new" ? "new" : "login");
draw();
addFooter();
startOffline();
