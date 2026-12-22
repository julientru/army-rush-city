// Shared by the sound effects and tunes (core/sound.ts) and Army Rush City's epic music (game/epic-music.ts).

/** Where a playing tune is: the next 16th step to play, and when (in AudioContext seconds). */
export interface Cursor {
  step: number;
  next: number;
}

/** A tune that is on: schedule() is called every 40 ms and plays its notes a little ahead. */
export interface TunePlayer {
  schedule(cursor: Cursor): void;
  /** Called once the tune is faded out, to stop anything it keeps running (like LFOs). */
  stop?(): void;
}

/** Starts a tune: its notes go into out, the tune's own fader. */
export type Tune = (ac: AudioContext, out: AudioNode) => TunePlayer;

/** The music the game can ask for: the built-in tunes, and the epic music of each age ("epic0"...). */
export type TuneName = "battle" | "town" | `epic${number}`;

export type SoundMode = "on" | "off";
