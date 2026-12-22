// Written notes to numbers: "C#4" → MIDI 61 → 277.18 Hz. Used by the sound effects and both music players.
const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "C#4" → 61 ("A4" is 69). Octaves can be negative ("C-1" is 0). */
export function noteToMidi(note: string): number {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  const letter = m?.[1], octave = m?.[3];
  if (!m || letter === undefined || octave === undefined) throw new Error(`Not a note: ${note}`);
  const accidental = m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0;
  return 12 * (Number(octave) + 1) + (STEPS[letter] ?? 0) + accidental;
}

export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

export const noteToHz = (note: string): number => midiToHz(noteToMidi(note));
