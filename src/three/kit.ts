// The building blocks every Three.js picture of the game shares: the battle in 3D and FPS
// (views/battle3d.ts), the units (three/units3d.ts) and the city map (city/city3d.ts).
// Materials are cached by colour, so a hundred soldiers of one colour share one material.
import * as THREE from "three";
import { newCanvas } from "../utils/canvas2d";
import { clamp } from "../utils/math";

export type Vec3 = readonly [number, number, number];
/** A colour (made into a cached cartoon material) or a material. */
export type Paint = string | THREE.Material;

// ---------- The cartoon look ----------

/** Three tones of light: the flat cartoon look. */
function makeGradient(): THREE.DataTexture {
  const gradient = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}
export const GRADIENT = makeGradient();

/** A function that makes a thing once per key and keeps it. */
export function cached<T>(make: (key: string) => T): (key: string) => T {
  const cache = new Map<string, T>();
  return (key) => {
    let v = cache.get(key);
    if (v === undefined) { v = make(key); cache.set(key, v); }
    return v;
  };
}

/** A cartoon material of a colour. */
export const toon = cached((color) => new THREE.MeshToonMaterial({ color, gradientMap: GRADIENT }));
/** A flat material that ignores the light (glows, sparks). */
export const basic = cached((color) => new THREE.MeshBasicMaterial({ color }));
/** Pure white, for a thing that flashes when it is hit. */
export const FLASH = new THREE.MeshBasicMaterial({ color: 0xffffff });
/** A see-through material that draws on top of the ground (shadows, trails, glows). */
export function glass(color: THREE.ColorRepresentation, opacity: number, extra: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, ...extra });
}
export const SHADOW = glass(0x000000, 0.16);

/** A five-pointed star, flat, 2 wide. */
function starGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const rad = i % 2 ? 0.45 : 1;
    if (i === 0) s.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else s.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
  }
  return new THREE.ShapeGeometry(s);
}

/** The shapes of the battle, centred on their middle, 1 unit big. */
export const GEO = {
  sphere: new THREE.SphereGeometry(1, 16, 12),
  ball: new THREE.SphereGeometry(1, 10, 8),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  cone: new THREE.ConeGeometry(1, 1, 14),
  plane: new THREE.PlaneGeometry(1, 1),
  /** A plane whose left edge is at x = 0, so scaling x grows it to the right (life bars). */
  barPlane: new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0),
  disc: new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2),
  arc: new THREE.TorusGeometry(1, 0.2, 6, 14, Math.PI),
  star: starGeometry(),
  shield: new THREE.CylinderGeometry(1, 1, 1, 24, 1, true, 0, Math.PI).rotateZ(Math.PI / 2),
};
export type GeoName = keyof typeof GEO;

export type PartMaker<K extends string> = (parent: THREE.Object3D, geo: K, paint: Paint, size: number | Vec3, pos?: Vec3, rot?: Vec3) => THREE.Mesh;

/**
 * Makes part(parent, geo, paint, size, pos, rot): a mesh of one of the shapes, with a size, a place
 * and a turn, added to its parent. paint is a colour (made into a material by `material`) or a material.
 */
export function partMaker<K extends string>(geos: Readonly<Record<K, THREE.BufferGeometry>>, material: (color: string) => THREE.Material = toon): PartMaker<K> {
  return (parent, geo, paint, size, pos, rot) => {
    const m = new THREE.Mesh(geos[geo], typeof paint === "string" ? material(paint) : paint);
    if (typeof size === "number") m.scale.setScalar(size); else m.scale.set(size[0], size[1], size[2]);
    if (pos) m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(m);
    return m;
  };
}

export const part = partMaker(GEO);

/** A soft round shadow on the ground under a thing. */
export function blob(parent: THREE.Object3D, rx: number, rz = rx * 0.8, y = 0.6, at: readonly [number, number] = [0, 0]): THREE.Mesh {
  const m = part(parent, "disc", SHADOW, [rx, 1, rz], [at[0], y, at[1]]);
  m.renderOrder = 1;
  return m;
}

// ---------- Life bars: always face you and draw on top ----------

const barMat = (color: string): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
const BAR = { bg: barMat("#2b2d42"), shown: barMat("#fff3b0"), green: barMat("#6bcb77"), yellow: barMat("#ffd93d"), red: barMat("#ff6b6b") };

export interface LifeBar {
  group: THREE.Group;
  /** ratio = the life left (0..1); shown = the lagging pale part, if the bar has one. */
  set(ratio: number, shown?: number): void;
}

/** A life bar w wide and thick high, with a dark edge of pad around it; withShown adds the lagging pale part. */
export function lifeBar(w: number, thick = 7, pad = 5, withShown = true): LifeBar {
  const group = new THREE.Group();
  const bg = part(group, "plane", BAR.bg, [w + pad, thick + pad, 1]);
  const shown = withShown ? part(group, "barPlane", BAR.shown, [w, thick, 1], [-w / 2, 0, 0]) : null;
  const fg = part(group, "barPlane", BAR.green, [w, thick, 1], [-w / 2, 0, 0]);
  bg.renderOrder = 30;
  if (shown) shown.renderOrder = 31;
  fg.renderOrder = 32;
  return {
    group,
    set(ratio, shownRatio = ratio) {
      const r = clamp(ratio, 0, 1), s = clamp(shownRatio, 0, 1);
      fg.visible = r > 0;
      if (r > 0) fg.scale.x = w * r;
      fg.material = r > 0.5 ? BAR.green : r > 0.25 ? BAR.yellow : BAR.red;
      if (shown) {
        shown.visible = s > 0;
        if (s > 0) shown.scale.x = w * s;
      }
    },
  };
}

// ---------- Words and pictures that always face you ----------

export interface TextStyle {
  font: string;
  /** Font size and canvas height, in pixels. */
  size: number;
  height: number;
  /** Width of the dark outline. */
  stroke: number;
  color: string;
}

export interface TextPicture {
  tex: THREE.CanvasTexture;
  /** Width / height. */
  aspect: number;
}

const textCache = new Map<string, TextPicture>();
/** A texture drawn on a 2D canvas, in the right colour space. */
export function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A word with a dark outline, on a see-through texture (kept for next time). */
export function textTexture(text: string, style: TextStyle): TextPicture {
  const key = [text, style.font, style.size, style.color].join("|");
  const had = textCache.get(key);
  if (had) return had;
  const { canvas: c, ctx } = newCanvas(1, 1);
  const font = `bold ${String(style.size)}px ${style.font}`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + style.stroke * 2 + 4;
  c.width = w;
  c.height = style.height;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = style.stroke;
  ctx.strokeStyle = "#2b2d42";
  const y = style.height / 2 + 2;
  ctx.strokeText(text, w / 2, y);
  ctx.fillStyle = style.color;
  ctx.fillText(text, w / 2, y);
  const tex = canvasTexture(c);
  const out = { tex, aspect: w / style.height };
  textCache.set(key, out);
  return out;
}

/** A sprite of a word, height high, drawn on top of everything. */
export function textSprite(text: string, style: TextStyle, height: number): THREE.Sprite {
  const pic = textTexture(text, style);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: pic.tex, depthTest: false, transparent: true }));
  sp.scale.set(height * pic.aspect, height, 1);
  sp.renderOrder = 40;
  return sp;
}

// ---------- Fewer meshes ----------

/**
 * One geometry from many meshes, each keeping its colour (a vertex colour), placed as they are in
 * the world, or relative to `relativeTo`. With keepNormals the meshes' own normals are kept (smooth
 * shapes), else they are worked out again (flat shading).
 */
export function mergeMeshes(parts: readonly THREE.Mesh[], relativeTo: THREE.Object3D | null, keepNormals: boolean): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [];
  const inv = relativeTo ? new THREE.Matrix4().copy(relativeTo.matrixWorld).invert() : new THREE.Matrix4();
  const m4 = new THREE.Matrix4();
  parts.forEach((m) => {
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld));
    const p = geo.getAttribute("position"), n = geo.getAttribute("normal");
    const material = Array.isArray(m.material) ? m.material[0] : m.material;
    const c = material && "color" in material && material.color instanceof THREE.Color ? material.color : new THREE.Color(0xffffff);
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      if (keepNormals) nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    geo.dispose();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  if (keepNormals) g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  else g.computeVertexNormals();
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Every mesh under an object. */
export function meshesOf(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { if (o instanceof THREE.Mesh) out.push(o as THREE.Mesh); });
  return out;
}

const MERGED = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT });

/**
 * A whole group (built at the origin) glued into a single cartoon mesh with painted corners:
 * parts that never move on their own (fence posts, trees, the wall) cost one draw instead of twenty.
 */
export function glue(group: THREE.Object3D): THREE.Mesh {
  group.updateMatrixWorld(true);
  return new THREE.Mesh(mergeMeshes(meshesOf(group), null, true), MERGED);
}

// ---------- The renderer ----------

/** A WebGL renderer on the canvas, or null when the device can't show 3D. */
export function makeRenderer(params: THREE.WebGLRendererParameters): THREE.WebGLRenderer | null {
  try {
    return new THREE.WebGLRenderer(params);
  } catch {
    return null;
  }
}

/** The pixel ratio to start with: sharp, but not more than phones can draw. */
export const startPixelRatio = (): number => Math.min(window.devicePixelRatio || 1, 1.5);

/** Calls fn when the element changes size. */
export function onResize(target: Element, fn: () => void): void {
  new ResizeObserver(fn).observe(target);
}
