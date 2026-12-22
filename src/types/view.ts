// What a view of the battle (2D, 3D or FPS) gets from the game, and what it gives back.
import type { City } from "./city";
import type { Battle, GameState, Input, LevelId, SquadSpot } from "./game";

/** The HUD elements of the game page. */
export interface Hud {
  wave: HTMLElement;
  life: HTMLElement;
  weapon: HTMLElement;
  lifeFill: HTMLElement;
  wallFill: HTMLElement;
  wallGauge: HTMLElement;
  gauges: HTMLElement;
  banner: HTMLElement;
  hurt: HTMLElement;
  screen: HTMLElement;
  cross: HTMLElement;
  menu: HTMLElement;
  left: HTMLElement;
  right: HTMLElement;
}

/** What a view needs from the battle. g, time, state and level change: a view reads them again each time it draws. */
export interface BattleCore {
  readonly stage: HTMLElement;
  readonly el: Hud;
  readonly input: Input;
  readonly city: City;
  squadSpots(): SquadSpot[];
  readonly g: Battle;
  readonly time: number;
  readonly state: GameState;
  readonly level: LevelId;
}

/** A view of the battle. */
export interface BattleView {
  show(): void;
  hide(): void;
  render(dt: number, ms: number): void;
  /** Where a finger is, across the field where your army stands (2D, 3D). */
  fieldX?(e: PointerEvent): number;
  /** The cross-hair goes where the finger is (FPS). */
  aimAt?(e: PointerEvent): void;
  /** The cross-hair back in the middle (FPS). */
  centreAim?(): void;
}

/** Makes a view the first time it is picked; null when the device can't show it. */
export type ViewMaker = (core: BattleCore) => BattleView | null;
