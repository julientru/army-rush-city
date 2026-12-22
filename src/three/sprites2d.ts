// The soldiers, tanks and bosses in 2D are the same 3D models as in the 3D view (three/units3d.ts),
// photographed once from the front and above, then drawn as pictures. A few pictures per unit make
// it march; a white one flashes when it is hit; a dark one is knocked out.
// One set of pictures is shared by the battle and the city map, so it is made only once.
import * as THREE from "three";
import type { EnemyKind, EnemyType } from "../types/game";
import { at } from "../utils/assert";
import { newCanvas } from "../utils/canvas2d";
import { makeRenderer } from "./kit";
import { eraOf, UNITS, type UnitView } from "./units3d";

/** A picture of a unit: (x, y) is the spot under its feet, w and h its size, all in field units. */
export interface Sprite {
  img: HTMLCanvasElement;
  w: number;
  h: number;
  x: number;
  y: number;
}

/** Marching frames, a white flash and a knocked-out picture. */
export interface SpriteSeries {
  walk: Sprite[];
  flash: Sprite;
  down: Sprite;
}

export interface Sprites {
  readonly FRAMES: number;
  enemy(type: EnemyType, T: EnemyKind, wave: number): SpriteSeries;
  friend(tier: number, hero: boolean): SpriteSeries;
}

const TILT = 0.55; // seen from the front and a little above, like the 2D field standing up on the screen
const PX = 2;      // pixels per field unit
const FRAMES = 4;

function makeSprites(): Sprites | null {
  const renderer = makeRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  if (!renderer) return null;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe8eef4, 0x4a4436, 1.8));
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
  sun.position.set(-250, 400, 250);
  scene.add(sun);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 2000);
  const DIR = new THREE.Vector3(0, Math.sin(TILT), Math.cos(TILT));
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  const ground = new THREE.Vector3();

  /** One picture of a unit as it is now. */
  function shoot(v: UnitView): Sprite {
    v.root.updateMatrixWorld(true);
    box.setFromObject(v.root);
    camera.position.copy(DIR).multiplyScalar(500);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const inv = camera.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x);
      y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y);
    }
    x0 -= 2; x1 += 2; y0 -= 2; y1 += 2;
    camera.left = x0; camera.right = x1; camera.top = y1; camera.bottom = y0;
    camera.updateProjectionMatrix();
    const w = Math.ceil((x1 - x0) * PX), h = Math.ceil((y1 - y0) * PX);
    renderer?.setSize(w, h, false);
    scene.add(v.root);
    renderer?.render(scene, camera);
    scene.remove(v.root);
    const { canvas: img, ctx } = newCanvas(w, h);
    if (renderer) ctx.drawImage(renderer.domElement, 0, 0);
    ground.set(0, 0, 0).applyMatrix4(inv);
    return { img, w: w / PX, h: h / PX, x: ground.x - x0, y: y1 - ground.y };
  }

  /** Made the first time they are needed. */
  function series(v: UnitView, march: boolean): SpriteSeries {
    const walk: Sprite[] = [];
    for (let f = 0; f < (march ? FRAMES : 1); f++) {
      UNITS.animate(v, { time: (f / FRAMES) * (2 * Math.PI / 9), seed: 0, march, flash: 0, recoil: 0 });
      walk.push(shoot(v));
    }
    UNITS.animate(v, { time: 0, seed: 0, march: false, flash: 1, recoil: 0 });
    const flash = shoot(v);
    UNITS.animate(v, { time: 0, seed: 0, march: false, flash: 0, recoil: 0 });
    UNITS.fall(v, 0.4);
    return { walk, flash, down: shoot(v) };
  }

  const cache = new Map<string, SpriteSeries>();
  const kept = (key: string, make: () => SpriteSeries): SpriteSeries => {
    let s = cache.get(key);
    if (!s) { s = make(); cache.set(key, s); }
    return s;
  };
  return {
    FRAMES,
    enemy: (type, T, wave) => kept(type + ":" + eraOf(wave), () => series(UNITS.enemy(type, T, wave), !T.tank)),
    friend: (tier, hero) => kept("f" + String(tier) + (hero ? "h" : ""), () => series(UNITS.friend(tier, hero), true)),
  };
}

let shared: Sprites | null | undefined;
/** The pictures, or null when the device can't draw 3D (the 2D view then draws simple shapes). */
export function getSprites(): Sprites | null {
  if (shared === undefined) shared = makeSprites();
  return shared;
}

/** The walking picture for this moment: the walk cycle goes round 9 / 2π times a second. */
export function walkFrame(walk: readonly Sprite[], t: number): Sprite {
  return at(walk, Math.floor((t * 9 / (2 * Math.PI)) * walk.length) % walk.length);
}
