// The battle's numbers: your weapons, the enemy, the waves and the levels. The names are
// translated when this module loads, so it imports the game's strings first.
import "./strings/game";
import { t } from "../core/i18n";
import type { Bullet, EnemyKind, EnemyType, Level, LevelId, WaveInfo, Weapon, WeaponKind } from "../types/game";

// The field is a flat 480 x 640 rectangle (x across, y down the field toward you).
export const W = 480;
export const H = 640;
export const WALL_Y = H - 108;  // sandbag wall: enemies stop and bash it until it breaks
export const SQUAD_Y = H - 72;  // your army
export const STEP = 1 / 60;
export const ZOOM = 1.6;        // in FPS, shots fly this much faster, so aiming feels snappy

export const PARTY = ["#ffd93d", "#ff6b6b", "#4d96ff", "#6bcb77", "#9b5de5"] as const;
export const FONT = "'Arial Black', 'Helvetica Neue', Arial, sans-serif";

export const LEVEL_IDS: readonly LevelId[] = ["easy", "normal", "hard", "mega"];
export const isLevel = (v: unknown): v is LevelId => LEVEL_IDS.includes(v as LevelId);

/** The weapon of a tier (there is always one: tiers come from this list). */
export function weaponOf(tier: number): Weapon {
  const w = WEAPONS[tier];
  if (!w) throw new Error(`No weapon of tier ${String(tier)}`);
  return w;
}

/** How high each kind of shot flies above the grass. */
const SHOT_HEIGHT: Partial<Record<WeaponKind, number>> = { plane: 46, laser: 30, bomb: 22, ball: 15, shell: 17, missile: 18 };
export const shotHeight = (kind: WeaponKind): number => SHOT_HEIGHT[kind] ?? 20;

/**
 * A new shot of weapon w from (x, y), flying along the unit vector (dx, dy) at speed.
 * from: an army unit, you (the one in the middle of your army), or a tower of your city.
 */
export function makeBullet(w: Weapon, x: number, y: number, dx: number, dy: number, speed: number, dmg: number, from: "army" | "you" | "tower"): Bullet {
  return {
    x, y, vx: dx * speed, vy: dy * speed, dmg, kind: w.kind, splash: w.splash ?? 0, pierce: w.pierce ?? 0,
    hit: [], age: 0, you: from === "you", tower: from === "tower", dead: false,
  };
}

export const WEAPONS: readonly Weapon[] = [
  { name: t("Stones"), emoji: "🪨", dmg: 1, rate: 2, speed: 420, kind: "stone", max: 6, add: 2 },
  { name: t("Axes"), emoji: "🪓", dmg: 3, rate: 2, speed: 430, kind: "axe", max: 6, add: 2 },
  { name: t("Bows"), emoji: "🏹", dmg: 6, rate: 2.5, speed: 620, kind: "arrow", max: 5, add: 1 },
  { name: t("Pistol"), emoji: "🔫", dmg: 14, rate: 3, speed: 650, kind: "dart", max: 5, add: 1 },
  { name: t("Two pistols"), emoji: "🔫🔫", dmg: 18, rate: 3, multi: 2, speed: 650, kind: "dart", max: 4, add: 1 },
  { name: t("Cannon"), emoji: "💣", dmg: 250, rate: 1.2, speed: 420, splash: 45, kind: "ball", max: 4, add: 1, vehicle: true },
  { name: t("Gatling"), emoji: "💥", dmg: 80, rate: 10, speed: 760, kind: "pellet", max: 3, add: 1 },
  { name: t("Tank"), emoji: "🛡️", dmg: 1400, rate: 1.5, speed: 520, splash: 55, kind: "shell", max: 3, add: 1, vehicle: true },
  { name: t("Missiles"), emoji: "🚀", dmg: 1900, rate: 1.5, multi: 2, speed: 480, splash: 60, kind: "missile", max: 3, add: 1 },
  { name: t("Planes"), emoji: "✈️", dmg: 7500, rate: 2, speed: 380, splash: 60, kind: "plane", max: 3, add: 1, vehicle: true },
  { name: t("Satellite laser"), emoji: "🛰️", dmg: 10000, rate: 4, speed: 1100, pierce: 3, kind: "laser", max: 2, add: 1, vehicle: true },
  { name: t("Mega bomb"), emoji: "☢️", dmg: 110000, rate: 1, speed: 360, splash: 130, kind: "bomb", max: 1, add: 0, vehicle: true },
];

// hp is a multiple of the wave's toughness. hit = life lost when it reaches your army,
// bash = wall damage per second while it stands at the wall, shot = what it throws at you.
export const ENEMIES: Readonly<Record<EnemyType, EnemyKind>> = {
  thrower: { name: t("Stone thrower"), r: 20, speed: 40, hp: 1, hit: 5, bash: 3, color: "#f4a261", hat: "bandana", prop: "stone", mouth: "tongue",
    shot: { kind: "stone", every: 3.4, dmg: 1 } },
  boss: { name: t("Big Boss"), r: 40, speed: 22, hp: 7, hit: 15, bash: 8, color: "#e76f51", hat: "crown", prop: "club", mouth: "teeth",
    shot: { kind: "rock", every: 3, dmg: 3 } },
  soldier: { name: t("Soldier"), r: 21, speed: 46, hp: 1.2, hit: 6, bash: 4, color: "#c9a0dc", hat: "helmet", prop: "stick", mouth: "smile",
    shot: { kind: "cork", every: 2.8, dmg: 1 } },
  cannon: { name: t("Cannon crew"), r: 24, speed: 34, hp: 2, hit: 8, bash: 5, color: "#ffb4a2", hat: "helmet", prop: "cannon", mouth: "o",
    shot: { kind: "ball", every: 3.2, dmg: 2 } },
  bigboss: { name: t("Big Big Boss"), r: 55, speed: 17, hp: 14, hit: 20, bash: 12, color: "#ef476f", hat: "crown", prop: "club", mouth: "teeth", mustache: true,
    shot: { kind: "rock", every: 2.4, dmg: 4 } },
  tank: { name: t("Tank"), r: 32, speed: 30, hp: 3, hit: 10, bash: 8, color: "#90a955", tank: true,
    shot: { kind: "shell", every: 3.2, dmg: 3 } },
  bigtank: { name: t("Big tank"), r: 45, speed: 23, hp: 6, hit: 15, bash: 12, color: "#bc6c25", tank: true,
    shot: { kind: "shell", every: 2.6, dmg: 4 } },
  tankboss: { name: t("Tank Boss"), r: 62, speed: 15, hp: 20, hit: 30, bash: 20, color: "#6d597a", tank: true, crown: true,
    shot: { kind: "bigshell", every: 2, dmg: 6 } },
  king: { name: t("KING TANK"), r: 82, speed: 10, hp: 55, hit: 100, bash: 40, color: "#f4c430", tank: true, crown: true, mustache: true,
    shot: { kind: "bigshell", every: 1.4, dmg: 8 } },
};

export const WAVES: readonly WaveInfo[] = [
  { name: t("Stone throwers!"), groups: [["thrower", 8]], gap: 2 },
  { name: t("Here comes Big Boss!"), groups: [["thrower", 8], ["boss", 1]], gap: 1.8 },
  { name: t("Soldiers!"), groups: [["soldier", 12]], gap: 1.5 },
  { name: t("Two Big Bosses!"), groups: [["soldier", 10], ["boss", 2]], gap: 1.5 },
  { name: t("Cannons!"), groups: [["soldier", 8], ["cannon", 7]], gap: 1.4 },
  { name: t("Big Big Boss!"), groups: [["cannon", 9], ["bigboss", 1]], gap: 1.4 },
  { name: t("Tanks!"), groups: [["soldier", 6], ["tank", 8]], gap: 1.4 },
  { name: t("Bigger tanks!"), groups: [["tank", 8], ["bigtank", 4]], gap: 1.4 },
  { name: t("Boss parade!"), groups: [["bigtank", 6], ["bigboss", 2]], gap: 1.5 },
  { name: t("Tank Boss!"), groups: [["tank", 10], ["tankboss", 1]], gap: 1.3 },
  { name: t("The whole tank army!"), groups: [["bigtank", 10], ["tankboss", 2]], gap: 1.3 },
  { name: t("THE KING TANK!"), groups: [["tank", 10], ["king", 1]], gap: 1.3 },
];
// How tough each wave is (roughly the firepower a good player has by then).
export const POWER: readonly number[] = [2, 9, 35, 100, 300, 500, 1500, 4000, 9000, 14000, 25000, 33000];

// power = enemy toughness, boxes = chance that a door is a box (else a tough wall),
// hurt = how hard enemies hit your wall and your life.
export const LEVELS: Readonly<Record<LevelId, Level>> = {
  easy: { name: t("Easy"), power: 0.5, boxes: 1, hurt: 1 },
  normal: { name: t("Normal"), power: 0.85, boxes: 2 / 3, hurt: 1.2 },
  hard: { name: t("Hard"), power: 1, boxes: 1 / 2, hurt: 1.4 },
  mega: { name: t("Mega-hard"), power: 1.05, boxes: 1 / 3, hurt: 1.6 },
};

