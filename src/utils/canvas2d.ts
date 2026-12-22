// 2D canvas drawings shared by the 2D battle (views/view2d.ts), the box fronts of the 3D views
// (views/battle3d.ts) and the city map.
import { healthColor } from "./math";

type Ctx = CanvasRenderingContext2D;

/** The 2D drawing context of a canvas (every browser that runs the game has one). */
export function context2d(canvas: HTMLCanvasElement): Ctx {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  return ctx;
}

/** A new off-screen canvas of that size, with its 2D context. */
export function newCanvas(width: number, height: number): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return { canvas, ctx: context2d(canvas) };
}

/** A rounded rectangle path (fill or stroke it after). */
export function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function circle(c: Ctx, x: number, y: number, r: number, color: string): void {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

/** Writes text in lines of at most maxW, 19 px apart: breaks between words, or between any two characters for Chinese (no spaces). */
export function wrapText(c: Ctx, text: string, x: number, y: number, maxW: number): void {
  const sep = text.includes(" ") ? " " : "";
  let line = "", at = y;
  (sep ? text.split(" ") : Array.from(text)).forEach((word) => {
    const test = line ? line + sep + word : word;
    if (c.measureText(test).width > maxW && line) {
      c.fillText(line, x, at);
      line = word;
      at += 19;
    } else {
      line = test;
    }
  });
  c.fillText(line, x, at);
}

/** A life bar w wide centred on x: shown is the pale lagging part, if any. */
export function lifeBar(c: Ctx, x: number, y: number, w: number, ratio: number, shown?: number): void {
  c.fillStyle = "#2b2d42";
  roundRect(c, x - w / 2 - 2, y - 2, w + 4, 10, 5); c.fill();
  if (shown !== undefined) {
    c.fillStyle = "#fff3b0";
    roundRect(c, x - w / 2, y, w * Math.max(0, shown), 6, 3); c.fill();
  }
  c.fillStyle = healthColor(ratio);
  if (ratio > 0) { roundRect(c, x - w / 2, y, w * ratio, 6, 3); c.fill(); }
}

export interface IconMotion {
  /** Turns the whole picture (an axe in the air). */
  spin?: number;
  /** The clock, for the mega bomb's turning sign and its fizzing fuse; without it they stand still. */
  time?: number;
}

/** Small drawings of each weapon, s big: in hands, on box fronts, and as the shots in 2D. */
export function weaponIcon(c: Ctx, tier: number, x: number, y: number, s: number, motion: IconMotion = {}): void {
  c.save();
  c.translate(x, y);
  if (motion.spin) c.rotate(motion.spin);
  switch (tier) {
    case 0: circle(c, 0, 0, s * 0.55, "#77736b"); circle(c, -s * 0.15, -s * 0.15, s * 0.18, "#5f5b54"); break;
    case 1:
      c.fillStyle = "#8b5a2b"; c.fillRect(-s * 0.1, -s * 0.9, s * 0.2, s * 1.8);
      c.fillStyle = "#77736b";
      c.beginPath(); c.moveTo(0, -s * 0.9); c.quadraticCurveTo(s * 0.9, -s * 0.8, s * 0.7, -s * 0.1); c.lineTo(0, -s * 0.3); c.fill();
      break;
    case 2:
      c.strokeStyle = "#8b5a2b"; c.lineWidth = s * 0.18;
      c.beginPath(); c.arc(-s * 0.3, 0, s * 0.9, -1.2, 1.2); c.stroke();
      c.strokeStyle = "#fff"; c.lineWidth = 1;
      c.beginPath(); c.moveTo(-s * 0.3 + Math.cos(-1.2) * s * 0.9, Math.sin(-1.2) * s * 0.9);
      c.lineTo(-s * 0.3 + Math.cos(1.2) * s * 0.9, Math.sin(1.2) * s * 0.9); c.stroke();
      break;
    case 3: case 4: {
      const one = (ox: number): void => {
        c.fillStyle = "#2a2c2e"; roundRect(c, ox - s * 0.25, -s * 0.9, s * 0.5, s * 1.3, s * 0.15); c.fill();
        c.fillStyle = "#45484b"; c.fillRect(ox - s * 0.25, -s * 1.05, s * 0.5, s * 0.25);
        c.fillStyle = "#3b2f22"; c.fillRect(ox - s * 0.2, s * 0.2, s * 0.4, s * 0.6);
      };
      if (tier === 3) one(0); else { one(-s * 0.35); one(s * 0.35); }
      break;
    }
    case 5:
      circle(c, -s * 0.5, s * 0.5, s * 0.35, "#6c584c"); circle(c, s * 0.5, s * 0.5, s * 0.35, "#6c584c");
      c.fillStyle = "#343a40"; roundRect(c, -s * 0.35, -s, s * 0.7, s * 1.5, s * 0.3); c.fill();
      break;
    case 6:
      c.fillStyle = "#2a2c2e";
      for (let i = -1; i <= 1; i++) c.fillRect(i * s * 0.3 - s * 0.1, -s, s * 0.2, s * 1.4);
      c.fillStyle = "#3c3f39"; roundRect(c, -s * 0.55, s * 0.1, s * 1.1, s * 0.6, s * 0.2); c.fill();
      break;
    case 7:
      c.fillStyle = "#3d405b"; c.fillRect(-s * 0.8, -s * 0.6, s * 0.3, s * 1.3); c.fillRect(s * 0.5, -s * 0.6, s * 0.3, s * 1.3);
      c.fillStyle = "#5a6b3a"; roundRect(c, -s * 0.55, -s * 0.5, s * 1.1, s * 1.1, s * 0.2); c.fill();
      c.fillStyle = "#4b5a2c"; c.fillRect(-s * 0.1, -s * 1.1, s * 0.2, s * 0.8);
      circle(c, 0, 0, s * 0.35, "#4b5a2c");
      break;
    case 8:
      c.fillStyle = "#5a6b3a"; roundRect(c, -s * 0.25, -s * 0.7, s * 0.5, s * 1.3, s * 0.25); c.fill();
      c.fillStyle = "#3c3f39"; c.beginPath(); c.moveTo(-s * 0.25, -s * 0.55); c.lineTo(0, -s * 1.1); c.lineTo(s * 0.25, -s * 0.55); c.fill();
      c.beginPath(); c.moveTo(-s * 0.25, s * 0.3); c.lineTo(-s * 0.55, s * 0.7); c.lineTo(-s * 0.25, s * 0.6); c.fill();
      c.beginPath(); c.moveTo(s * 0.25, s * 0.3); c.lineTo(s * 0.55, s * 0.7); c.lineTo(s * 0.25, s * 0.6); c.fill();
      break;
    case 9:
      c.fillStyle = "#7d8580"; roundRect(c, -s * 0.18, -s, s * 0.36, s * 1.9, s * 0.18); c.fill();
      c.fillStyle = "#6b7560";
      c.beginPath(); c.moveTo(0, -s * 0.3); c.lineTo(-s, s * 0.1); c.lineTo(-s, s * 0.3); c.lineTo(s, s * 0.3); c.lineTo(s, s * 0.1); c.fill();
      c.fillRect(-s * 0.4, s * 0.7, s * 0.8, s * 0.18);
      circle(c, 0, -s * 0.65, s * 0.12, "#90e0ef");
      break;
    case 10:
      c.fillStyle = "#1f3550"; c.fillRect(-s * 1.1, -s * 0.3, s * 0.7, s * 0.6); c.fillRect(s * 0.4, -s * 0.3, s * 0.7, s * 0.6);
      c.fillStyle = "#6e7275"; roundRect(c, -s * 0.4, -s * 0.45, s * 0.8, s * 0.9, s * 0.2); c.fill();
      circle(c, 0, -s * 0.6, s * 0.2, "#ff6b6b");
      break;
    case 11: {
      circle(c, 0, 0, s * 0.8, "#2b2d42");
      c.fillStyle = "#ffd93d";
      const turn = (motion.time ?? 0) * 3;
      for (let i = 0; i < 3; i++) {
        const a = turn + i * (Math.PI * 2 / 3);
        c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, s * 0.6, a, a + 0.8); c.fill();
      }
      circle(c, 0, 0, s * 0.15, "#ffd93d");
      c.strokeStyle = "#e09f00"; c.lineWidth = 2;
      c.beginPath(); c.moveTo(0, -s * 0.8); c.quadraticCurveTo(s * 0.3, -s * 1.2, s * 0.1, -s * 1.4); c.stroke();
      circle(c, s * 0.1, -s * 1.4, motion.time === undefined ? 3 : 2 + Math.random() * 2, "#ff9f1c");
      break;
    }
  }
  c.restore();
}

/** A simple soldier seen from behind, holding the weapon of a tier (no 3D pictures, or the "+ army" box). */
export function soldierIcon(c: Ctx, tier: number, hero: boolean): void {
  circle(c, 0, 0, hero ? 11 : 9, "#4d96ff");
  c.fillStyle = "#7b5e3b";
  roundRect(c, -5, -2, 10, 9, 3); c.fill();
  circle(c, 0, -8, hero ? 8 : 7, "#2a9d8f");
  c.fillStyle = "#21867a";
  c.fillRect(hero ? -9 : -8, -9, hero ? 18 : 16, 3);
  weaponIcon(c, tier, 10, -6, 9);
}

/** The colours of the box fronts. */
export const DOOR_COLORS = { weapon: "#c9a84a", army: "#8fa7ad", wall: "#b59d7a", shield: "#97a6bd" } as const;

/** The bricks of a tough wall, over a rectangle. */
export function barrierBricks(c: Ctx, x: number, y: number, w: number, h: number): void {
  c.strokeStyle = "#5c677d"; c.lineWidth = 2;
  for (let row = 0; row < 4; row++) {
    const by = y + row * (h / 4);
    c.beginPath(); c.moveTo(x, by); c.lineTo(x + w, by); c.stroke();
    for (let bx = x + (row % 2 ? 20 : 0); bx < x + w; bx += 40) { c.beginPath(); c.moveTo(bx, by); c.lineTo(bx, by + h / 4); c.stroke(); }
  }
}
