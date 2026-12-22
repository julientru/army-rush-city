// Retro sounds and music for Army Rush, in the style of the old strategy games: war drums, horns
// and a galloping lute for the battle, a calm flute tune for the town, short fanfares for good news.
// Everything is made on the fly with the Web Audio API, so there are no sound files and nothing is
// copied from another game.
//
// The game calls play("boom") for an effect, music("battle" | "town" | null) as often as it likes
// (only a change does something), and puts soundButton() in its HUD. Army Rush City adds its epic
// music for each age with addTune (game/epic-music.ts).
// Every page opens with the sound off (🔇); a tap on the button turns it on (🔊) until the page is left.
// Like a video site, sound that was turned on plays even when the phone is on silent (see mediaChannel).
// Browsers only allow sound after a tap or a key, so nothing plays before the first one.
import type { Cursor, SoundMode, Tune, TuneName, TunePlayer } from "../types/audio";
import type { WeaponKind } from "../types/game";
import { button as makeButton, keepTap, setPressed } from "../utils/dom";
import { noteToHz as hz } from "../utils/notes";
import { addStrings, t } from "./i18n";

addStrings({
  fr: { "Sound and music on": "Sons et musique activés", "Sound off": "Son coupé" },
  "zh-HK": { "Sound and music on": "聲效同音樂開咗", "Sound off": "冇聲" },
});

const ICONS: Readonly<Record<SoundMode, string>> = { on: "🔊", off: "🔇" };
const LABELS: Readonly<Record<SoundMode, string>> = { on: "Sound and music on", off: "Sound off" };

interface Engine {
  ac: AudioContext;
  sfxBus: GainNode;
  musicBus: GainNode;
  noiseBuf: AudioBuffer;
}

let mode: SoundMode = "off";
let engine: Engine | null = null; // made at the first tap once the sound is on
let voices = 0;                   // sounds playing now, so a big battle never turns into noise
const lastPlayed = new Map<string, number>(); // name -> time, so one effect does not repeat too fast
const buttons: HTMLButtonElement[] = [];

function need(): Engine {
  if (!engine) throw new Error("Sound: no AudioContext yet");
  return engine;
}

// ---------- The silent switch ----------

// iPhones mute web page sound when the silent switch is on, but not videos or music.
// So, once the sound is turned on, the page asks to be a "playback" page (Safari 16.4+),
// and for older iPhones it keeps a silent <audio> loop going, which does the same.
interface AudioSession { type: string }
declare global {
  interface Navigator { readonly audioSession?: AudioSession }
  interface Window { webkitAudioContext?: typeof AudioContext }
}

let keepAlive: HTMLAudioElement | null = null;

/** Half a second of 8 kHz, 8-bit silent WAV, as a blob URL. */
function silence(): string {
  const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer);
  const ascii = (at: number, text: string): void => { for (let i = 0; i < text.length; i++) b[at + i] = text.charCodeAt(i); };
  ascii(0, "RIFF"); v.setUint32(4, 36 + n, true); ascii(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  ascii(36, "data"); v.setUint32(40, n, true);
  b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}

function mediaChannel(on: boolean): void {
  const session = navigator.audioSession;
  if (session) {
    try { session.type = on ? "playback" : "auto"; } catch { /* older browser */ }
  }
  if (on) {
    if (!keepAlive) {
      keepAlive = new Audio(silence());
      keepAlive.loop = true;
      keepAlive.setAttribute("playsinline", "");
    }
    keepAlive.play().catch(() => { /* not allowed yet: the next tap tries again */ });
  } else if (keepAlive) {
    keepAlive.pause();
  }
}

function makeEngine(): Engine | null {
  const AC = window.AudioContext as typeof AudioContext | undefined ?? window.webkitAudioContext;
  if (!AC) return null;
  const ac = new AC();
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 6;
  comp.connect(ac.destination);
  const master = ac.createGain();
  master.connect(comp);
  const sfxBus = ac.createGain();
  sfxBus.gain.value = 0.9;
  sfxBus.connect(master);
  const musicBus = ac.createGain();
  musicBus.gain.value = 0.7;
  musicBus.connect(master);
  const noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return { ac, sfxBus, musicBus, noiseBuf };
}

function unlock(): void {
  if (mode !== "on") return; // no audio at all until the sound is turned on
  if (!document.hidden && (!keepAlive || keepAlive.paused)) mediaChannel(true);
  engine ??= makeEngine();
  if (!engine) return;
  if (engine.ac.state === "suspended" && !document.hidden) void engine.ac.resume();
  syncMusic();
}

// ---------- Building blocks ----------

/** A gain that rises in `attack` seconds and fades out by `end`. */
function env(t0: number, vol: number, attack: number, end: number, out: AudioNode): GainNode {
  const gn = need().ac.createGain();
  gn.gain.setValueAtTime(0.0001, t0);
  gn.gain.exponentialRampToValueAtTime(vol, t0 + attack);
  gn.gain.exponentialRampToValueAtTime(0.0001, end);
  gn.connect(out);
  return gn;
}

function track(src: AudioScheduledSourceNode, end: number): void {
  voices++;
  src.onended = () => { voices--; };
  src.stop(end + 0.05);
}

interface ToneOptions {
  t: number;
  dur: number;
  vol: number;
  f: number;
  /** Slides the pitch to f2 by the end. */
  f2?: number;
  type?: OscillatorType;
  attack?: number;
  /** Puts it through a low-pass filter, opening or closing to cut2. */
  cut?: number;
  cut2?: number;
  q?: number;
  detune?: number;
  /** Wobbles the pitch by this share of f. */
  vib?: number;
  bus?: AudioNode;
}

/** One oscillator note. */
function tone(o: ToneOptions): void {
  const { ac, sfxBus } = need();
  const t0 = o.t, end = t0 + o.dur;
  const out = env(t0, o.vol, o.attack ?? 0.005, end, o.bus ?? sfxBus);
  let dest: AudioNode = out;
  if (o.cut) {
    const f = ac.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(o.cut, t0);
    if (o.cut2) f.frequency.exponentialRampToValueAtTime(o.cut2, end);
    f.Q.value = o.q ?? 1;
    f.connect(out);
    dest = f;
  }
  const osc = ac.createOscillator();
  osc.type = o.type ?? "square";
  osc.frequency.setValueAtTime(o.f, t0);
  if (o.f2) osc.frequency.exponentialRampToValueAtTime(o.f2, end);
  if (o.detune) osc.detune.value = o.detune;
  if (o.vib) {
    const lfo = ac.createOscillator(), depth = ac.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.value = o.f * o.vib;
    lfo.connect(depth).connect(osc.frequency);
    lfo.start(t0);
    lfo.stop(end + 0.05);
  }
  osc.connect(dest);
  osc.start(t0);
  track(osc, end);
}

interface NoiseOptions {
  t: number;
  dur: number;
  vol: number;
  f: number;
  f2?: number;
  filter?: BiquadFilterType;
  q?: number;
  attack?: number;
  bus?: AudioNode;
}

/** A burst of noise through a filter: whooshes, drums, explosions. */
function noise(o: NoiseOptions): void {
  const { ac, sfxBus, noiseBuf } = need();
  const t0 = o.t, end = t0 + o.dur;
  const out = env(t0, o.vol, o.attack ?? 0.003, end, o.bus ?? sfxBus);
  const f = ac.createBiquadFilter();
  f.type = o.filter ?? "lowpass";
  f.frequency.setValueAtTime(o.f, t0);
  if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, end);
  f.Q.value = o.q ?? 1;
  f.connect(out);
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  src.connect(f);
  src.start(t0, Math.random() * 0.5);
  track(src, end);
}

/** A brass note: two detuned saws whose filter opens as the note swells. */
function brass(f: number, t0: number, dur: number, vol: number, bus?: AudioNode): void {
  [-7, 7].forEach((d) => {
    tone({ type: "sawtooth", f, t: t0, dur, vol: vol / 2, attack: Math.min(0.08, dur / 3), cut: 500, cut2: 1800, detune: d, ...(bus ? { bus } : {}) });
  });
}

/** A plucked string: bright at first, then dull. */
function pluck(f: number, t0: number, dur: number, vol: number, bus: AudioNode): void {
  tone({ type: "sawtooth", f, t: t0, dur, vol, attack: 0.003, cut: f * 6, cut2: f * 1.2, bus });
  tone({ type: "triangle", f: f * 2, t: t0, dur: dur * 0.6, vol: vol * 0.3, bus });
}

type DrumKind = "kick" | "tom" | "snare" | "hat";

function drum(kind: DrumKind, t0: number, vol: number, bus: AudioNode): void {
  switch (kind) {
    case "kick":
      tone({ type: "sine", f: 130, f2: 42, t: t0, dur: 0.3, vol, bus });
      break;
    case "tom":
      tone({ type: "sine", f: 180, f2: 80, t: t0, dur: 0.35, vol, bus });
      noise({ t: t0, dur: 0.12, vol: vol * 0.3, f: 800, bus });
      break;
    case "snare":
      noise({ t: t0, dur: 0.16, vol, filter: "bandpass", f: 1800, q: 0.8, bus });
      tone({ type: "triangle", f: 200, f2: 150, t: t0, dur: 0.08, vol: vol * 0.5, bus });
      break;
    case "hat":
      noise({ t: t0, dur: 0.04, vol, filter: "highpass", f: 7000, bus });
      break;
  }
}

// ---------- Sound effects ----------

type Effect = readonly [gap: number, play: (t0: number) => void];
const sfx = (): GainNode => need().sfxBus;

// name -> [shortest gap in seconds, how to play it at time t0].
const SFX = {
  // Your army's weapons.
  stone: [0.09, (t0) => { noise({ t: t0, dur: 0.12, vol: 0.25, filter: "bandpass", f: 900, f2: 2500, q: 2 }); }],
  axe: [0.09, (t0) => { noise({ t: t0, dur: 0.16, vol: 0.28, filter: "bandpass", f: 500, f2: 1800, q: 3 }); }],
  arrow: [0.09, (t0) => {
    tone({ type: "triangle", f: 520, f2: 380, t: t0, dur: 0.12, vol: 0.25 });
    noise({ t: t0, dur: 0.1, vol: 0.12, filter: "highpass", f: 3000 });
  }],
  dart: [0.08, (t0) => { tone({ type: "square", f: 950, f2: 260, t: t0, dur: 0.09, vol: 0.12 }); }],
  pellet: [0.07, (t0) => {
    noise({ t: t0, dur: 0.05, vol: 0.25, filter: "bandpass", f: 1800, q: 1.5 });
    tone({ type: "square", f: 300, f2: 120, t: t0, dur: 0.04, vol: 0.08 });
  }],
  ball: [0.12, (t0) => {
    tone({ type: "sine", f: 140, f2: 40, t: t0, dur: 0.3, vol: 0.55 });
    noise({ t: t0, dur: 0.3, vol: 0.35, f: 1200, f2: 150 });
  }],
  shell: [0.12, (t0) => {
    tone({ type: "sine", f: 110, f2: 35, t: t0, dur: 0.35, vol: 0.6 });
    noise({ t: t0, dur: 0.35, vol: 0.4, f: 1500, f2: 120 });
  }],
  missile: [0.12, (t0) => { noise({ t: t0, dur: 0.45, vol: 0.3, filter: "bandpass", f: 300, f2: 2400, q: 1.2, attack: 0.05 }); }],
  plane: [0.15, (t0) => { tone({ type: "sawtooth", f: 90, f2: 140, t: t0, dur: 0.4, vol: 0.18, attack: 0.08, cut: 700 }); }],
  laser: [0.08, (t0) => {
    tone({ type: "square", f: 1800, f2: 300, t: t0, dur: 0.18, vol: 0.1 });
    tone({ type: "sine", f: 2400, f2: 600, t: t0, dur: 0.18, vol: 0.12 });
  }],
  bomb: [0.3, (t0) => { tone({ type: "sine", f: 1400, f2: 350, t: t0, dur: 0.7, vol: 0.18 }); }],

  // Hits and knock-outs: cartoon sounds, nobody really gets hurt.
  hit: [0.06, (t0) => { noise({ t: t0, dur: 0.06, vol: 0.18, f: 700 }); }],
  thud: [0.09, (t0) => {
    tone({ type: "sine", f: 170, f2: 60, t: t0, dur: 0.14, vol: 0.4 });
    noise({ t: t0, dur: 0.07, vol: 0.15, f: 600 });
  }],
  boom: [0.08, (t0) => {
    noise({ t: t0, dur: 0.4, vol: 0.45, f: 1800, f2: 100 });
    tone({ type: "sine", f: 90, f2: 30, t: t0, dur: 0.35, vol: 0.45 });
  }],
  kaboom: [0.2, (t0) => {
    noise({ t: t0, dur: 1.4, vol: 0.7, f: 2500, f2: 60 });
    tone({ type: "sine", f: 70, f2: 22, t: t0, dur: 1.1, vol: 0.7 });
    noise({ t: t0 + 0.12, dur: 0.9, vol: 0.3, filter: "bandpass", f: 400, f2: 80 });
  }],

  // Boxes and walls.
  box: [0.1, (t0) => {
    ["C5", "E5", "G5", "C6"].forEach((n, i) => { tone({ type: "square", f: hz(n), t: t0 + i * 0.07, dur: i === 3 ? 0.3 : 0.09, vol: 0.14 }); });
  }],
  crumble: [0.1, (t0) => {
    noise({ t: t0, dur: 0.5, vol: 0.4, f: 900, f2: 120 });
    for (let i = 0; i < 4; i++) noise({ t: t0 + 0.05 + i * 0.08, dur: 0.05, vol: 0.25, filter: "bandpass", f: 400 + i * 150, q: 4 });
  }],
  miss: [0.3, (t0) => {
    tone({ type: "triangle", f: hz("E4"), t: t0, dur: 0.25, vol: 0.25 });
    tone({ type: "triangle", f: hz("C4"), f2: hz("A3"), t: t0 + 0.26, dur: 0.45, vol: 0.25, vib: 0.03 });
  }],
  crash: [0.3, (t0) => {
    noise({ t: t0, dur: 1, vol: 0.6, f: 1500, f2: 80 });
    [0, 0.12, 0.27].forEach((d) => { tone({ type: "sine", f: 100, f2: 40, t: t0 + d, dur: 0.25, vol: 0.4 }); });
  }],
  hurt: [0.15, (t0) => {
    tone({ type: "square", f: 240, f2: 90, t: t0, dur: 0.2, vol: 0.18 });
    tone({ type: "sawtooth", f: 160, f2: 70, t: t0, dur: 0.2, vol: 0.12 });
  }],
  throw: [0.18, (t0) => { noise({ t: t0, dur: 0.14, vol: 0.08, filter: "bandpass", f: 1500, f2: 500, q: 2 }); }],

  // The war horn at the start of each wave: one short blast and one long.
  horn: [1, (t0) => {
    brass(hz("A2"), t0, 0.32, 0.4);
    brass(hz("E3"), t0, 0.32, 0.25);
    brass(hz("A2"), t0 + 0.4, 1.1, 0.45);
    brass(hz("E3"), t0 + 0.4, 1.1, 0.3);
    tone({ type: "sine", f: 80, f2: 40, t: t0, dur: 0.3, vol: 0.4 });
    tone({ type: "sine", f: 80, f2: 40, t: t0 + 0.4, dur: 0.4, vol: 0.4 });
  }],
  // Victory: a royal fanfare with drums.
  win: [2, (t0) => {
    const notes: readonly (readonly [string, number, number])[] = [
      ["G4", 0, 0.14], ["G4", 0.16, 0.14], ["G4", 0.32, 0.14], ["C5", 0.48, 0.5], ["G4", 1, 0.2], ["C5", 1.2, 0.2], ["E5", 1.4, 0.2], ["G5", 1.6, 1.2],
    ];
    notes.forEach(([n, d, len]) => { brass(hz(n), t0 + d, len, 0.35); brass(hz(n) / 2, t0 + d, len, 0.15); });
    [0, 0.16, 0.32, 0.48, 1.6].forEach((d) => { drum("tom", t0 + d, 0.6, sfx()); });
    noise({ t: t0 + 1.6, dur: 1.4, vol: 0.2, filter: "highpass", f: 5000 });
  }],
  // Defeat: a slow sad tune going down.
  lose: [2, (t0) => {
    ([["A4", 0], ["G4", 0.45], ["F4", 0.9], ["E4", 1.35]] as const).forEach(([n, d]) => {
      tone({ type: "triangle", f: hz(n), t: t0 + d, dur: 0.42, vol: 0.28, vib: 0.02 });
    });
    brass(hz("D3"), t0 + 1.8, 1.6, 0.35);
    brass(hz("A2"), t0 + 1.8, 1.6, 0.2);
    [0, 0.9, 1.8].forEach((d) => { drum("kick", t0 + d, 0.7, sfx()); });
  }],

  // The city.
  ageup: [1, (t0) => {
    ([["C4", 0], ["E4", 0.12], ["G4", 0.24], ["C5", 0.36]] as const).forEach(([n, d]) => { brass(hz(n), t0 + d, d === 0.36 ? 0.9 : 0.12, 0.3); });
    noise({ t: t0 + 0.36, dur: 1, vol: 0.18, filter: "highpass", f: 5000 });
    drum("tom", t0 + 0.36, 0.6, sfx());
  }],
  build: [0.25, (t0) => {
    [0, 0.14, 0.28].forEach((d) => {
      tone({ type: "triangle", f: 700, f2: 450, t: t0 + d, dur: 0.07, vol: 0.3 });
      noise({ t: t0 + d, dur: 0.05, vol: 0.2, filter: "bandpass", f: 2200, q: 3 });
    });
  }],
  research: [0.5, (t0) => {
    ["E5", "G5", "B5", "E6", "G6"].forEach((n, i) => { tone({ type: "sine", f: hz(n), t: t0 + i * 0.06, dur: 0.35, vol: 0.15 }); });
  }],
  recruit: [0.4, (t0) => { brass(hz("D4"), t0, 0.12, 0.25); brass(hz("A4"), t0 + 0.14, 0.3, 0.25); }],
  click: [0.04, (t0) => { tone({ type: "square", f: 1200, f2: 800, t: t0, dur: 0.03, vol: 0.06 }); }],
} as const satisfies Record<string, Effect>;

export type SfxName = keyof typeof SFX;

const running = (): Engine | null => (mode === "on" && engine?.ac.state === "running" ? engine : null);

export function play(name: SfxName): void {
  const e = running();
  if (!e) return;
  const [gap, fn] = SFX[name];
  const now = e.ac.currentTime;
  if (now - (lastPlayed.get(name) ?? -9) < gap) return;
  if (voices > 40 && name !== "win" && name !== "lose") return;
  lastPlayed.set(name, now);
  fn(now + 0.005);
}

/** The sound of each weapon's shot, by its kind. */
export function shot(kind: WeaponKind): void {
  play(kind);
}

// ---------- Music ----------

/** One bar of a built-in tune: its chord (root and the other notes, low to high), the melody
 * ([step, note, length in steps]) and the low counter tune, if any. fill = a drum roll at the end. */
interface Bar {
  readonly chord: readonly [string, string, string, string];
  readonly tune?: readonly (readonly [number, string, number])[];
  readonly low?: readonly (readonly [number, string, number])[];
  readonly fill?: boolean;
}

/** A tune: bpm, 16 steps a bar, a lead instrument, and what the band plays on each step. */
interface Song {
  readonly bpm: number;
  readonly lead: "brass" | "flute";
  readonly bars: readonly Bar[];
  step(bar: Bar, s: number, t0: number, len: number, out: AudioNode): void;
}

// Battle: D minor, a galloping march with drums and a brass tune, like an army on the move.
const GALLOP = [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15]; // one 8th and two 16ths, on the chord notes
const BATTLE: Song = {
  bpm: 132,
  lead: "brass",
  bars: [
    { chord: ["D2", "D3", "A3", "F4"], tune: [[0, "D5", 6], [6, "E5", 2], [8, "F5", 4], [12, "E5", 4]] },
    { chord: ["Bb1", "Bb2", "F3", "D4"], tune: [[0, "D5", 8], [8, "Bb4", 8]] },
    { chord: ["C2", "C3", "G3", "E4"], tune: [[0, "C5", 6], [6, "D5", 2], [8, "E5", 4], [12, "G5", 4]] },
    { chord: ["A1", "A2", "E3", "C#4"], tune: [[0, "E5", 12], [12, "C#5", 4]] },
    { chord: ["D2", "D3", "A3", "F4"], tune: [[0, "F5", 6], [6, "G5", 2], [8, "A5", 4], [12, "F5", 4]] },
    { chord: ["Bb1", "Bb2", "F3", "D4"], tune: [[0, "D5", 6], [6, "F5", 2], [8, "G5", 8]] },
    { chord: ["C2", "C3", "G3", "E4"], tune: [[0, "E5", 4], [4, "G5", 4], [8, "F5", 4], [12, "E5", 4]] },
    { chord: ["A1", "A2", "E3", "C#4"], tune: [[0, "C#5", 4], [4, "E5", 4], [8, "A4", 8]], fill: true },
    // The quieter middle: drums, strings and a low horn.
    { chord: ["G1", "G2", "D3", "Bb3"], low: [[0, "G3", 16]] },
    { chord: ["D2", "D3", "A3", "F4"], low: [[0, "F3", 16]] },
    { chord: ["G1", "G2", "D3", "Bb3"], low: [[0, "G3", 8], [8, "Bb3", 8]] },
    { chord: ["A1", "A2", "E3", "C#4"], low: [[0, "A3", 16]] },
    { chord: ["G1", "G2", "D3", "Bb3"], low: [[0, "Bb3", 16]] },
    { chord: ["D2", "D3", "A3", "F4"], low: [[0, "A3", 16]] },
    { chord: ["Bb1", "Bb2", "F3", "D4"], low: [[0, "F3", 8], [8, "D3", 8]] },
    { chord: ["A1", "A2", "E3", "C#4"], low: [[0, "E3", 8], [8, "C#3", 8]], fill: true },
  ],
  step(bar, s, t0, len, out) {
    const ch = bar.chord;
    if (s % 8 === 0) tone({ type: "sawtooth", f: hz(ch[0]), t: t0, dur: len * 8, vol: 0.32, cut: 380, bus: out });
    if (GALLOP.includes(s)) pluck(hz(ch[s % 4 === 0 ? 1 : s % 2 ? 3 : 2]), t0, len * 1.6, 0.11, out);
    // War drums: big hits on 1 and the "and" of 2, snare on 2 and 4, a roll at the end of a phrase.
    if (s === 0 || s === 6 || s === 8) drum("kick", t0, 0.6, out);
    if (s === 3 || s === 11) drum("tom", t0, 0.3, out);
    if (s === 4 || s === 12) drum("snare", t0, 0.28, out);
    if (s % 2 === 0) drum("hat", t0, 0.05, out);
    if (bar.fill && s >= 12) drum("tom", t0, 0.35 + (s - 12) * 0.05, out);
  },
};

// Town: G major with a touch of the old modes, a flute over a lute and a soft hand drum.
const LUTE = [1, 2, 3, 2] as const;
const TOWN: Song = {
  bpm: 96,
  lead: "flute",
  bars: [
    { chord: ["G2", "G3", "B3", "D4"], tune: [[0, "G4", 4], [4, "B4", 4], [8, "D5", 8]] },
    { chord: ["F2", "F3", "A3", "C4"], tune: [[0, "C5", 4], [4, "A4", 4], [8, "F4", 8]] },
    { chord: ["C2", "C3", "E3", "G3"], tune: [[0, "E5", 4], [4, "D5", 2], [6, "C5", 2], [8, "G4", 8]] },
    { chord: ["G2", "G3", "B3", "D4"], tune: [[0, "B4", 6], [6, "A4", 2], [8, "G4", 8]] },
    { chord: ["E2", "E3", "G3", "B3"], tune: [[0, "G5", 4], [4, "E5", 4], [8, "B4", 8]] },
    { chord: ["C2", "C3", "E3", "G3"], tune: [[0, "C5", 4], [4, "E5", 4], [8, "G5", 8]] },
    { chord: ["D2", "D3", "F#3", "A3"], tune: [[0, "F#5", 4], [4, "E5", 4], [8, "D5", 4], [12, "A4", 4]] },
    { chord: ["D2", "D3", "F#3", "A3"], tune: [[0, "D5", 12]] },
  ],
  step(bar, s, t0, len, out) {
    const ch = bar.chord;
    if (s === 0) tone({ type: "triangle", f: hz(ch[0]), t: t0, dur: len * 15, vol: 0.3, bus: out });
    // Lute: up and down the chord in 8ths.
    if (s % 2 === 0) pluck(hz(ch[LUTE[(s / 2) % 4] ?? 1]) * (s >= 8 && s % 4 === 0 ? 2 : 1), t0, len * 3, 0.09, out);
    if (s === 0 || s === 10) drum("tom", t0, 0.18, out);
    if (s === 6 || s === 14) drum("hat", t0, 0.04, out);
  },
};

/** Plays a built-in song: its band, its lead and its low tune. */
function songTune(song: Song): Tune {
  return (ac, out) => ({
    schedule(p: Cursor) {
      const len = 60 / song.bpm / 4;
      while (p.next < ac.currentTime + 0.2) {
        const bar = song.bars[Math.floor(p.step / 16)];
        if (!bar) { p.step = 0; continue; }
        const s = p.step % 16;
        song.step(bar, s, p.next, len, out);
        (bar.tune ?? []).forEach(([at, n, l]) => {
          if (at !== s) return;
          const dur = l * len * 0.95;
          if (song.lead === "brass") brass(hz(n), p.next, dur, 0.3, out);
          else tone({ type: "triangle", f: hz(n), t: p.next, dur, vol: 0.26, attack: 0.04, vib: 0.012, bus: out });
        });
        (bar.low ?? []).forEach(([at, n, l]) => { if (at === s) brass(hz(n), p.next, l * len * 0.95, 0.22, out); });
        p.next += len;
        p.step = (p.step + 1) % (song.bars.length * 16);
      }
    },
  });
}

const TUNES = new Map<string, Tune>([["battle", songTune(BATTLE)], ["town", songTune(TOWN)]]);

interface Playing {
  name: string;
  gain: GainNode;
  player: TunePlayer;
  cursor: Cursor;
}
let wanted: TuneName | null = null; // the tune the game asks for
let playing: Playing | null = null;
let timer: ReturnType<typeof setInterval> | null = null;

function schedule(): void {
  const p = playing;
  if (!p || engine?.ac.state !== "running") return;
  if (p.cursor.next < engine.ac.currentTime) p.cursor.next = engine.ac.currentTime + 0.05; // after a pause, start again from now
  p.player.schedule(p.cursor);
}

function stopTune(): void {
  if (!playing || !engine) return;
  const { gain, player } = playing;
  gain.gain.setTargetAtTime(0, engine.ac.currentTime, 0.15);
  setTimeout(() => { gain.disconnect(); player.stop?.(); }, 1500);
  playing = null;
}

/** Starts, changes or stops the tune to match what the game wants and the 🔊 button. */
function syncMusic(): void {
  if (!engine) return;
  const { ac, musicBus } = engine;
  const name = mode === "on" ? wanted : null;
  if ((playing?.name ?? null) === name) return;
  stopTune();
  const tune = name === null ? undefined : TUNES.get(name);
  if (name !== null && tune) {
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(1, ac.currentTime + 0.6);
    gain.connect(musicBus);
    playing = { name, gain, player: tune(ac, gain), cursor: { step: 0, next: ac.currentTime + 0.1 } };
  }
  if (playing && !timer) timer = setInterval(schedule, 40);
  if (!playing && timer) { clearInterval(timer); timer = null; }
  if (playing) schedule();
}

export function music(name: TuneName | null): void {
  if (name === wanted) return;
  wanted = name;
  syncMusic();
}

/** A game can bring its own tunes (Army Rush City's epic music). */
export function addTune(name: TuneName, tune: Tune): void {
  TUNES.set(name, tune);
}

export const soundMode = (): SoundMode => mode;

// ---------- The 🔊 button ----------

function paint(btn: HTMLButtonElement): void {
  btn.textContent = ICONS[mode];
  btn.setAttribute("aria-label", t(LABELS[mode]));
  btn.title = t(LABELS[mode]);
  setPressed(btn, mode === "on");
}

export function setMode(m: SoundMode): void {
  mode = m;
  mediaChannel(m === "on");
  buttons.forEach(paint);
  syncMusic();
}

export function soundButton(): HTMLButtonElement {
  const btn = makeButton("btn sound-toggle", "");
  paint(btn);
  keepTap(btn); // a tap on the button must not start the battle behind it
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    setMode(mode === "on" ? "off" : "on");
    unlock();
    play("click");
    btn.blur();
  });
  buttons.push(btn);
  return btn;
}

// The first tap or key anywhere turns the sound on (the browser's rule).
(["pointerdown", "touchend", "keydown"] as const).forEach((ev) => { window.addEventListener(ev, unlock, true); });
// Quiet when the page is hidden (another app, the phone locked).
document.addEventListener("visibilitychange", () => {
  if (mode === "on") mediaChannel(!document.hidden);
  if (!engine) return;
  if (document.hidden) void engine.ac.suspend();
  else void engine.ac.resume();
});
