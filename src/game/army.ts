// Army Rush City: an enemy army marches down at you. Your army shoots by itself; you aim.
// Shoot boxes to get a new weapon, more of your weapon, or a stronger defence.
// A new weapon swaps your whole army for one of it, and a weapon you miss never comes back.
// The enemy breaks your wall first, then hits your life. The enemy comes as squads of soldiers,
// tanks and huge bosses, dressed for the age of each wave (see three/units3d.ts). Knocked-out ones
// fall over, go dark and sink away in a puff of smoke: nothing gory.
//
// One battle, three ways to see it: the 2D / 3D / FPS buttons switch the whole picture at any
// time, and the battle and the city go on as they are. The rules all run here, on a flat
// 480 x 640 field (x across, y down the field toward you, h = height above the grass for the
// things that fly). Each view only draws it and turns taps into aiming: views/view2d.ts draws it from
// above, views/view3d.ts in 3D from behind your army, views/viewfps.ts through your own eyes.
import { createCity } from "../city/city";
import { createCity3D } from "../city/city3d";
import { createExplore } from "../city/explore";
import { currentPlayer, onChange, online, signedIn, submit } from "../core/accounts";
import { t } from "../core/i18n";
import { music, play, shot, soundButton } from "../core/sound";
import type { City } from "../types/city";
import type {
  Battle, Door, DoorPair, Enemy, EnemyType, Fx, GameState, Input, InputKey, LevelId, SquadSpot, ViewMode,
} from "../types/game";
import type { BattleCore, BattleView, Hud, ViewMaker } from "../types/view";
import { at } from "../utils/assert";
import { byId, escapeHtml, find, findAll, keyOf, onPointerEnd, setPressed } from "../utils/dom";
import { formatTime } from "../utils/format";
import { clamp, pick } from "../utils/math";
import { loadString, saveString } from "../utils/storage";
import { createView2D } from "../views/view2d";
import { createView3D } from "../views/view3d";
import { createViewFPS } from "../views/viewfps";
import { ENEMIES, H, isLevel, LEVELS, PARTY, POWER, shotHeight, SQUAD_Y, STEP, W, WALL_Y, WAVES, weaponOf, WEAPONS, ZOOM, makeBullet } from "./data";
import { setMood } from "./epic-music";
import { createPause, pauseOpen, restoreBattle } from "./pause";
import { createTutorial } from "./tutorial";

/** What a box gives, and how tough it is, before it gets its place on the road. */
type Offer = Pick<Door, "hp"> & (
  | { kind: "weapon"; tier: number }
  | { kind: "army"; amount: number }
  | { kind: "wall" | "shield" | "barrier" }
);

/** What ?debug gives the test script: fast-forward the battle, aim and switch views. */
export interface ArmyDebug {
  readonly g: Battle;
  readonly state: GameState;
  readonly mode: ViewMode;
  readonly view: BattleView | null;
  readonly input: Input;
  readonly city: City;
  dps(): number;
  nextWeapon(): number;
  start(): void;
  setView(m: ViewMode): void;
  setLevel(l: LevelId): void;
  step(n: number): void;
  tick(n: number): void;
}

declare global {
  interface Window {
    armyDebug?: ArmyDebug;
  }
}

// Each view is made the first time it is picked, and kept.
const VIEWS: Readonly<Record<ViewMode, ViewMaker>> = { "2d": createView2D, "3d": createView3D, fps: createViewFPS };
const isViewMode = (v: unknown): v is ViewMode => v === "2d" || v === "3d" || v === "fps";
// The view: ?view=3d in the address (the old Army Rush 3D and FPS pages send you here with it),
// else the one picked last time, else 2D.
const VIEW_KEY = "army-rush-view";
// left / right move your army (2D, 3D) or turn your head (FPS); up / down move the cross-hair (FPS).
const KEYS: Readonly<Partial<Record<string, InputKey>>> = {
  ArrowLeft: "left", a: "left", ArrowRight: "right", d: "right",
  ArrowUp: "up", w: "up", ArrowDown: "down", s: "down",
};
const DOOR_Y = -90, DOOR_H = 84, DOOR_SPEED = 52;
const DOOR_LEFT = [18, W / 2 - 12] as const, DOOR_RIGHT = [W / 2 + 12, W - 18] as const;

/** A box on the road, from x0 to x1. */
const placeDoor = (o: Offer, [x0, x1]: readonly [number, number]): Door =>
  ({ ...o, maxHp: o.hp, x0, x1, broken: false, gone: false, fade: 0, flash: 0 });
const doorPair = (list: Door[]): DoorPair => ({ y: DOOR_Y, h: DOOR_H, speed: DOOR_SPEED, list, closed: false, done: false });

/** A battle before its first wave. */
function freshBattle(peace: number): Battle {
  return {
    wave: 0, spawnQueue: [], spawnIn: 0, breakIn: peace, banner: null,
    enemies: [], bullets: [], shots: [], doors: [], doorIn: 4, fx: [], tumblers: [],
    clock: 0, tier: 0, count: 1, missed: new Set(), life: 100, wall: 100, wallMax: 100, shield: 0,
    squadX: W / 2, fireIn: 0.3, shake: 0, hurt: 0, target: { x: W / 2, y: 0 }, targetH: 10, combo: 0, comboT: 0,
    calm: false, kick: 0, flash: 0, hitMark: 0, leaks: 0, scored: false, noDoors: false,
  };
}

export function startGame(): void {
  const stage = byId("stage");
  const el: Hud = {
    wave: byId("wave"),
    life: byId("life"),
    weapon: byId("weapon"),
    lifeFill: byId("lifeFill"),
    wallFill: byId("wallFill"),
    wallGauge: byId("wallGauge"),
    gauges: find(document, ".gauges"),
    banner: byId("banner"),
    hurt: byId("hurt"),
    screen: byId("screen"),
    cross: byId("cross"),
    menu: byId("menu"),
    left: byId("left"),
    right: byId("right"),
  };
  const levelBtns = findAll(document, "[data-level]", HTMLButtonElement);
  const viewBtns = findAll(document, ".views [data-view]", HTMLButtonElement);
  const home = find(document, ".hud .home");
  const placeButton = (btn: HTMLButtonElement): void => { home.after(btn); };

  let level: LevelId = "easy";
  let state: GameState = "ready";
  let time = 0;      // seconds, keeps animations going on every screen
  let endedAt = -10; // a short pause after the end, so a stray tap does not restart at once
  const asked = /[?&]view=(2d|3d|fps)\b/.exec(location.search)?.[1] ?? loadString(VIEW_KEY);
  let mode: ViewMode = isViewMode(asked) ? asked : "2d";
  const input: Input = { left: false, right: false, up: false, down: false, targetX: null, dragging: false, aim: { x: 0, y: 0 }, held: false };

  // Army Rush City's <body> has data-city: your own city makes your army (see city/city.ts).
  // In 3D and FPS the city map is in 3D too (city/city3d.ts), and you can fly over it or walk in it
  // (city/explore.ts).
  const FULL = document.body.hasAttribute("data-city");
  let g = freshBattle(0); // everything about the current battle (newGame makes the real one)
  const city = createCity({
    always: FULL,
    game: () => g, state: () => state, start: () => { start(); }, sync: () => { syncStats(); },
    placeButton,
    map3d(canvas, world, words) {
      const map = createCity3D(canvas, world, words);
      if (map) createExplore(map, canvas, world);
      return map;
    },
    use3d: () => mode !== "2d",
  });

  // A few cards on how to play, the first time (see game/tutorial.ts). The ❓ button shows them again.
  const tutorial = createTutorial({ view: mode, placeButton, cityOn: () => city.on });
  placeButton(soundButton());

  // Pause and save: ⏸️ stops the battle, and a battle on is kept in this browser (see game/pause.ts).
  const pause = createPause({
    key: FULL ? "army-city-save" : "army-rush-save",
    game: () => g, state: () => state, level: () => level, levelName: (id) => LEVELS[id].name, city,
    resume(saved) {
      setLevel(isLevel(saved.level) ? saved.level : "easy");
      newGame();
      city.load(saved.city);
      restoreBattle(g, saved.g);
      state = "playing";
      aimReset();
      syncStats();
    },
    restart() { state = "ready"; newGame(); },
  });

  function setLevel(l: LevelId): void {
    level = l;
    levelBtns.forEach((b) => { setPressed(b, b.dataset["level"] === l); });
  }

  function newGame(): void {
    g = freshBattle(city.peace);
    city.reset();
    startWave(0);
    syncStats();
  }

  function startWave(i: number): void {
    g.wave = i;
    if (state === "playing") play("horn");
    const wave = at(WAVES, i);
    g.spawnQueue = wave.groups.flatMap(([type, count]) => Array.from({ length: count }, (): EnemyType => type));
    // With a city to look after, there is a calm moment before the first attack.
    g.calm = i === 0 && city.on;
    g.spawnIn = i === 0 ? city.firstWait : 2.5;
    g.banner = { text: city.on ? city.waveTitle(i, wave.name) : t("Wave {n}: {name}", { n: i + 1, name: wave.name }), t: 2.5 };
    // A fresh pair of doors with every wave, so there is always something to aim for.
    g.doorIn = Math.min(g.doorIn, 1);
    syncStats();
  }

  function dps(): number {
    const w = weaponOf(g.tier);
    return w.dmg * w.rate * (w.multi ?? 1) * g.count;
  }

  /** The wave number shown: with a city, how many waves came so far. */
  const waveNumber = (): number => (city.on ? city.round : g.wave + 1);

  function syncStats(): void {
    el.wave.textContent = String(waveNumber());
    el.life.textContent = String(Math.max(0, Math.ceil(g.life)));
    el.lifeFill.style.width = `${String(clamp(g.life, 0, 100))}%`;
    el.lifeFill.style.background = g.life > 50 ? "#6bcb77" : g.life > 25 ? "#ffd93d" : "#ff6b6b";
    const w = weaponOf(g.tier);
    el.weapon.textContent = w.emoji + " " + w.name + (g.count > 1 ? " ×" + g.count : "");
  }

  // The next weapon you can still get: missed ones are gone for this game.
  function nextWeapon(): number {
    for (let tier = g.tier + 1; tier < WEAPONS.length; tier++) if (!g.missed.has(tier)) return tier;
    return -1;
  }

  // ---------- Spawning ----------

  function spawnEnemy(type: EnemyType): void {
    const T = ENEMIES[type];
    const hp = Math.max(1, Math.round(T.hp * at(POWER, g.wave) * LEVELS[level].power));
    g.enemies.push({
      type, x: T.r + 10 + Math.random() * (W - 2 * T.r - 20), y: -T.r - 10,
      wave: g.wave, hp, maxHp: hp, shownHp: hp, flash: 0, seed: Math.random() * 10, wobble: 0.6 + Math.random() * 0.8,
      shotIn: 1 + Math.random() * T.shot.every, bash: 0, atWall: false, throwT: 0,
    });
  }

  function spawnDoors(): void {
    if (g.noDoors) return;
    const boxHp = (secs: number): number => Math.max(4, Math.ceil(dps() * secs));
    // Managing a city: your city makes the army, so only a shield box comes now and then
    // (less often on harder levels), on one side of the road.
    if (city.on) {
      if (Math.random() >= LEVELS[level].boxes * 0.3) return;
      g.doors.push(doorPair([placeDoor({ kind: "shield", hp: boxHp(2) }, Math.random() < 0.5 ? DOOR_LEFT : DOOR_RIGHT)]));
      return;
    }
    const w = weaponOf(g.tier);
    const next = nextWeapon();
    const offers: Offer[] = [];
    // New weapons arrive at a steady pace, about one per wave.
    if (next >= 0 && next <= g.wave + 2) offers.push({ kind: "weapon", tier: next, hp: boxHp(2.4) });
    if (g.count < w.max) offers.push({ kind: "army", amount: Math.min(w.add, w.max - g.count), hp: boxHp(2) });
    const wallHurt = g.wall < g.wallMax * 0.7;
    const wall: Offer = { kind: "wall", hp: boxHp(2) };
    const shield: Offer = { kind: "shield", hp: boxHp(2) };
    if (wallHurt || Math.random() < 0.5) offers.push(wall, shield); else offers.push(shield, wall);
    // Where a box is missing there is a tough wall instead (more of them on harder levels).
    const pair = offers.slice(0, 2).map((d): Offer => (Math.random() < LEVELS[level].boxes ? d : { kind: "barrier", hp: boxHp(2) * 4 }));
    if (Math.random() < 0.5) pair.reverse();
    const [a, b] = pair;
    if (!a || !b) return;
    g.doors.push(doorPair([placeDoor(a, DOOR_LEFT), placeDoor(b, DOOR_RIGHT)]));
  }

  // ---------- Update ----------

  const unitGap = (): number => (weaponOf(g.tier).vehicle ? 46 : 30);

  // In 2D and 3D your army stands in a row. In FPS you (i = 0) stand in the middle and the
  // others take turns on your left and your right.
  function rank(i: number): number {
    if (mode !== "fps") return i - (g.count - 1) / 2;
    return i === 0 ? 0 : (i % 2 ? -1 : 1) * Math.ceil(i / 2);
  }

  function squadSpots(): SquadSpot[] {
    const gap = unitGap();
    return Array.from({ length: g.count }, (_, i) => ({ x: g.squadX + rank(i) * gap, y: SQUAD_Y, i }));
  }

  function squadHalfWidth(): number {
    const side = mode === "fps" ? Math.ceil((g.count - 1) / 2) : (g.count - 1) / 2;
    return side * unitGap() + (weaponOf(g.tier).vehicle ? 22 : 15);
  }

  // Your army shoots straight up the field, or in FPS at the spot under your cross-hair.
  function fire(): void {
    const w = weaponOf(g.tier);
    const multi = w.multi ?? 1;
    const fps = mode === "fps";
    const speed = fps ? w.speed * ZOOM : w.speed;
    squadSpots().forEach((s) => {
      let dx = 0, dy = -1;
      if (fps) {
        dx = g.target.x - s.x; dy = g.target.y - (s.y - 16);
        const len = Math.hypot(dx, dy) || 1;
        dx /= len; dy /= len;
      }
      for (let m = 0; m < multi; m++) {
        const off = multi > 1 ? (m - 0.5) * 10 : 0;
        g.bullets.push(makeBullet(w, s.x - dy * off, s.y - 16 + dx * off, dx, dy, speed, w.dmg, s.i === 0 ? "you" : "army"));
      }
      if (mode === "3d") g.fx.push({ type: "flash", x: s.x, y: s.y - 18, h: shotHeight(w.kind), t: 0, life: 0.07 });
    });
    g.kick = fps ? 0.09 : 0.08;
    g.flash = 0.06;
    if (g.enemies.length || g.doors.length) shot(w.kind);
  }

  function hurtEnemy(e: Enemy, dmg: number): void {
    if (e.hp <= 0) return;
    e.hp -= dmg;
    e.flash = 0.15;
    if (e.hp > 0) {
      play("hit");
      g.hitMark = Math.max(g.hitMark, 0.12);
      return;
    }
    g.enemies.splice(g.enemies.indexOf(e), 1);
    const T = ENEMIES[e.type];
    const big = T.r > 40;
    // Knocked out: it falls where it stood and sinks away (t goes up to life).
    g.tumblers.push({ type: e.type, wave: e.wave, x: e.x, y: e.y, h: 0, rot: 0, seed: e.seed, t: 0, life: big ? 1.8 : 1.2, done: false, enemy: e });
    poof(e.x, e.y, T.r);
    if (big) g.shake = 0.4;
    play(big ? "boom" : "thud");
    if (mode === "fps") {
      g.shake = Math.max(g.shake, 0.08);
      // Quick knock-outs in a row make a combo.
      g.combo = g.comboT > 0 ? g.combo + 1 : 1;
      g.comboT = 1.2;
      if (g.combo >= 3) say(t("COMBO ×{n}!", { n: g.combo }), e.x, e.y, 22 + Math.min(g.combo, 10) * 2, "#ffd93d", T.r * 2.4 + 50);
      g.hitMark = 0.25;
    }
    // The King Tank only comes in the very last wave (in the AI Empire with a city): knocking it out wins.
    if (e.type === "king") win();
  }

  // Effects live on the field too: x and y like everything else, plus h = height above the grass.
  // Smoke rising, and a few hot sparks.
  function poof(x: number, y: number, r: number, word?: string): void {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.fx.push({ type: "puff", x: x + Math.cos(a) * r * 0.6, y: y + Math.sin(a) * r * 0.3, h: r * (0.3 + 0.4 * Math.abs(Math.sin(a))),
        vx: Math.cos(a) * 40, vy: Math.sin(a) * 20, vh: 45, r: r * 0.4, t: 0, life: 0.9, color: i % 2 ? "#4a4a48" : "#6b6863" });
    }
    const SPARKS = ["#ffb347", "#ff7b1c", "#ffd27a", "#ff7b1c"] as const;
    SPARKS.forEach((color) => {
      g.fx.push({ type: "star", x, y, h: r, vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 100, vh: 120 + Math.random() * 200,
        grav: 500, t: 0, life: 0.6, color });
    });
    if (word) say(word, x, y, 18 + r * 0.3, "#fff", r * 2.4 + 10);
  }

  function say(text: string, x: number, y: number, size: number, color: string, h = 40): void {
    g.fx.push({ type: "text", text, x, y, h, vh: 50, t: 0, life: 1.1, size, color });
  }

  function boom(x: number, y: number, radius: number): void {
    play(radius >= 100 ? "kaboom" : "boom");
    g.fx.push({ type: "boom", x, y, h: 18, r: radius, t: 0, life: 0.45 });
    if (radius >= 100) {
      say(t("KA-BOOM!"), x, y, 40, "#ffd93d", 90);
      g.shake = 0.35;
    }
  }

  function confetti(cx: number, cy: number, n: number, colors: readonly string[]): void {
    for (let i = 0; i < n; i++) {
      g.fx.push({ type: "confetti", x: cx + (Math.random() - 0.5) * 120, y: cy + (Math.random() - 0.5) * 30, h: 40,
        vx: (Math.random() - 0.5) * 300, vy: (Math.random() - 0.5) * 120, vh: 150 + Math.random() * 250, grav: 500,
        t: 0, life: 1.4, rot: Math.random() * 6, color: at(colors, i % colors.length) });
    }
  }

  function breakDoor(pair: DoorPair, door: Door): void {
    door.broken = true;
    const cx = (door.x0 + door.x1) / 2;
    const cy = pair.y + pair.h;
    if (door.kind === "barrier") {
      // A wall is not a prize: it just crumbles out of the way.
      door.gone = true;
      play("crumble");
      confetti(cx, cy, 16, ["#adb5bd", "#6c757d", "#ced4da"]);
      say(t("CRUMBLE!"), cx, cy, 24, "#fff", 100);
      return;
    }
    confetti(cx, cy, 24, PARTY);
    play("box");
    let text: string;
    switch (door.kind) {
      case "weapon":
        g.tier = door.tier;
        g.count = 1;
        text = t("{name}!", { name: weaponOf(g.tier).name });
        break;
      case "army": {
        const w = weaponOf(g.tier);
        g.count = Math.min(w.max, g.count + door.amount);
        text = "+" + door.amount + " " + w.emoji;
        break;
      }
      case "wall":
        g.wallMax += 40;
        g.wall = g.wallMax;
        text = t("Bigger wall!");
        break;
      case "shield":
        g.shield = 12;
        text = t("Shield!");
        break;
    }
    g.banner = { text: "🎉 " + text, t: 1.8 };
    // You only get one box of the pair: the other one fades away.
    pair.list.forEach((d) => { if (d !== door && d.kind !== "barrier") d.gone = true; });
    pair.done = true;
    closePair(pair);
    syncStats();
  }

  // When a pair is finished, a weapon you did not take is missed for the rest of the game.
  function closePair(pair: DoorPair): void {
    pair.closed = true;
    pair.list.forEach((d) => {
      if (d.kind === "weapon" && !d.broken) {
        g.missed.add(d.tier);
        play("miss");
        g.banner = { text: t("😮 Missed the {name}!", { name: weaponOf(d.tier).name }), t: 2 };
      }
    });
  }

  function hurtWall(dmg: number): void {
    if (g.wall <= 0) return;
    g.wall -= dmg;
    if (g.wall <= 0) {
      g.wall = 0;
      play("crash");
      g.shake = 0.5;
      confetti(W / 2, WALL_Y, 30, ["#d4a373", "#a47148", "#e9c46a"]);
      say(t("CRASH! The wall broke!"), W / 2, WALL_Y, 28, "#ff6b6b", 60);
    }
  }

  function hurtLife(dmg: number): void {
    g.life -= dmg;
    g.hurt = 0.4;
    play("hurt");
    g.shake = Math.max(g.shake, 0.25);
    // In FPS you are behind the wall, so the words go where you can see them.
    const words = "-" + Math.ceil(dmg) + " ❤️";
    if (mode === "fps") say(words, g.squadX, WALL_Y - 70, 24, "#ff6b6b", 60);
    else say(words, g.squadX, SQUAD_Y, 24, "#ff6b6b", 50);
    syncStats();
    if (g.life <= 0) gameOver();
  }

  function breakThrough(e: Enemy): void {
    const T = ENEMIES[e.type];
    g.enemies.splice(g.enemies.indexOf(e), 1);
    poof(e.x, mode === "fps" ? WALL_Y - 20 : SQUAD_Y, T.r, t("Breach!"));
    g.leaks++;
    hurtLife(T.hit * LEVELS[level].hurt);
  }

  function enemyShoot(e: Enemy): void {
    const T = ENEMIES[e.type];
    const s = T.shot;
    const x = e.x + (T.tank ? 0 : T.r * 0.6), y = e.y + T.r * 0.6, vy = s.kind === "bigshell" ? 190 : 150;
    g.shots.push({ x, y, vy, vx: city.towerAim(x, y, vy),
      dmg: s.dmg, kind: s.kind, age: 0, y0: y, h0: T.tank ? T.r * 0.75 : T.r * 2.4, dead: false });
    e.throwT = 0.3;
    play("throw");
  }

  function update(dt: number): void {
    if (state !== "playing") return;
    g.clock += dt;  // how long this battle has lasted, for Best scores
    const w = weaponOf(g.tier);
    const L = LEVELS[level];
    city.tick(dt);
    g.comboT = Math.max(0, g.comboT - dt);

    // Move the army (in FPS you stand still and turn your head instead).
    if (mode !== "fps") {
      const speed = 380;
      if (input.left || input.right) {
        input.targetX = null;
        g.squadX += ((input.right ? 1 : 0) - (input.left ? 1 : 0)) * speed * dt;
      } else if (input.targetX !== null) {
        const d = input.targetX - g.squadX;
        g.squadX += Math.sign(d) * Math.min(Math.abs(d), speed * 1.4 * dt);
      }
      const half = squadHalfWidth();
      g.squadX = clamp(g.squadX, half, W - half);
    }

    // Shoot all the time.
    g.fireIn -= dt;
    if (g.fireIn <= 0) {
      g.fireIn += 1 / w.rate;
      fire();
    }
    g.shield = Math.max(0, g.shield - dt);

    // Spawn the wave.
    const nextType = g.spawnQueue[0];
    if (nextType) {
      g.spawnIn -= dt;
      if (g.spawnIn <= 0) {
        g.calm = false;
        g.spawnQueue.shift();
        spawnEnemy(nextType);
        g.spawnIn = at(WAVES, g.wave).gap * (0.7 + Math.random() * 0.6);
      } else if (g.calm && (!g.banner || g.banner.t <= 0.6)) {
        city.countdown(g.spawnIn);
      }
    } else if (!g.enemies.length) {
      // There is no last wave: the King Tank's wave comes back until you knock the King Tank out.
      g.breakIn -= dt;
      if (g.breakIn <= 0) {
        g.breakIn = city.peace;
        startWave(Math.min(city.nextWave(g.wave), WAVES.length - 1));
      } else if (city.on && g.breakIn < city.peace - 2.4) {
        city.countdown(g.breakIn);
      } else if (!g.banner || g.banner.t <= 0) {
        g.banner = { text: t("Wave {n} done! ⭐", { n: waveNumber() }), t: 2.4 };
      }
    }

    // Doors.
    g.doorIn -= dt;
    if (g.doorIn <= 0) {
      spawnDoors();
      g.doorIn = 7;
    }
    g.doors.forEach((p) => {
      p.y += p.speed * dt;
      p.list.forEach((d) => { if (d.gone || d.broken) d.fade += dt; });
      if (!p.closed && p.y >= WALL_Y - p.h) closePair(p);
    });
    g.doors = g.doors.filter((p) => p.y < WALL_Y - p.h + 10 && !p.list.every((d) => d.fade > 0.5));

    // Enemies march down, stop to bash the wall, and throw things at you.
    g.enemies.slice().forEach((e) => {
      const T = ENEMIES[e.type];
      const stopY = WALL_Y - T.r * 0.9 - 8;
      e.atWall = g.wall > 0 && e.y >= stopY;
      if (e.atWall) {
        e.y = stopY;
        e.bash += dt;
        if (!city.towerBash(e.x, T.r, T.bash * L.hurt * dt)) hurtWall(T.bash * L.hurt * dt);
      } else {
        e.y += T.speed * dt;
        e.x += (Math.sin(time * e.wobble + e.seed) * 14 + city.towerPull(e.x, e.y)) * dt;
        e.x = clamp(e.x, T.r, W - T.r);
        e.shotIn -= dt;
        if (e.shotIn <= 0 && e.y > 30 && e.y < WALL_Y - 80) {
          e.shotIn = T.shot.every * (0.8 + Math.random() * 0.4);
          enemyShoot(e);
        }
      }
      e.throwT = Math.max(0, e.throwT - dt);
      e.flash = Math.max(0, e.flash - dt);
      e.shownHp += (e.hp - e.shownHp) * Math.min(1, dt * 6);
      if (e.y + T.r * 0.6 >= SQUAD_Y - 10) breakThrough(e);
    });
    if (!stillPlaying()) return;

    // Enemy shots hit the wall, or your army once the wall is gone. The shield blocks them all.
    g.shots.forEach((s) => {
      s.y += s.vy * dt;
      s.x += s.vx * dt;
      s.age += dt;
      // The enemy aims at your towers first: they take the hit instead of the wall.
      if (city.towerShot(s.x, s.y, s.dmg * L.hurt)) { s.dead = true; return; }
      const lineY = g.wall > 0 ? WALL_Y - 6 : SQUAD_Y - 12;
      if (s.y < lineY) return;
      const onArmy = Math.abs(s.x - g.squadX) < squadHalfWidth() + 6;
      if (g.wall <= 0 && !onArmy) {
        if (s.y > H + 20) s.dead = true;
        return;
      }
      s.dead = true;
      if (g.shield > 0) {
        say(t("Blocked!"), s.x, lineY, 16, "#90e0ef", 50);
        return;
      }
      g.fx.push({ type: "puff", x: s.x, y: lineY, h: 10, vh: 20, r: 8, t: 0, life: 0.4 });
      if (g.wall > 0) hurtWall(s.dmg * L.hurt);
      else hurtLife(s.dmg * L.hurt);
    });
    g.shots = g.shots.filter((s) => !s.dead);
    if (!stillPlaying()) return;

    // Bullets fly up the field and hit the first thing in their way. A knocked-out enemy leaves
    // g.enemies at once, so the loop goes over a copy (the old code skipped the next enemy then).
    g.bullets.forEach((b) => {
      b.y += b.vy * dt;
      b.x += b.vx * dt;
      b.age += dt;
      for (const e of g.enemies.slice()) {
        if (b.hit.includes(e) || e.hp <= 0) continue;
        const T = ENEMIES[e.type];
        const dx = b.x - e.x, dy = b.y - e.y;
        if (dx * dx + dy * dy >= (T.r + 6) * (T.r + 6)) continue;
        if (b.splash) {
          boom(b.x, b.y, b.splash);
          g.enemies.slice().forEach((o) => {
            const ox = o.x - b.x, oy = o.y - b.y, rr = b.splash + ENEMIES[o.type].r;
            if (ox * ox + oy * oy < rr * rr) hurtEnemy(o, b.dmg);
          });
        } else {
          hurtEnemy(e, b.dmg);
          g.fx.push({ type: "pow", x: b.x, y: b.y, h: shotHeight(b.kind), t: 0, life: 0.2 });
        }
        b.hit.push(e);
        if (b.hit.length > b.pierce) { b.dead = true; return; }
      }
      // Tower shots fly past the boxes: picking a box is your choice.
      if (b.tower) return;
      for (const p of g.doors) {
        if (b.y > p.y + p.h || b.y < p.y) continue;
        for (const d of p.list) {
          if (d.gone || d.broken || b.x < d.x0 || b.x > d.x1) continue;
          d.hp -= b.dmg;
          d.flash = 0.1;
          g.hitMark = Math.max(g.hitMark, 0.12);
          if (b.splash) boom(b.x, p.y + p.h, Math.min(60, b.splash));
          else g.fx.push({ type: "pow", x: b.x, y: p.y + p.h, h: shotHeight(b.kind), t: 0, life: 0.2 });
          if (d.hp <= 0) breakDoor(p, d);
          b.dead = true;
          return;
        }
      }
    });
    g.bullets = g.bullets.filter((b) => !b.dead && b.y > -60 && b.y < H + 40 && b.x > -60 && b.x < W + 60);

    g.doors.forEach((p) => { p.list.forEach((d) => { d.flash = Math.max(0, d.flash - dt); }); });
  }
  // state changes inside the update (a loss, a win): read it again, past TypeScript's narrowing.
  const stillPlaying = (): boolean => state === "playing";

  function moveFx(f: Fx, dt: number): void {
    f.t += dt;
    if (f.vx) f.x += f.vx * dt;
    if (f.vy) f.y += f.vy * dt;
    if (f.vh) f.h += f.vh * dt;
    if (f.grav) {
      f.vh = (f.vh ?? 0) - f.grav * dt;
      if (f.h < 1) { f.h = 1; f.vh = 0; f.vx = (f.vx ?? 0) * 0.8; f.vy = (f.vy ?? 0) * 0.8; }
    }
  }

  // Effects keep moving even on the win / game-over screens.
  function updateFx(dt: number): void {
    time += dt;
    g.fx.forEach((f) => { moveFx(f, dt); });
    g.fx = g.fx.filter((f) => f.t < f.life);
    g.tumblers.forEach((tb) => {
      tb.t += dt;
      if (tb.t >= tb.life) tb.done = true;
    });
    g.tumblers = g.tumblers.filter((tb) => !tb.done);
    g.shake = Math.max(0, g.shake - dt);
    g.hurt = Math.max(0, g.hurt - dt);
    g.kick = Math.max(0, g.kick - dt);
    g.flash = Math.max(0, g.flash - dt);
    g.hitMark = Math.max(0, g.hitMark - dt);
    if (g.banner) g.banner.t -= dt;
    if (state === "won" && Math.random() < 0.3) {
      g.fx.push({ type: "confetti", x: Math.random() * W, y: Math.random() * (H - 60), h: 200, vh: -70,
        t: 0, life: 3, rot: Math.random() * 6, color: pick(PARTY, Math.random()) });
    }
  }

  // Best scores: only a win counts, with its level ("-city" in Army Rush City), and the time it
  // took. One list for Army Rush, whatever the view: you can switch views in the middle of a battle.
  function sendScore(): void {
    if (g.scored) return;
    g.scored = true;
    submit("army", Math.round(g.clock), level + (city.on ? "-city" : ""));
  }

  function endBattle(how: "over" | "won"): void {
    state = how;
    play(how === "won" ? "win" : "lose");
    endedAt = time;
    if (how === "won") sendScore();
    g.banner = null;
    g.doors = [];
    g.shots = [];
  }
  const gameOver = (): void => { endBattle("over"); };
  const win = (): void => { endBattle("won"); };

  // ---------- Screens and banner (plain HTML on top of the picture) ----------

  // Under the start, lose and win screens: who is playing, with Log in (or their name, which opens
  // the log in page to switch player) and the Best scores page. A tap on them doesn't start a battle.
  function accountRow(): string {
    const me = signedIn();
    const who = !online ? "" : me
      ? "<a class='btn' href='login.html'>👤 " + escapeHtml(me.name) + "</a>"
      : "<a class='btn go' href='login.html'>" + t("👤 Log in") + "</a>";
    return "<div class='account-row'>" + who + "<a class='btn' href='scores.html'>" + t("🏆 Best scores") + "</a></div>";
  }
  const lines = (...texts: string[]): string => texts.map((s) => "<div>" + s + "</div>").join("");

  // The screen is only drawn again when something on it changes (the player too: log in in
  // another tab, and the name on the screen follows).
  let screenKey = "";
  onChange(() => { screenKey = ""; });
  function updateScreen(): void {
    const key = [state === "ready" ? "ready:" + level : state, mode, currentPlayer()?.name ?? ""].join(":");
    if (key === screenKey) return;
    screenKey = key;
    el.screen.hidden = state === "playing";
    el.menu.hidden = state === "playing";
    el.gauges.hidden = state !== "playing";
    if (state === "ready") {
      const fps = mode === "fps";
      const how = FULL
        ? lines(t("Grow your city 🏘️ from the Stone Age"), t("to the AI Empire: it makes your army,"), t("your weapons and your wall 🧱"))
        : lines(t("Shoot boxes to get"), t("a new weapon 🏹, more of it,"), t("or a stronger defence 🧱"));
      el.screen.innerHTML = "<div class='big'>" + (FULL ? "<img class='title-icon' src='icons/favicon.svg' alt=''>" + t("Army Rush City!") : t("🪖 Army Rush!")) + "</div>" + lines(t("An enemy army is coming!")) +
        (fps ? lines(t("Tap where you want to shoot 🎯")) : "") + how + (fps ? lines(t("Hold ⬅️ ➡️ to look at your army")) : "") +
        "<div class='gold'>" + t("Level: {name}", { name: LEVELS[level].name }) + "</div><div class='go'>" + t("Tap to start!") + "</div>" + accountRow();
    } else if (state === "over") {
      el.screen.innerHTML = "<div class='big bad'>" + t("Oh no! 😵") + "</div>" + lines(t("They got through!"), t("You reached wave {n}", { n: waveNumber() })) +
        "<div class='gold'>" + t(FULL ? "Tip: build towers and barracks!" : "Tip: open more boxes!") + "</div>" +
        "<div class='go'>" + t("Tap to try again") + "</div>" + accountRow();
    } else if (state === "won") {
      el.screen.innerHTML = "<div class='big'>" + t("YOU WIN! 🏆") + "</div>" + lines(t("The King Tank"), t("is destroyed!")) +
        "<div class='gold'>⏱️ " + formatTime(g.clock) + "</div><div class='go'>" + t("Tap to play again") + "</div>" +
        (online && !currentPlayer() ? lines(t("Log in to keep your time!")) : "") + accountRow();
    }
  }

  let bannerText = "";
  function updateHud(): void {
    const b = state === "playing" && g.banner && g.banner.t > 0 ? g.banner : null;
    el.banner.hidden = !b;
    if (b) {
      if (b.text !== bannerText) { bannerText = b.text; el.banner.textContent = b.text; }
      el.banner.style.opacity = String(Math.min(1, b.t * 2));
    }
    el.hurt.style.opacity = String(g.hurt > 0 ? g.hurt * 0.6 : 0);
    updateScreen();
  }

  // ---------- The view: 2D, 3D or FPS ----------

  // What a view needs from the battle. g, time, state and level change: a view reads them again
  // each time it draws.
  const core: BattleCore = {
    stage, el, input, city, squadSpots,
    get g() { return g; }, get time() { return time; }, get state() { return state; }, get level() { return level; },
  };

  // Each view is made the first time it is picked, and kept. A device that can't show 3D
  // keeps the 2D view, and its 3D and FPS buttons are turned off.
  const views: Partial<Record<ViewMode, BattleView | null>> = {};
  let current: BattleView | null = null;

  function makeView(m: ViewMode): BattleView | null {
    if (!(m in views)) views[m] = VIEWS[m](core);
    const v = views[m] ?? null;
    if (!v) {
      // 3D and FPS both need 3D.
      viewBtns.forEach((b) => {
        if (b.dataset["view"] === "2d") return;
        b.disabled = true;
        b.title = t("This device can't show 3D.");
      });
    }
    return v;
  }

  // The aim starts again: no finger on the screen, and in FPS the cross-hair in the middle.
  function aimReset(): void {
    input.targetX = null;
    input.dragging = false;
    input.held = false;
    current?.centreAim?.();
  }

  function setView(wanted: ViewMode): void {
    if (wanted === mode && current) return;
    const picked = makeView(wanted);
    const m: ViewMode = picked ? wanted : "2d";
    const next = picked ?? makeView("2d");
    if (!next) return; // the 2D view is always made
    if (current && current !== next) current.hide();
    mode = m;
    current = next;
    stage.dataset["view"] = m;
    // In FPS you are the one in the middle of your army, right behind the middle of the wall.
    if (m === "fps") g.squadX = W / 2;
    current.show();
    aimReset();
    const look = m === "fps";
    el.left.setAttribute("aria-label", t(look ? "Look left" : "Move left"));
    el.right.setAttribute("aria-label", t(look ? "Look right" : "Move right"));
    viewBtns.forEach((b) => { setPressed(b, b.dataset["view"] === m); });
    tutorial.view(m);
    saveString(VIEW_KEY, m);
  }

  viewBtns.forEach((btn) => {
    btn.addEventListener("pointerdown", (e) => { e.stopPropagation(); });
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const v = btn.dataset["view"];
      if (isViewMode(v)) setView(v);
      btn.blur();
    });
  });

  // ---------- Loop + controls ----------

  const advance = (n: number): void => { for (let i = 0; i < n; i++) { update(STEP); updateFx(STEP); } };

  let last = 0, acc = 0;
  function loop(now: number): void {
    const ms = last ? now - last : 16;
    const dt = Math.min(0.1, ms / 1000);
    acc += dt;
    last = now;
    // The music of your city's age (game/epic-music.ts): the full orchestra while you fight (and in the
    // city while the enemy is at your walls), calmer on the start screen and in the city between
    // attacks, silence while paused or after the battle.
    const fighting = state === "playing" && (!city.open || g.enemies.length > 0);
    setMood(fighting ? "battle" : "calm");
    const on = !pause.paused && (state === "playing" || state === "ready" || city.open);
    music(!on ? null : city.on ? `epic${city.c.era}` : state === "playing" ? "battle" : "town");
    if (pause.paused || tutorial.open) acc = 0; // nothing moves while paused or while a tutorial card is up
    const steps = Math.floor(acc / STEP);
    advance(steps);
    acc -= steps * STEP;
    if (!city.open) { // the city view covers the battle
      current?.render(dt, ms);
      updateHud();
    }
    requestAnimationFrame(loop);
  }

  function start(): void {
    if (time - endedAt < 1.2) return;
    newGame();
    state = "playing";
    play("horn");
    aimReset();
  }

  stage.addEventListener("pointerdown", (e) => {
    if (e.target instanceof Element && e.target.closest("a, button, label")) return;
    e.preventDefault();
    if (state !== "playing") { start(); return; }
    if (mode === "fps") {
      input.held = true;
      current?.aimAt?.(e);
    } else {
      input.dragging = true;
      input.targetX = current?.fieldX?.(e) ?? null;
    }
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener("pointermove", (e) => {
    if (mode === "fps") {
      if (state === "playing" && (input.held || e.pointerType === "mouse")) current?.aimAt?.(e);
    } else if (input.dragging) {
      input.targetX = current?.fieldX?.(e) ?? null;
    }
  });
  onPointerEnd(stage, () => { input.dragging = false; input.held = false; }, ["pointerup", "pointercancel"]);

  ([[el.left, "left"], [el.right, "right"]] as const).forEach(([btn, key]) => {
    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (state !== "playing") { start(); return; }
      input[key] = true;
    });
    onPointerEnd(btn, () => { input[key] = false; }, ["pointerup", "pointerleave", "pointercancel"]);
    btn.addEventListener("contextmenu", (e) => { e.preventDefault(); });
  });

  document.addEventListener("keydown", (e) => {
    const k = KEYS[keyOf(e)];
    if (k) { input[k] = true; e.preventDefault(); }
    // Space / Enter start a battle, but not while the pause and save card or a tutorial card is up.
    else if ((e.key === " " || e.key === "Enter") && state !== "playing" && !pauseOpen() && !tutorial.open) { e.preventDefault(); start(); }
  });
  document.addEventListener("keyup", (e) => {
    const k = KEYS[keyOf(e)];
    if (k) input[k] = false;
  });

  levelBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const l = btn.dataset["level"];
      if (isLevel(l)) setLevel(l);
      state = "ready";
      newGame();
      btn.blur();
    });
  });

  // ?debug lets the test script fast-forward the battle, aim and switch views.
  if (/[?&]debug/.test(location.search)) {
    window.armyDebug = {
      get g() { return g; }, get state() { return state; }, get mode() { return mode; }, get view() { return current; },
      input, city, dps, nextWeapon, start, setView,
      setLevel(l) { level = l; },
      step(n) { advance(n); current?.render(0, 16); updateHud(); },
      tick: advance,
    };
  }

  newGame();
  setView(mode);
  requestAnimationFrame(loop);
}
