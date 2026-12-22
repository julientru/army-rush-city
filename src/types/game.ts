// The battle's data, shared by the rules (game/army.ts), the city, the pause and save, and every view.
// The field is a flat 480 × 640 rectangle: x across, y down the field toward you, h = height above
// the grass for the things that fly.

export interface Point {
  x: number;
  y: number;
}

export type ViewMode = "2d" | "3d" | "fps";
export type LevelId = "easy" | "normal" | "hard" | "mega";
export type GameState = "ready" | "playing" | "over" | "won";

// ---------- Your weapons ----------

export type WeaponKind = "stone" | "axe" | "arrow" | "dart" | "pellet" | "ball" | "shell" | "missile" | "plane" | "laser" | "bomb";

/** One unit of a weapon: dps = dmg * rate * (multi ?? 1). max = how many you can have, add = how many an army box gives. */
export interface Weapon {
  readonly name: string;
  readonly emoji: string;
  readonly dmg: number;
  readonly rate: number;
  readonly speed: number;
  readonly kind: WeaponKind;
  readonly max: number;
  readonly add: number;
  readonly multi?: number;
  readonly splash?: number;
  readonly pierce?: number;
  /** A machine (cannon, tank, plane...) rather than a soldier holding it. */
  readonly vehicle?: boolean;
}

// ---------- The enemy ----------

export type EnemyType = "thrower" | "boss" | "soldier" | "cannon" | "bigboss" | "tank" | "bigtank" | "tankboss" | "king";
export type EnemyShotKind = "stone" | "rock" | "cork" | "ball" | "shell" | "bigshell";

/** hp is a multiple of the wave's toughness. hit = life lost when it reaches your army, bash = wall damage per second at the wall. */
export interface EnemyKind {
  readonly name: string;
  readonly r: number;
  readonly speed: number;
  readonly hp: number;
  readonly hit: number;
  readonly bash: number;
  readonly color: string;
  readonly hat?: "bandana" | "crown" | "helmet";
  readonly prop?: "stone" | "club" | "stick" | "cannon";
  readonly mouth?: "tongue" | "teeth" | "smile" | "o";
  readonly mustache?: boolean;
  readonly tank?: boolean;
  readonly crown?: boolean;
  readonly shot: { readonly kind: EnemyShotKind; readonly every: number; readonly dmg: number };
}

export interface WaveInfo {
  readonly name: string;
  readonly groups: readonly (readonly [EnemyType, number])[];
  readonly gap: number;
}

/** power = enemy toughness, boxes = chance that a door is a box (else a tough wall), hurt = how hard enemies hit. */
export interface Level {
  readonly name: string;
  readonly power: number;
  readonly boxes: number;
  readonly hurt: number;
}

// ---------- What is on the field ----------

export interface Enemy {
  type: EnemyType;
  x: number;
  y: number;
  /** The wave it came in: its look follows that wave's age. */
  wave: number;
  hp: number;
  maxHp: number;
  /** The life bar's lagging white part. */
  shownHp: number;
  flash: number;
  seed: number;
  wobble: number;
  shotIn: number;
  bash: number;
  atWall: boolean;
  throwT: number;
}

/** A knocked-out enemy: it falls where it stood and sinks away (t goes up to life). */
export interface Tumbler {
  type: EnemyType;
  wave: number;
  x: number;
  y: number;
  h: number;
  rot: number;
  seed: number;
  t: number;
  life: number;
  done: boolean;
  /** The enemy it was, so a 3D view can keep the same model as it falls (never saved). */
  enemy?: Enemy;
}

export interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  kind: WeaponKind;
  splash: number;
  pierce: number;
  /** The enemies it already went through. */
  hit: Enemy[];
  age: number;
  /** Fired by you, in the middle of your army (FPS draws it from your hands). */
  you: boolean;
  /** Fired by a tower of your city: it flies past the boxes. */
  tower: boolean;
  dead: boolean;
}

/** What the enemy throws at your wall, your towers or you. */
export interface EnemyShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  dmg: number;
  kind: EnemyShotKind;
  age: number;
  /** Where it was thrown from (y and height), for its arc in 3D. */
  y0: number;
  h0: number;
  dead: boolean;
}

export type DoorKind = "weapon" | "army" | "wall" | "shield" | "barrier";

interface DoorBase {
  hp: number;
  maxHp: number;
  x0: number;
  x1: number;
  broken: boolean;
  gone: boolean;
  fade: number;
  flash: number;
}
export type Door = DoorBase & (
  | { kind: "weapon"; tier: number }
  | { kind: "army"; amount: number }
  | { kind: "wall" | "shield" | "barrier" }
);

/** One or two boxes side by side, coming down the field together. You only get one of them. */
export interface DoorPair {
  y: number;
  h: number;
  speed: number;
  list: Door[];
  closed: boolean;
  done: boolean;
}

interface FxBase {
  x: number;
  y: number;
  h: number;
  t: number;
  life: number;
  vx?: number;
  vy?: number;
  vh?: number;
  grav?: number;
}
/** Effects live on the field too: smoke, sparks, words that pop up... */
export type Fx = FxBase & (
  | { type: "puff"; r: number; color?: string }
  | { type: "star"; color: string }
  | { type: "pow" }
  | { type: "flash" }
  | { type: "boom"; r: number }
  | { type: "confetti"; rot: number; color: string }
  | { type: "text"; text: string; size: number; color: string }
);
export type FxType = Fx["type"];

export interface Banner {
  text: string;
  t: number;
}

/** Everything about the current battle. */
export interface Battle {
  wave: number;
  spawnQueue: EnemyType[];
  spawnIn: number;
  breakIn: number;
  banner: Banner | null;
  enemies: Enemy[];
  bullets: Bullet[];
  shots: EnemyShot[];
  doors: DoorPair[];
  doorIn: number;
  fx: Fx[];
  tumblers: Tumbler[];
  /** How long this battle has lasted, for Best scores. */
  clock: number;
  tier: number;
  count: number;
  /** Weapons you did not take: they never come back in this battle. */
  missed: Set<number>;
  life: number;
  wall: number;
  wallMax: number;
  shield: number;
  squadX: number;
  fireIn: number;
  shake: number;
  hurt: number;
  /** In FPS: the spot your army shoots at, and its height. */
  target: Point;
  targetH: number;
  combo: number;
  comboT: number;
  /** The calm before the first attack, while a city is looked after. */
  calm: boolean;
  kick: number;
  flash: number;
  hitMark: number;
  leaks: number;
  scored: boolean;
  /** For the test script: no boxes at all. */
  noDoors: boolean;
}

/** The lists that only live a moment: they are not saved. */
export type TransientList = "bullets" | "shots" | "fx" | "tumblers";

/** A battle as plain JSON, for the save (see game/pause.ts). */
export type SavedBattle = Omit<Battle, "missed" | TransientList> & { missed: number[] };

/** left / right move your army (2D, 3D) or turn your head (FPS). targetX = where a finger slides your army.
 * up / down move the cross-hair (FPS keys), aim = where the cross-hair is (-1..1 across and up), held = a finger is on it. */
export interface Input {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  targetX: number | null;
  dragging: boolean;
  aim: Point;
  held: boolean;
}
export type InputKey = "left" | "right" | "up" | "down";

/** One unit of your army on the field: i = 0 is you (the hero in 2D and 3D). */
export interface SquadSpot extends Point {
  i: number;
}

/** A tower of your city on the battle wall. */
export interface TowerSpot extends Point {
  hp: number;
  max: number;
  tier: number;
  slot: number;
}
