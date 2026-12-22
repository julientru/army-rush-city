// Army Rush City's city: its data, what the battle asks of it, and what its 3D map is told.
import type { PerspectiveCamera } from "three";
import type { Battle, Enemy, EnemyKind, EnemyType, GameState, Point, TowerSpot, Weapon } from "./game";

export type ResId = "food" | "bricks" | "iron" | "gold" | "ideas";
export type JobId = "farmer" | "builder" | "miner" | "trader" | "herder" | "scientist";
/** What a person does: a job, or nothing yet. */
export type WorkId = JobId | "idle";
export type BuildingKind = "house" | "lab" | "barracks";
export type UpgradeKind = BuildingKind;
/** Everything the Build and Army tabs can buy. */
export type BuildAction = BuildingKind | "tower" | "towerUp" | "towerFix" | `up_${UpgradeKind}` | "wall" | "fix" | "soldier" | "train" | "invest";
export type Cost = Partial<Record<ResId, number>>;

export interface Era {
  readonly name: string;
  readonly emoji: string;
  /** People needed to reach this age. */
  readonly pop: number;
  readonly ground: string;
  readonly wall: string;
  /** The landmark built in this age (it stays in the city forever): an emoji, or "pyramid" (drawn). */
  readonly mark: string;
  /** The look of the houses. */
  readonly house: number;
  readonly tree?: string;
  /** What drives along the road. */
  readonly ride?: string;
  /** What flies over the city. */
  readonly sky?: string;
}

export interface Resource {
  readonly id: ResId;
  readonly emoji: string;
  readonly name: string;
}

/** rate = what one worker makes each second in the Stone Age (better tools in every new age). */
export interface Job {
  readonly id: JobId;
  readonly emoji: string;
  readonly name: string;
  readonly makes: ResId;
  readonly rate: number;
  readonly color: string;
  /** The age the job opens in. */
  readonly era?: number;
  /** Works in a lab (only so many in each). */
  readonly lab?: boolean;
}

export interface Tower {
  hp: number;
  max: number;
}

/** A little text over the map (a new person, a new age...). */
export interface Float extends Point {
  text: string;
  t: number;
  color: string;
}

export interface Alert {
  text: string;
  /** 1: the enemy is here, 2: it hits your wall or towers, 3: it broke through. */
  level: 1 | 2 | 3;
}

/** Everything about the city. It is saved with the battle as plain JSON. */
export interface CityState extends Record<ResId, number> {
  people: number;
  jobs: Record<JobId, number>;
  houses: number;
  lab: number;
  barracks: number;
  wallLevel: number;
  /** One slot each: null once destroyed (a heap of stones), missing until first built. */
  towers: (Tower | null)[];
  towerLevel: number;
  lv: Record<UpgradeKind, number>;
  era: number;
  arriveIn: number;
  trainIn: number;
  towerIn: number[];
  hungry: boolean;
  /** Buildings in the town, in the order they were built. */
  order: BuildingKind[];
  round: number;
  floats: Float[];
  lastWall: number | null;
  lastLife: number | null;
  lastTowers: number | null;
  alert: Alert | null;
  alertT: number;
  made: Partial<Record<ResId, boolean>>;
  newAge: number;
  wasAttack: boolean;
}

/** What the battle asks of the city (see city/city.ts). */
export interface City {
  readonly on: boolean;
  readonly open: boolean;
  /** Seconds of peace between waves (and before the first one). */
  readonly peace: number;
  readonly firstWait: number;
  /** How many waves came so far (with a city there is no last wave). */
  readonly round: number;
  readonly c: CityState;
  reset(): void;
  tick(dt: number): void;
  towerSpots(): TowerSpot[];
  show(yes: boolean): void;
  towerPull(x: number, y: number): number;
  towerAim(x: number, y: number, vy: number): number;
  towerShot(x: number, y: number, dmg: number): boolean;
  towerBash(x: number, r: number, dmg: number): boolean;
  nextWave(current: number): number;
  waveTitle(wave: number, name: string): string;
  countdown(seconds: number): void;
  build(what: BuildAction): void;
  addJob(id: JobId, n: number): void;
  shareOut(): void;
  save(): CityState | null;
  load(saved: CityState | null): void;
}

/** What city/city.ts needs from the game. */
export interface CityOptions {
  readonly W: number;
  readonly wallY: number;
  readonly weapons: readonly Weapon[];
  readonly enemies: Readonly<Record<EnemyType, EnemyKind>>;
  /** Army Rush City always has its city; plain Army Rush never has one. */
  readonly always: boolean;
  game(): Battle;
  state(): GameState;
  start(): void;
  sync(): void;
  placeButton(btn: HTMLButtonElement): void;
  /** Makes the 3D map (null when the device can't show 3D). */
  map3d?: (canvas: HTMLCanvasElement, world: CityWorld, words: HTMLCanvasElement) => CityMap3D | null;
  /** The 3D map shows while this says so (in the 3D and FPS views). */
  use3d?: () => boolean;
}

/** How a person of the town looks: always the same for the same number. */
export interface Look {
  woman: boolean;
  skin: string;
  hair: string;
  shirt: string;
  legs: string;
  dress: boolean;
  hairStyle: number;
  hat: string | null;
}

/** A person of the town right now. */
export interface PersonNow extends Point {
  n: number;
  job: WorkId;
  bounce: number;
  walk: number;
  working: boolean;
}

/** An enemy of the battle, where it is on the city map. */
export interface EnemyOnMap {
  e: Enemy;
  p: Point;
  r: number;
}

export interface TowerBeam extends Point {
  slot: number;
  to: EnemyOnMap;
}

/** What the 3D map and the explorer need to know: the places on the map, and the city as it is now. */
export interface CityWorld {
  readonly MW: number;
  readonly MH: number;
  readonly GATE: Point;
  readonly ROAD: number;
  readonly WGATE: Point;
  readonly EGATE: Point;
  readonly FIELDS: readonly Point[];
  readonly MINE: Point;
  readonly KILN: Point;
  readonly PASTURE: Point;
  readonly HALL: Point;
  readonly PATH_LINES: readonly (readonly Point[])[];
  readonly TOWERS: readonly (readonly [number, number])[];
  readonly ERAS: readonly Era[];
  readonly LAST: number;
  readonly weapons: readonly Weapon[];
  readonly c: CityState;
  readonly clock: number;
  battle(): Battle;
  state(): GameState;
  cellSpot(i: number): Point;
  towerTier(): number;
  lookOf(n: number): Look;
  people(): PersonNow[];
  enemies(): EnemyOnMap[];
  readonly enemyTypes: Readonly<Record<EnemyType, EnemyKind>>;
  towerShots(list: EnemyOnMap[]): TowerBeam[];
  night(): number;
}

/** The 3D city map (city/city3d.ts). */
export interface CityMap3D {
  /** Set by the explorer, which moves the camera itself: called before each picture. */
  moveCamera: ((camera: PerspectiveCamera) => void) | null;
  /** false hides the words layer (it only fits the map's own shape). */
  words: boolean;
  readonly camera: PerspectiveCamera;
  toScreen(x: number, y: number, h?: number): Point;
  draw(): void;
}
