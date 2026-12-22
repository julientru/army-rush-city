// The battle in Three.js, shared by the 3D view (from behind your army) and the FPS view (through
// your own eyes): the scene, the field, the wall, the towers, the shield, and the 3D look of every
// enemy, shot, box and effect, kept in step with the battle. Each view adds its own camera and
// the few things it does differently (see Battle3DOptions).
//
// Field x -> world X (centred), field y -> world Z (you are at +Z), height -> world Y. One field
// unit is one world unit (the FPS view squeezes what is behind the wall: see its wz).
import * as THREE from "three";
import { t } from "../core/i18n";
import { ENEMIES, FONT, H, SQUAD_Y, W, WALL_Y, weaponOf } from "../game/data";
import { basic, blob, GEO, glass, glue, lifeBar, makeRenderer, onResize, part, startPixelRatio, textSprite, textTexture, toon, type LifeBar, type TextStyle } from "../three/kit";
import { UNITS, type UnitView } from "../three/units3d";
import type { Battle, Bullet, Door, DoorPair, Enemy, EnemyShot, Fx, Tumbler } from "../types/game";
import type { BattleCore } from "../types/view";
import { barrierBricks, circle, DOOR_COLORS, lifeBar as lifeBar2d, roundRect, soldierIcon, weaponIcon, wrapText } from "../utils/canvas2d";
import { shortNumber } from "../utils/format";

/** Something drawn for an item of the battle. */
export interface Thing {
  root: THREE.Object3D;
  dispose?(): void;
}

export interface EnemyView extends Thing {
  v: UnitView;
  bar: LifeBar;
  label: THREE.Sprite | null;
  down: boolean;
}

export interface BulletView extends Thing {
  spin: THREE.Group;
  flame: THREE.Mesh | null;
  trail: THREE.Mesh | null;
}

interface ShotView extends Thing {
  spin: THREE.Group;
  flame: THREE.Mesh | null;
}

interface DoorView extends Thing {
  box: THREE.Mesh;
  shadow: THREE.Mesh;
  fw: number;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  mats: THREE.Material[];
  drawn: string;
  drawAt: number;
}

interface FxView extends Thing {
  mesh: THREE.Mesh | THREE.Sprite | null;
  parts: THREE.Mesh[];
  mats: THREE.Material[];
  face: boolean;
}

/** A machine of your army (cannon, tank, plane, satellite, mega bomb): body bobs, prop spins, spark fizzes. */
export interface Vehicle {
  root: THREE.Group;
  body: THREE.Group;
  prop: THREE.Mesh | null;
  spark: THREE.Mesh | null;
}

/** One unit of your army as drawn: a soldier (v) or a machine. */
interface SquadUnit {
  root: THREE.Object3D;
  body: THREE.Object3D;
  v: UnitView | null;
  prop: THREE.Mesh | null;
  spark: THREE.Mesh | null;
}

/** What the 3D view and the FPS view do differently. */
export interface Battle3DOptions {
  /** The canvas' class. */
  cls: string;
  fov: number;
  near: number;
  /** Field y -> world Z. */
  wz: (y: number) => number;
  /** Everyone runs this many times faster on the spot (the 3D view rushes up the field). */
  tempo?: number;
  /** Hit enemies are knocked back by moving their body (3D) or the whole unit (FPS). */
  knockBody: boolean;
  /** Your army's place and turn: called for each unit but you in FPS. */
  placeUnit(u: THREE.Object3D, spot: { x: number; y: number; i: number }): void;
  /** Unit 0 is you: in FPS nothing is drawn for it (your weapon hangs on the camera). */
  drawHero: boolean;
  /** Each new shot: its trail, and where it starts (FPS). */
  trail(root: THREE.Group, b: Bullet): THREE.Mesh | null;
  placeBullet(b: Bullet, v: BulletView): void;
  /** How low a box sinks into the ground. */
  doorSink(p: DoorPair): number;
  /** The height an enemy shot falls to: the wall, or you. */
  shotEnd(): number;
  /** The colour of the wall's top row of sandbags. */
  wallTop: string;
  /** How big the towers are. */
  towerScale: number;
  /** The shield's size and where it stands. */
  shieldSize: readonly [number, number, number];
  shieldY(): number;
}

export const DOOR_H = 96, DOOR_DEPTH = 18;
const TEX = 2;
const WORDS: TextStyle = { font: FONT, size: 64, height: 92, stroke: 12, color: "#ffffff" };

const LASER_GLOW = glass(0x00dcff, 0.5);

/** The shared 3D battle, for a view to add its camera and its own things to. */
export interface Battle3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly stripes: THREE.CanvasTexture;
  readonly wallBar: LifeBar;
  /** The battle and its clock, as read by the last read(). */
  readonly g: Battle;
  readonly time: number;
  /** Field x, height, field y -> screen (-1..1); the vector is reused. */
  readonly project: (x: number, h: number, y: number) => THREE.Vector3;
  makeVehicle(tier: number): Vehicle;
  /** Says if your army was built again (its weapon or size changed). */
  updateSquad(): boolean;
  /** Gives the wall's health (0..1). */
  updateWall(): number;
  updateTowers(): void;
  updateShield(): void;
  placeScenery(scroll: number): void;
  syncAll(): void;
  hazeBeyondField(): void;
  /** Sets how the camera is placed after a resize, then places it. */
  setFit(fn: () => void): void;
  read(ms: number): void;
  show(): void;
  hide(): void;
  draw(): void;
}

/** The shared 3D battle, or null when the device can't show 3D. */
export function createBattle3D(core: BattleCore, o: Battle3DOptions): Battle3D | null {
  const { stage, city } = core;
  let g = core.g, time = core.time;
  const wx = (x: number): number => x - W / 2;
  const { wz } = o;

  const canvas = document.createElement("canvas");
  canvas.className = "view " + o.cls;
  canvas.hidden = true;
  const renderer = makeRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  if (!renderer) return null;
  stage.prepend(canvas);
  let pixelRatio = startPixelRatio();
  renderer.setPixelRatio(pixelRatio);

  const scene = new THREE.Scene();
  const SKY = 0x9aa5ad;
  scene.background = new THREE.Color(SKY);
  const fog = new THREE.Fog(SKY, 750, 1500);
  scene.fog = fog;
  const camera = new THREE.PerspectiveCamera(o.fov, 0.75, o.near, 3000);
  scene.add(camera); // so a thing hung on the camera (your weapon in FPS) is drawn
  scene.add(new THREE.HemisphereLight(0xe8eef4, 0x4a4436, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.8);
  sun.position.set(-200, 400, 300);
  scene.add(sun);

  const tmp = new THREE.Vector3();
  const project = (x: number, h: number, y: number): THREE.Vector3 => tmp.set(wx(x), h, wz(y)).project(camera);
  /** Turns a thing (a life bar, a word) to face you. */
  const faceMe = (obj: THREE.Object3D): void => { obj.quaternion.copy(camera.quaternion); };

  // ---------- The enemy: squads, tanks and bosses (see three/units3d.ts) ----------

  const nameMats = new Map<string, THREE.SpriteMaterial>();
  function makeEnemy(e: Enemy | Tumbler): EnemyView {
    const T = ENEMIES[e.type];
    const v = UNITS.enemy(e.type, T, e.wave);
    const bar = lifeBar(Math.max(36, T.r * 1.8));
    bar.group.position.y = v.top + 14;
    v.root.add(bar.group);
    let label: THREE.Sprite | null = null;
    if (T.r >= 40) {
      let m = nameMats.get(e.type);
      if (!m) { m = new THREE.SpriteMaterial({ map: textTexture(T.name, WORDS).tex, depthTest: false, transparent: true }); nameMats.set(e.type, m); }
      label = new THREE.Sprite(m);
      label.scale.set(18 * textTexture(T.name, WORDS).aspect, 18, 1);
      label.renderOrder = 40;
      label.position.y = v.top + 30;
      v.root.add(label);
    }
    return { root: v.root, v, bar, label, down: false };
  }

  function updateEnemy(e: Enemy, ev: EnemyView): void {
    const r = ENEMIES[e.type].r;
    if (o.knockBody) {
      ev.root.position.set(wx(e.x), 0, wz(e.y));
      ev.v.body.position.z = -(e.flash / 0.15) * r * 0.15; // knocked back a little by each hit
    } else {
      ev.root.position.set(wx(e.x), 0, wz(e.y) - e.flash * 20);
    }
    ev.v.body.position.y = e.atWall ? Math.abs(Math.sin(e.bash * 6)) * r * 0.05 : 0;
    UNITS.animate(ev.v, { time, seed: e.seed, march: true, flash: e.flash, recoil: e.throwT > 0 ? e.throwT / 0.3 : 0, ...(o.tempo ? { speed: o.tempo } : {}) });
    ev.bar.set(e.hp / e.maxHp, e.shownHp / e.maxHp);
    faceMe(ev.bar.group);
  }

  // Knocked out: they fall, go dark and sink into the ground (see game/army.ts for how long).
  function updateTumbler(tb: Tumbler, ev: EnemyView): void {
    if (!ev.down) {
      ev.down = true;
      ev.bar.group.visible = false;
      if (ev.label) ev.label.visible = false;
    }
    ev.root.position.set(wx(tb.x), 0, wz(tb.y));
    UNITS.fall(ev.v, tb.t / tb.life);
  }

  // ---------- Your army ----------

  /** The machines: cannon, tank, plane, satellite and mega bomb. */
  function makeVehicle(tier: number): Vehicle {
    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    let prop: THREE.Mesh | null = null, spark: THREE.Mesh | null = null;
    if (tier === 5) {
      blob(root, 20);
      [-1, 1].forEach((side) => {
        part(body, "cyl", "#6c584c", [8, 3.5, 8], [side * 11, 8, 3], [0, 0, Math.PI / 2]);
        part(body, "cyl", "#2b2d42", [2.5, 3.8, 2.5], [side * 11, 8, 3], [0, 0, Math.PI / 2]);
      });
      part(body, "box", "#7f5539", [16, 6, 18], [0, 8, 4]);
      part(body, "cyl", "#343a40", [6.5, 30, 6.5], [0, 15, -6], [Math.PI / 2 - 0.3, 0, 0]);
      part(body, "sphere", "#343a40", 7.5, [0, 11, 8]);
    } else if (tier === 7) {
      blob(root, 22);
      [-1, 1].forEach((side) => { part(body, "box", "#3d405b", [7, 9, 30], [side * 13, 4.5, 0]); });
      part(body, "box", "#5a6b3a", [20, 10, 24], [0, 10, 0]);
      part(body, "sphere", "#4b5a2c", 9, [0, 17, 2]);
      part(body, "cyl", "#2a2c2e", [2.4, 22, 2.4], [0, 17, -12], [Math.PI / 2, 0, 0]);
      part(body, "box", "#3b2f22", [6, 1, 6], [0, 26, 2]);
    } else if (tier === 9) {
      blob(root, 18);
      body.position.y = 46;
      part(body, "cyl", "#7d8580", [4.5, 34, 4.5], [0, 0, 0], [Math.PI / 2, 0, 0]);
      part(body, "cone", "#4b5a2c", [4.5, 8, 4.5], [0, 0, -21], [-Math.PI / 2, 0, 0]);
      part(body, "box", "#6b7560", [42, 1.8, 9], [0, 0, -3]);
      part(body, "box", "#6b7560", [16, 1.5, 5], [0, 0, 14]);
      part(body, "box", "#6b7560", [1.5, 9, 6], [0, 5, 14]);
      part(body, "sphere", "#90e0ef", [3, 2.6, 5], [0, 3.5, -8]);
      prop = part(body, "box", "#2b2d42", [14, 1.5, 0.8], [0, 0, -25.5]);
    } else if (tier === 10) {
      blob(root, 16);
      body.position.y = 74;
      part(body, "box", "#adb5bd", [14, 14, 14], [0, 0, 0]);
      [-1, 1].forEach((side) => {
        part(body, "box", "#1f3550", [17, 1.2, 11], [side * 17, 0, 0]);
        part(body, "cyl", "#6c757d", [0.8, 4, 0.8], [side * 8, 0, 0], [0, 0, Math.PI / 2]);
      });
      part(body, "sphere", "#ff6b6b", 2.5, [0, 8, 0]);
      part(body, "cone", "#e9ecef", [6, 5, 6], [0, -9, -2], [Math.PI, 0, 0]);
    } else {
      blob(root, 20);
      [-1, 1].forEach((sx) => {
        [-1, 1].forEach((sz) => { part(body, "cyl", "#2b2d42", [4, 3, 4], [sx * 12, 4, sz * 9], [0, 0, Math.PI / 2]); });
      });
      part(body, "box", "#4b5a2c", [24, 5, 26], [0, 7, 0]);
      part(body, "sphere", "#2b2d42", 14, [0, 22, 0]);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        part(body, "box", "#ffd93d", [5, 6, 1], [Math.sin(a) * 6, 22 + Math.cos(a) * 6, 13.6], [0, 0, -a]);
      }
      part(body, "sphere", "#ffd93d", [2, 2, 1], [0, 22, 14]);
      part(body, "cyl", "#e09f00", [1, 7, 1], [2, 38, 0], [0, 0, -0.3]);
      spark = part(body, "sphere", basic("#ff9f1c"), 3, [3.5, 42, 0]);
    }
    return { root, body, prop, spark };
  }

  function makeUnit(tier: number, hero: boolean): SquadUnit {
    if (weaponOf(tier).vehicle) return { ...makeVehicle(tier), v: null };
    const v = UNITS.friend(tier, hero);
    return { root: v.root, body: v.body, v, prop: null, spark: null };
  }

  const squad = { group: new THREE.Group(), key: "", units: [] as (SquadUnit | null)[] };
  scene.add(squad.group);

  /** Rebuilds your army when its weapon or size changes; says if it did. */
  function updateSquad(): boolean {
    const key = String(g.tier) + ":" + String(g.count);
    const rebuilt = squad.key !== key;
    if (rebuilt) {
      squad.key = key;
      squad.group.clear();
      squad.units = [];
      for (let i = 0; i < g.count; i++) {
        const u = i === 0 && !o.drawHero ? null : makeUnit(g.tier, i === 0);
        squad.units.push(u);
        if (u) squad.group.add(u.root);
      }
    }
    const vehicle = weaponOf(g.tier).vehicle;
    core.squadSpots().forEach((s) => {
      const u = squad.units[s.i];
      if (!u) return;
      o.placeUnit(u.root, s);
      if (u.v) UNITS.animate(u.v, { time, seed: s.i, march: true, flash: 0, recoil: g.kick > 0 ? 1 : 0, ...(o.tempo ? { speed: o.tempo } : {}) });
      else if (vehicle && (g.tier === 9 || g.tier === 10)) {
        u.body.position.y = (g.tier === 9 ? 46 : 74) + Math.sin(time * 3 + s.i) * 4;
        u.body.rotation.z = Math.sin(time * 2 + s.i) * 0.12;
      } else u.body.position.y = Math.abs(Math.sin(time * 6 + s.x * 0.1)) * 1.5;
      if (u.prop) u.prop.rotation.z = time * 40;
      if (u.spark) u.spark.scale.setScalar(2 + Math.random() * 2);
    });
    return rebuilt;
  }

  // ---------- Your shots ----------

  function makeBullet(b: Bullet): BulletView {
    const root = new THREE.Group();
    const m = new THREE.Group();
    root.add(m);
    let flame: THREE.Mesh | null = null;
    const along = (geo: "cyl" | "cone", color: string | THREE.Material, rad: number, len: number, z = 0): void => {
      part(m, geo, color, [rad, len, rad], [0, 0, z], [-Math.PI / 2, 0, 0]);
    };
    switch (b.kind) {
      case "stone": part(m, "ball", "#8d99ae", 5.5); break;
      case "axe":
        part(m, "cyl", "#8b5a2b", [1.3, 18, 1.3]);
        part(m, "box", "#adb5bd", [1.6, 8, 9], [0, 6, -4]);
        break;
      case "arrow":
        along("cyl", "#8b5a2b", 1, 22, 4);
        along("cone", "#adb5bd", 2.6, 6, -9);
        part(m, "box", "#d8d2c4", [6, 4, 4], [0, 0, 14]);
        break;
      case "dart": along("cyl", basic("#ffd27a"), 1.4, 12); break;
      case "pellet": along("cyl", basic("#ffd93d"), 2, 14); break;
      case "ball": part(m, "ball", "#2b2d42", 9); part(m, "ball", "#6c757d", 3, [-3, 3, 6]); break;
      case "shell": along("cyl", "#b08d3c", 5, 18); along("cone", "#6e7275", 5, 6, -12); break;
      case "missile":
        along("cyl", "#5a6b3a", 4, 18);
        along("cone", "#3c3f39", 4, 7, -12.5);
        part(m, "box", "#3c3f39", [13, 1.2, 4], [0, 0, 7]);
        flame = part(m, "ball", basic("#ff9f1c"), 4, [0, 0, 12]);
        break;
      case "plane": {
        const p = makeVehicle(9).body;
        p.position.set(0, 0, 0);
        p.scale.setScalar(0.7);
        m.add(p);
        break;
      }
      case "laser":
        part(m, "box", LASER_GLOW, [12, 12, 70], [0, 0, 35]).renderOrder = 5;
        part(m, "box", basic("#ffffff"), [4, 4, 70], [0, 0, 35]);
        break;
      case "bomb":
        part(m, "sphere", "#2b2d42", 16);
        part(m, "box", "#ffd93d", [9, 9, 1], [0, 0, 16]);
        part(m, "cyl", "#e09f00", [1, 7, 1], [0, 18, 0]);
        flame = part(m, "ball", basic("#ff9f1c"), 3, [0, 22, 0]);
        break;
    }
    return { root, spin: m, flame, trail: o.trail(root, b) };
  }

  function updateBullet(b: Bullet, v: BulletView): void {
    o.placeBullet(b, v);
    if (b.kind === "axe") v.spin.rotation.x = -b.age * 18;
    else if (b.kind === "stone") v.spin.rotation.x = -b.age * 10;
    else if (b.kind === "bomb") v.spin.rotation.z = Math.sin(b.age * 10) * 0.3;
    if (v.flame) v.flame.scale.setScalar(3 + Math.random() * 2.5);
  }

  // ---------- Things the enemy throws ----------

  function makeShot(s: EnemyShot): ShotView {
    const root = new THREE.Group();
    const m = new THREE.Group();
    root.add(m);
    let flame: THREE.Mesh | null = null;
    if (s.kind === "stone" || s.kind === "rock") {
      const r = s.kind === "rock" ? 10 : 5;
      part(m, "ball", "#77736b", r);
      part(m, "ball", "#5f5b54", r * 0.5, [-r * 0.35, r * 0.4, r * 0.4]);
    } else if (s.kind === "cork") {
      // A spear, a bolt or a bullet: a dark dart with a pale tip.
      part(m, "cyl", "#3a2a1e", [1.2, 16, 1.2], [0, 0, 0], [Math.PI / 2, 0, 0]);
      part(m, "cone", "#9ea3a8", [2, 4, 2], [0, 0, 9], [Math.PI / 2, 0, 0]);
    } else if (s.kind === "ball") {
      part(m, "ball", "#2b2d42", 8);
    } else {
      const big = s.kind === "bigshell";
      const r = big ? 7 : 5;
      part(m, "cyl", big ? "#5e1212" : "#4a4d50", [r, r * 3, r], [0, 0, 0], [Math.PI / 2, 0, 0]);
      part(m, "cone", big ? "#5e1212" : "#4a4d50", [r, r * 1.3, r], [0, 0, r * 2], [Math.PI / 2, 0, 0]);
      flame = part(m, "ball", basic("#ff9f1c"), r * 0.8, [0, 0, -r * 1.8]);
    }
    return { root, spin: m, flame };
  }

  function updateShot(s: EnemyShot, v: ShotView): void {
    // Thrown in a nice arc from the enemy's hand to the wall (or to you).
    const lineY = g.wall > 0 ? WALL_Y - 6 : SQUAD_Y - 12;
    const k = Math.max(0, Math.min(1, (s.y - s.y0) / Math.max(1, lineY - s.y0)));
    const tank = s.kind === "shell" || s.kind === "bigshell";
    const h = s.h0 * (1 - k) + o.shotEnd() * k + Math.sin(k * Math.PI) * (tank ? 18 : 55);
    v.root.position.set(wx(s.x), h, wz(s.y));
    if (!tank && s.kind !== "cork") v.spin.rotation.x = s.age * 8;
    if (v.flame) v.flame.scale.setScalar(3 + Math.random() * 3);
  }

  // ---------- Boxes and tough walls ----------

  /** The picture on the front of a box: drawn on a canvas like in 2D, then used as a texture. */
  function drawDoorFace(v: DoorView, d: Door): void {
    const left = Math.max(0, d.hp);
    const key = (d.broken ? "open" : "") + shortNumber(left, "up");
    if (key === v.drawn) return;
    if (v.drawn && !d.broken && time - v.drawAt < 0.08) return;
    v.drawn = key;
    v.drawAt = time;
    const c = v.ctx, fw = v.fw, w = fw - 12, h = DOOR_H - 12, x = 6, y = 6;
    c.setTransform(TEX, 0, 0, TEX, 0, 0);
    c.clearRect(0, 0, fw, DOOR_H);
    const ratio = left / d.maxHp;
    v.tex.needsUpdate = true;
    if (d.kind === "barrier") {
      c.fillStyle = "#8d99ae"; c.fillRect(0, 0, fw, DOOR_H);
      barrierBricks(c, 0, 0, fw, DOOR_H);
      lifeBar2d(c, fw / 2 - 18, DOOR_H - 18, fw - 60, ratio);
      c.font = "bold 16px sans-serif"; c.textAlign = "right"; c.fillStyle = "#fff";
      c.fillText(shortNumber(left, "up"), fw - 6, DOOR_H - 8);
      return;
    }
    c.fillStyle = "#3a3d40"; c.fillRect(0, 0, fw, DOOR_H);
    c.fillStyle = DOOR_COLORS[d.kind];
    roundRect(c, x, y, w, h, 8); c.fill();
    circle(c, x + w - 12, y + h / 2 - 6, 4, "#3a3d40");
    c.fillStyle = "#2b2d42";
    if (d.broken) {
      c.font = "bold 26px " + FONT; c.textAlign = "center";
      c.fillText(t("OPEN!"), fw / 2, DOOR_H / 2 + 9);
      return;
    }
    c.font = "bold 20px " + FONT; c.textAlign = "left";
    if (d.kind === "weapon") {
      weaponIcon(c, d.tier, x + 34, y + 34, 20);
      wrapText(c, weaponOf(d.tier).name, x + 64, y + 30, w - 84);
    } else if (d.kind === "army") {
      armyIcon(c, g.tier, x + 32, y + 38);
      c.font = "bold 34px " + FONT;
      c.fillText("+" + String(d.amount), x + 62, y + 48);
    } else if (d.kind === "wall") {
      c.fillStyle = "#c1440e";
      for (let r = 0; r < 3; r++) for (let i = 0; i < 2; i++) { roundRect(c, x + 14 + i * 18 + (r % 2) * 9 - 4, y + 18 + r * 11, 16, 9, 2); c.fill(); }
      c.fillStyle = "#2b2d42";
      wrapText(c, t("Bigger wall"), x + 64, y + 30, w - 84);
    } else {
      c.fillStyle = "#4d96ff";
      c.beginPath(); c.moveTo(x + 32, y + 12); c.lineTo(x + 50, y + 20); c.quadraticCurveTo(x + 50, y + 48, x + 32, y + 58);
      c.quadraticCurveTo(x + 14, y + 48, x + 14, y + 20); c.closePath(); c.fill();
      c.fillStyle = "#90e0ef"; c.beginPath(); c.arc(x + 32, y + 34, 7, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#2b2d42";
      wrapText(c, t("Shield"), x + 64, y + 30, w - 84);
    }
    lifeBar2d(c, x + w / 2 - 18, y + h - 15, w - 56, ratio);
    c.font = "bold 15px sans-serif"; c.textAlign = "right"; c.fillStyle = "#2b2d42";
    c.fillText(shortNumber(left, "up"), x + w - 6, y + h - 6);
  }

  /** A soldier from behind holding the weapon, or the machine, for the "+ army" box. */
  function armyIcon(c: CanvasRenderingContext2D, tier: number, x: number, y: number): void {
    if (weaponOf(tier).vehicle) { weaponIcon(c, tier, x, y - 2, 20); return; }
    c.save();
    c.translate(x, y);
    c.scale(1.3, 1.3);
    soldierIcon(c, tier, false);
    c.restore();
  }

  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  function makeDoor(d: Door): DoorView {
    const fw = d.x1 - d.x0 + 12;
    const cv = document.createElement("canvas");
    cv.width = Math.round(fw * TEX);
    cv.height = DOOR_H * TEX;
    const ctx = cv.getContext("2d");
    if (!ctx) throw new Error("No 2D canvas");
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    const front = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    const side = toon(d.kind === "barrier" ? "#5c677d" : "#3a3d40").clone();
    side.transparent = true;
    const root = new THREE.Group();
    const shadow = blob(root, fw * 0.55);
    const box = new THREE.Mesh(GEO.box, [side, side, side, side, front, side]);
    box.scale.set(fw, DOOR_H, DOOR_DEPTH);
    box.position.y = DOOR_H / 2;
    root.add(box);
    const v: DoorView = {
      root, box, shadow, fw, ctx, tex, mats: [front, side], drawn: "", drawAt: -1,
      dispose() { tex.dispose(); front.dispose(); side.dispose(); },
    };
    drawDoorFace(v, d);
    return v;
  }

  function updateDoor(d: Door, v: DoorView, p: DoorPair): void {
    const shake = d.flash ? (Math.random() - 0.5) * 5 : 0;
    v.root.position.set(wx((d.x0 + d.x1) / 2) + shake, -o.doorSink(p), wz(p.y + p.h) - DOOR_DEPTH / 2);
    const pop = d.flash ? 1.04 : 1;
    v.box.scale.set(v.fw * pop, DOOR_H * pop, DOOR_DEPTH);
    const a = d.fade ? Math.max(0, 1 - d.fade * 2) : 1;
    v.mats.forEach((m) => { m.opacity = a; });
    v.shadow.visible = a > 0.5;
    drawDoorFace(v, d);
  }

  // ---------- Effects ----------

  function makeFx(f: Fx): FxView {
    const root = new THREE.Group();
    const v: FxView = { root, mesh: null, parts: [], mats: [], face: false };
    const own = (m: THREE.Material): THREE.Material => {
      const c = m.clone();
      c.transparent = true;
      c.depthWrite = false;
      v.mats.push(c);
      return c;
    };
    switch (f.type) {
      case "puff": v.mesh = part(root, "ball", own(toon(f.color ?? "#77736b")), 1); break;
      case "flash": {
        const m = own(basic("#ffd93d"));
        m.side = THREE.DoubleSide;
        v.mesh = part(root, "star", m, 1);
        v.face = true;
        break;
      }
      // Sparks and hits: small hot glows.
      case "star": v.mesh = part(root, "ball", own(basic(f.color)), 1); break;
      case "pow": v.mesh = part(root, "ball", own(basic("#ffb347")), 1); break;
      case "boom": v.parts = ["#ff9f1c", "#ffd93d", "#ffffff"].map((c) => part(root, "ball", own(basic(c)), 1)); break;
      case "confetti": {
        const m = own(basic(f.color));
        m.side = THREE.DoubleSide;
        v.mesh = part(root, "plane", m, [10, 6, 1]);
        break;
      }
      case "text": {
        const sp = textSprite(f.text, { ...WORDS, color: f.color }, f.size * 1.3);
        v.mesh = sp;
        v.mats.push(sp.material);
        root.add(sp);
        break;
      }
    }
    v.dispose = () => { v.mats.forEach((m) => { m.dispose(); }); };
    return v;
  }

  function updateFx(f: Fx, v: FxView): void {
    const k = f.t / f.life;
    v.root.position.set(wx(f.x), f.h, wz(f.y));
    const fade = Math.max(0, 1 - k);
    v.mats.forEach((m) => { m.opacity = fade; });
    const mesh = v.mesh;
    switch (f.type) {
      case "puff": mesh?.scale.setScalar(f.r * (1 + k)); break;
      case "star": mesh?.scale.setScalar(2.5); break;
      case "pow": mesh?.scale.setScalar(3 + k * 5); break;
      case "flash": mesh?.scale.setScalar(7 + k * 6); break;
      case "boom": {
        const [a, b, c] = v.parts;
        a?.scale.setScalar(f.r * (0.4 + k * 0.8));
        b?.scale.setScalar(f.r * (0.25 + k * 0.6));
        c?.scale.setScalar(Math.max(0.01, f.r * k * 0.4));
        break;
      }
      case "confetti":
        mesh?.rotation.set(f.rot + f.t * 8, f.rot + f.t * 5, 0);
        if (core.state === "won") v.mats.forEach((m) => { m.opacity = 1; });
        break;
      case "text": break;
    }
    if (v.face && mesh) {
      faceMe(mesh);
      mesh.rotateZ(f.t * 6);
    }
  }

  // ---------- The field ----------

  function stripeTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 4; c.height = 2;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#6f7a52"; ctx.fillRect(0, 0, 4, 1);
      ctx.fillStyle = "#77825a"; ctx.fillRect(0, 1, 4, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  const FIELD_LEN = 1600;
  const stripes = stripeTexture();
  stripes.repeat.set(1, FIELD_LEN / 80);
  const field = new THREE.Mesh(new THREE.PlaneGeometry(W + 40, FIELD_LEN), new THREE.MeshLambertMaterial({ map: stripes }));
  field.rotation.x = -Math.PI / 2;
  field.position.set(0, 0, 300 - FIELD_LEN / 2);
  scene.add(field);
  const meadow = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.MeshLambertMaterial({ color: "#5b6146" }));
  meadow.rotation.x = -Math.PI / 2;
  meadow.position.set(0, -0.5, -800);
  scene.add(meadow);

  /** Stones, fence posts with wire and pine trees along the field: at field y = (base % span) + off. */
  interface Scenery { mesh: THREE.Object3D; x: number; base: number; span: number; off: number }
  const scenery: Scenery[] = [];
  for (let i = 0; i < 10; i++) {
    const f = part(scene, "ball", i % 2 ? "#6b675e" : "#4d4a3a", [6, 3, 5], [0, 1, 0]);
    scenery.push({ mesh: f, x: wx((i * 97) % W + 10), base: i * 173, span: H + 40, off: -20 });
  }
  [-1, 1].forEach((side) => {
    for (let i = 0; i < 12; i++) {
      const gr = new THREE.Group();
      part(gr, "box", "#4a3f30", [5, 22, 5], [0, 11, 0]);
      part(gr, "box", "#5c5f60", [1.2, 1.2, 60], [0, 16, 0]);
      part(gr, "box", "#5c5f60", [1.2, 1.2, 60], [0, 8, 0]);
      const post = glue(gr);
      scene.add(post);
      scenery.push({ mesh: post, x: side * (W / 2 + 18), base: i * 60, span: 720, off: -620 });
    }
    for (let i = 0; i < 7; i++) {
      const gr = new THREE.Group();
      const s = 0.8 + ((i * 37) % 10) / 20;
      part(gr, "cyl", "#3d3226", [5 * s, 50 * s, 5 * s], [0, 25 * s, 0]);
      part(gr, "cone", i % 3 ? "#3f4d33" : "#36442c", [26 * s, 70 * s, 26 * s], [0, 75 * s, 0]);
      part(gr, "cone", "#46553a", [20 * s, 50 * s, 20 * s], [0, 105 * s, 0]);
      const tree = glue(gr);
      scene.add(tree);
      scenery.push({ mesh: tree, x: side * (W / 2 + 70 + ((i * 53) % 60)), base: i * 140 + (side > 0 ? 70 : 0), span: 980, off: -900 });
    }
  });
  /** Places the scenery, scrolled toward you by `scroll` field units. */
  function placeScenery(scroll: number): void {
    scenery.forEach((s) => { s.mesh.position.set(s.x, s.mesh.position.y, wz(((s.base + scroll) % s.span) + s.off)); });
  }

  // The sandbag wall: it gets cracks as it gets hurt, and only rubble is left once it breaks.
  // Each look of the wall is built once and glued into one mesh.
  type WallLook = "ok" | "hurt" | "bad" | "gone";
  const wallGroup = new THREE.Group();
  wallGroup.position.z = wz(WALL_Y);
  scene.add(wallGroup);
  const wallLooks = new Map<WallLook, THREE.Mesh>();
  (["ok", "hurt", "bad"] as const).forEach((look) => {
    const gr = new THREE.Group();
    for (let x = 0, i = 0; x < W + 10; x += 34, i++) {
      part(gr, "sphere", "#8c7b5a", [19, 8, 11], [wx(x + 4), 8, 0]);
      const high = part(gr, "sphere", o.wallTop, [19, 8, 11], [wx(x + 21), 21, 0]);
      if (look !== "ok" && i % 3 === 0) { high.material = toon("#6f6249"); high.rotation.z = 0.3; }
      if (look === "bad" && i % 2) { high.position.y = 6; high.position.z = -10; high.rotation.z = -0.4; }
    }
    wallLooks.set(look, glue(gr));
  });
  const rubble = new THREE.Group();
  for (let x = 0; x < W + 10; x += 34) {
    part(rubble, "ball", "#8c7b5a", 7, [wx(x + 6), 3, 4]);
    part(rubble, "ball", "#6f6249", 5, [wx(x + 20), 2, -3]);
  }
  wallLooks.set("gone", glue(rubble));
  wallLooks.forEach((m) => wallGroup.add(m));
  const wallBar = lifeBar(W - 160, 8);
  wallBar.group.position.set(0, 44, 0);
  wallGroup.add(wallBar.group);
  let wallLook = "";

  /** Shows the wall as hurt as it is; gives its health (0..1). */
  function updateWall(): number {
    const health = g.wall / g.wallMax;
    const look: WallLook = g.wall <= 0 ? "gone" : health < 0.35 ? "bad" : health < 0.7 ? "hurt" : "ok";
    if (look !== wallLook) {
      wallLook = look;
      wallLooks.forEach((m, k) => { m.visible = k === look; });
    }
    wallBar.set(health);
    faceMe(wallBar.group);
    return health;
  }

  // Towers from your city (see city/city.ts), standing on the wall with a flag on top.
  const towers = [0, 1, 2, 3].map(() => {
    const tower = new THREE.Group();
    part(tower, "cyl", "#adb5bd", [14, 56, 14], [0, 28, 0]);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      part(tower, "box", "#adb5bd", [6, 8, 6], [Math.cos(a) * 12, 59, Math.sin(a) * 12]);
    }
    part(tower, "box", "#2b2d42", [6, 12, 2], [0, 36, 14]);
    part(tower, "cyl", "#6c757d", [1, 18, 1], [0, 66, 0]);
    part(tower, "box", "#3f5a2c", [11, 7, 1], [6, 71, 0]);
    tower.scale.setScalar(o.towerScale);
    const bar = lifeBar(34, 6);
    bar.group.position.set(0, 92, 0);
    tower.add(bar.group);
    tower.visible = false;
    scene.add(tower);
    return { tower, bar };
  });

  // Each tower has its own life bar: the enemy goes for the towers first.
  function updateTowers(): void {
    towers.forEach((m) => { m.tower.visible = false; });
    city.towerSpots().forEach((s) => {
      const m = towers[s.slot];
      if (!m) return;
      m.tower.visible = true;
      m.tower.position.set(wx(s.x), 0, wz(s.y) - 8);
      m.bar.set(s.hp / s.max);
      faceMe(m.bar.group);
    });
  }

  const shieldMesh = new THREE.Mesh(GEO.shield, glass("#90e0ef", 0.35, { side: THREE.DoubleSide }));
  shieldMesh.scale.set(...o.shieldSize);
  shieldMesh.renderOrder = 6;
  scene.add(shieldMesh);
  shieldMesh.add(new THREE.Mesh(GEO.shield, new THREE.MeshBasicMaterial({ color: "#4d96ff", wireframe: true, transparent: true, opacity: 0.5 })));

  function updateShield(): void {
    shieldMesh.visible = g.shield > 0 && !(g.shield < 2 && Math.floor(time * 8) % 2);
    shieldMesh.position.z = wz(o.shieldY());
  }

  // ---------- Keeping the 3D world in step with the battle ----------

  /** The things drawn for one list of the battle, by the item they draw. */
  class Layer<T extends object, V extends Thing> {
    views = new WeakMap<T, V>();
    shown = new Set<V>();
    private readonly make: (item: T) => V;
    private readonly keep: (v: V) => boolean;
    /** keep: a thing another list took over stays in the scene. */
    constructor(make: (item: T) => V, keep: (v: V) => boolean = () => false) {
      this.make = make;
      this.keep = keep;
    }
    private drop(v: V): void {
      if (this.keep(v)) return;
      scene.remove(v.root);
      v.dispose?.();
    }
    sync(items: readonly T[], update: (item: T, v: V) => void): void {
      const seen = new Set<V>();
      items.forEach((item) => {
        let v = this.views.get(item);
        if (!v) { v = this.make(item); this.views.set(item, v); }
        if (!v.root.parent) scene.add(v.root);
        seen.add(v);
        update(item, v);
      });
      this.shown.forEach((v) => { if (!seen.has(v)) this.drop(v); });
      this.shown = seen;
    }
    clear(): void {
      this.shown.forEach((v) => { this.drop(v); });
      this.shown = new Set();
      this.views = new WeakMap();
    }
  }
  /** Enemy models a knocked-out enemy took over as it falls. */
  const takenOver = new WeakSet<Thing>();

  const enemyLayer = new Layer<Enemy, EnemyView>(makeEnemy, (v) => takenOver.has(v));
  const layers = {
    doors: new Layer<Door, DoorView>(makeDoor),
    enemies: enemyLayer,
    // A knocked-out enemy keeps its model as it falls.
    tumblers: new Layer<Tumbler, EnemyView>((tb): EnemyView => {
      const had = tb.enemy ? enemyLayer.views.get(tb.enemy) : undefined;
      if (!had) return makeEnemy(tb);
      takenOver.add(had);
      return had;
    }),
    bullets: new Layer<Bullet, BulletView>(makeBullet),
    shots: new Layer<EnemyShot, ShotView>(makeShot),
    fx: new Layer<Fx, FxView>(makeFx),
  };

  /** Brings every enemy, box, shot and effect in step with the battle. */
  function syncAll(): void {
    const pairOf = new Map<Door, DoorPair>();
    const doors: Door[] = [];
    g.doors.forEach((p) => { p.list.forEach((d) => { pairOf.set(d, p); doors.push(d); }); });
    // Tumblers first, so a knocked-out enemy's model is taken over before the enemies let it go.
    layers.tumblers.sync(g.tumblers, updateTumbler);
    layers.doors.sync(doors, (d, v) => { const p = pairOf.get(d); if (p) updateDoor(d, v, p); });
    layers.enemies.sync(g.enemies, updateEnemy);
    layers.bullets.sync(g.bullets, updateBullet);
    layers.shots.sync(g.shots, updateShot);
    layers.fx.sync(g.fx, updateFx);
  }

  /** Leaving the view: everything it made for the battle goes, and is made again next time. */
  function forget(): void {
    [layers.doors, layers.enemies, layers.tumblers, layers.bullets, layers.shots, layers.fx].forEach((l: { clear(): void }) => { l.clear(); });
  }

  // ---------- Size and speed ----------

  let fitCamera = (): void => undefined;
  function resize(): void {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h || !renderer) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    fitCamera();
  }
  onResize(stage, () => { if (!canvas.hidden) resize(); });

  /** A little haze only beyond the far end of the field. */
  function hazeBeyondField(): void {
    const far = camera.position.distanceTo(tmp.set(0, 0, wz(-60)));
    fog.near = far;
    fog.far = far * 2.2;
  }

  // If the phone struggles, draw fewer pixels.
  let slow = 0;
  function watchSpeed(ms: number): void {
    if (pixelRatio <= 1) return;
    slow = ms > 26 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 90) {
      pixelRatio = 1;
      renderer?.setPixelRatio(1);
      resize();
    }
  }

  return {
    canvas, renderer, scene, camera, stripes, project,
    makeVehicle, updateSquad, updateWall, updateTowers, updateShield, placeScenery, syncAll, hazeBeyondField,
    wallBar,
    setFit(fn: () => void): void { fitCamera = fn; resize(); },
    read(ms: number): void {
      g = core.g;
      time = core.time;
      watchSpeed(ms);
    },
    get g(): Battle { return g; },
    get time(): number { return time; },
    show(): void { canvas.hidden = false; resize(); },
    hide(): void { canvas.hidden = true; g = core.g; forget(); },
    draw(): void { renderer.render(scene, camera); },
  };
}
