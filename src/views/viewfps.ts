// The battle seen through your own eyes from behind the wall. You stand in the middle of your
// army and it shoots wherever your cross-hair points. Turn left and right to see the rest of your
// army beside you. The battle itself is in game/army.ts and the 3D world in views/battle3d.ts;
// this adds your eyes, your weapon, the deck you stand on and the cross-hair.
import * as THREE from "three";
import { ENEMIES, H, shotHeight, SQUAD_Y, W, WALL_Y, weaponOf } from "../game/data";
import { basic, glass, part } from "../three/kit";
import type { Bullet, WeaponKind } from "../types/game";
import type { BattleCore, BattleView } from "../types/view";
import { clamp } from "../utils/math";
import { createBattle3D, DOOR_DEPTH, DOOR_H } from "./battle3d";

type Vec3 = readonly [number, number, number];

// What is behind the wall is squeezed so your army stands right behind the sandbags, and your
// soldiers stand further apart in the picture, so they don't block your view.
const BACK = 0.4;
const SPREAD = 2.2;
const sx = (x: number): number => W / 2 + (x - W / 2) * SPREAD;
const wx = (x: number): number => x - W / 2;
const wz = (y: number): number => (y <= WALL_Y ? y : WALL_Y + (y - WALL_Y) * BACK) - H;
const fieldY = (z: number): number => z + H;

// A streak behind each shot. Gold for bullets, smoke for the big ones.
const TRAIL_MAT = { white: glass("#ffffff", 0.45), gold: glass("#ffd93d", 0.7), smoke: glass("#dee2e6", 0.55) };
const TRAILS: Partial<Record<WeaponKind, keyof typeof TRAIL_MAT>> = {
  stone: "white", axe: "white", arrow: "white", dart: "gold", pellet: "gold", ball: "smoke", shell: "smoke", missile: "smoke", bomb: "smoke",
};

/** Where a shot flies: from the gun (h0) up or down to the height under your cross-hair (h1), over reach. */
interface ShotPath { h0: number; h1: number; reach: number; x0: number; y0: number }

/** Close to the wall, boxes sink half into the ground so they don't hide the enemies behind them. */
function doorSink(p: { y: number; h: number }): number {
  return clamp((p.y + p.h - (WALL_Y - 140)) / 110, 0, 1) * DOOR_H * 0.5;
}

/** What a soldier holds. Each faces away from you (toward -Z). */
function makeHeld(tier: number): THREE.Group {
  const h = new THREE.Group();
  const pistol = (x: number): void => {
    part(h, "box", "#2a2c2e", [4.5, 5, 12], [x, 0, -3]);
    part(h, "box", "#3a3c3e", [4.6, 5.1, 3], [x, 0, -10]);
    part(h, "box", "#3b2f22", [3.5, 7, 3.5], [x, -4, 1]);
  };
  switch (tier) {
    case 0: part(h, "ball", "#77736b", 5); break;
    case 1:
      part(h, "cyl", "#8b5a2b", [1.2, 20, 1.2], [0, 4, 0]);
      part(h, "box", "#77736b", [9, 8, 1.6], [4.5, 11, 0]);
      break;
    case 2: {
      const bow = new THREE.Group();
      part(bow, "arc", "#8b5a2b", 10, [0, 0, 0], [0, Math.PI / 2, -Math.PI / 2]);
      part(bow, "cyl", "#d8d2c4", [0.4, 20, 0.4]);
      h.add(bow);
      h.position.y += 3;
      break;
    }
    case 3: pistol(0); break;
    case 4: pistol(-3.5); pistol(3.5); break;
    case 6:
      for (let i = 0; i < 3; i++) part(h, "cyl", "#2a2c2e", [1.4, 18, 1.4], [Math.cos(i * 2.1) * 2.6, Math.sin(i * 2.1) * 2.6, -8], [Math.PI / 2, 0, 0]);
      part(h, "box", "#3c3f39", [12, 8, 9], [0, -1, 3]);
      break;
    case 8:
      h.position.set(-2, 14, 0);
      part(h, "cyl", "#5a6b3a", [3.6, 18, 3.6], [0, 0, -2], [Math.PI / 2, 0, 0]);
      part(h, "cone", "#3c3f39", [3.6, 6, 3.6], [0, 0, -14], [-Math.PI / 2, 0, 0]);
      part(h, "box", "#3c3f39", [11, 1.2, 4], [0, 0, 6]);
      break;
  }
  return h;
}

// Where the flash comes out of each weapon held in your hand.
const MUZZLES: Partial<Record<number, Vec3>> = { 0: [0, 0, -5], 1: [5, 7, -3], 2: [0, 0, -6], 6: [0, 0, -19], 8: [0, 0, -18] };

const EYE = 44;
const WALL_TOP = 29, MAX_YAW = 1.3;
/** Holding your finger this far to a side turns you. */
const EDGE = 0.82;

export function createViewFPS(core: BattleCore): BattleView | null {
  const { stage, el, input } = core;
  const paths = new WeakMap<Bullet, ShotPath>();

  // Your eyes: the view is 85° wide when the phone is upright and 135° wide when it is on its
  // side (the height follows from the screen's shape). The camera tilts so the top of your wall
  // sits at the bottom of the view, and goes up just high enough to see down to the far end of the field.
  const CAM = { h: EYE, z: wz(WALL_Y) + 22, pitch: 0, wide: 85, wall: -0.78, far: 0.15 };
  // When the camera has to sit higher than a soldier's eyes to keep the wall at the bottom of the
  // view, your army stands on a deck so the soldiers next to you are at your height.
  const DECK = { h: 0, front: 0, group: new THREE.Group() };

  const made = createBattle3D(core, {
    cls: "view-fps", fov: 85, near: 1, wz, knockBody: false, drawHero: false,
    placeUnit(u, s) {
      const g = core.g;
      u.position.set(wx(sx(s.x)), DECK.h, Math.max(wz(s.y), DECK.front + 10) + (g.kick > 0 ? 2 : 0));
      // Turned toward the cross-hair, like you.
      u.rotation.y = Math.atan2(-(g.target.x - s.x), -(g.target.y - s.y)) * 0.8;
    },
    trail(root, b) {
      const g = core.g;
      root.rotation.y = Math.atan2(-b.vx, -b.vy);
      paths.set(b, {
        h0: b.you ? CAM.h - 10 : DECK.h + 20,
        h1: Math.max(shotHeight(b.kind) * 0.5, g.targetH),
        reach: Math.max(60, Math.hypot(g.target.x - b.x, g.target.y - b.y)),
        x0: b.x, y0: b.y,
      });
      const kind = TRAILS[b.kind];
      if (!kind) return null;
      const thick = b.kind === "pellet" ? 2.2 : 3;
      const trail = part(root, "box", TRAIL_MAT[kind], [thick, thick, 46], [0, 0, 30]);
      trail.renderOrder = 4;
      return trail;
    },
    placeBullet(b, v) {
      const p = paths.get(b);
      if (!p) return;
      const k = Math.min(1, Math.hypot(b.x - p.x0, b.y - p.y0) / p.reach);
      // Starts from the soldier who fired it, and meets the others at the cross-hair.
      v.root.position.set(wx(b.x) + (sx(p.x0) - p.x0) * (1 - k), p.h0 + (p.h1 - p.h0) * k, wz(b.y));
      // Your own shots show up once they are out of your hands; the muzzle flash covers the start.
      // No trail right in front of your eyes.
      v.root.visible = !b.you || b.age > 0.05;
      if (v.trail) v.trail.visible = b.age > (b.you ? 0.16 : 0.05);
    },
    doorSink,
    shotEnd: () => (core.g.wall > 0 ? 10 : CAM.h - 6),
    wallTop: "#8c7b5a",
    towerScale: 0.7, // smaller, so they do not hide the field
    shieldSize: [W + 60, 150, 26],
    shieldY: () => WALL_Y - 30,
  });
  if (!made) return null;
  const b = made;
  const { camera, scene, project } = b;
  scene.add(DECK.group);

  // Grey clouds far away, so a tall view has something in the sky.
  for (let i = 0; i < 9; i++) {
    const cloud = new THREE.Group();
    const s = 1 + (i % 3) * 0.4;
    ([[0, 0, 40], [38, -6, 30], [-36, -8, 28], [14, 18, 26]] as const).forEach(([x, y, r]) => {
      part(cloud, "sphere", basic("#b9bfc4"), [r * s, r * s * 0.7, r * s * 0.6], [x * s, y * s, 0]);
    });
    const a = -1.5 + (i / 8) * 3 + Math.sin(i * 7) * 0.12;
    cloud.position.set(Math.sin(a) * 1300, 260 + ((i * 53) % 5) * 70, -Math.cos(a) * 1300 - 200);
    cloud.lookAt(0, cloud.position.y, 0);
    scene.add(cloud);
  }
  b.placeScenery(0); // the field stands still: you are not running

  function buildDeck(): void {
    DECK.group.clear();
    if (DECK.h < 2) return;
    const z0 = DECK.front, z1 = CAM.z + 40, len = z1 - z0, mid = (z0 + z1) / 2;
    part(DECK.group, "box", "#7f5539", [W + 300, DECK.h, len], [0, DECK.h / 2, mid]);
    part(DECK.group, "box", "#c8a27a", [W + 300, 2, len], [0, DECK.h + 1, mid]);
    for (let x = -W / 2 - 150; x < W / 2 + 150; x += 26) part(DECK.group, "box", "#a47148", [2, 2.4, len], [x, DECK.h + 1, mid]);
  }

  // ---------- Your own weapon, in your hands at the bottom of the view ----------

  const view = { yaw: 0, tier: 0, group: new THREE.Group(), gun: new THREE.Group(), flash: new THREE.Group(), tanH: 1, tanV: 1, depth: 30, base: new THREE.Vector3() };
  camera.add(view.group);
  view.group.add(view.gun);
  const MUZZLE = glass("#ffe066", 0.95, { side: THREE.DoubleSide });
  const MUZZLE_CORE = glass("#ffffff", 0.95, { side: THREE.DoubleSide });

  function setViewModel(tier: number): void {
    view.gun.clear();
    view.tier = tier;
    placeViewModel();
    let muzzle: Vec3;
    if (!weaponOf(tier).vehicle) {
      // Your arm in its sleeve (bare in the Stone Age), holding the same weapon as your army.
      const sleeve = tier <= 1 ? "#c08a62" : tier === 2 ? "#3f5a2c" : "#5a6b3a";
      part(view.gun, "cyl", sleeve, [3.6, 22, 3.6], [3, -6, 10], [Math.PI / 2 - 0.35, 0, 0]);
      part(view.gun, "sphere", tier <= 2 ? "#c08a62" : "#3b2f22", 3.8, [0.5, -1.5, -0.5]);
      const held = makeHeld(tier);
      held.position.set(0, tier === 1 ? -6 : 0, 0);
      view.gun.add(held);
      muzzle = MUZZLES[tier] ?? [0, 1, -13];
    } else if (tier === 5 || tier === 7) {
      // Sitting behind the cannon or in the tank turret.
      const tank = tier === 7;
      part(view.gun, "cyl", tank ? "#2a2c2e" : "#343a40", tank ? [3, 34, 3] : [5.5, 26, 5.5], [0, 0, -12], [Math.PI / 2, 0, 0]);
      part(view.gun, "cyl", tank ? "#3c3f39" : "#495057", [tank ? 3.8 : 6.6, 3, tank ? 3.8 : 6.6], [0, 0, -26], [Math.PI / 2, 0, 0]);
      part(view.gun, "sphere", tank ? "#5a6b3a" : "#7f5539", tank ? 10 : 8, [0, -6, 6]);
      muzzle = [0, 0, -29];
    } else if (tier === 9) {
      // A plane on your hand, ready to throw.
      const plane = b.makeVehicle(9).body;
      plane.position.set(0, 0, -4);
      plane.scale.setScalar(0.42);
      view.gun.add(plane);
      part(view.gun, "sphere", "#3b2f22", 4, [0, -3.5, 0]);
      muzzle = [0, 0, -14];
    } else {
      // A remote control: a laser button, or the big mega bomb plunger.
      part(view.gun, "box", tier === 10 ? "#6e7275" : "#4b5a2c", [11, 5, 14], [0, -2, 0]);
      part(view.gun, "sphere", "#ff6b6b", 2.6, [0, 1, -2]);
      if (tier === 10) {
        part(view.gun, "cyl", "#6c757d", [0.6, 12, 0.6], [4, 5, 4]);
        part(view.gun, "sphere", "#00dcff", 1.4, [4, 11, 4]);
      } else {
        part(view.gun, "cyl", "#2b2d42", [1, 8, 1], [0, 3, 3]);
        part(view.gun, "box", "#2b2d42", [9, 1.6, 1.6], [0, 7, 3]);
      }
      part(view.gun, "sphere", "#3b2f22", [7, 4, 7], [0, -5, 2]);
      muzzle = [0, 3, -6];
    }
    const flash = new THREE.Group();
    flash.position.set(...muzzle);
    part(flash, "star", MUZZLE, 6);
    part(flash, "star", MUZZLE_CORE, 3, [0, 0, 0.2]);
    flash.children.forEach((m) => { m.renderOrder = 50; });
    flash.visible = false;
    view.gun.add(flash);
    view.flash = flash;
    view.gun.traverse((m) => { m.frustumCulled = false; });
  }

  // Places your weapon low on the right, the same size on any screen.
  function placeViewModel(): void {
    const d = view.depth;
    // Cannons and tank guns sit in the middle, everything else is in your right hand.
    const middle = view.tier === 5 || view.tier === 7;
    view.base.set((middle ? 0 : 0.38) * view.tanH * d, (middle ? -0.75 : -0.62) * view.tanV * d, -d);
    view.gun.scale.setScalar(0.75 * Math.min(view.tanH, view.tanV));
  }

  const aimPoint = new THREE.Vector3();
  function updateViewModel(): void {
    const { g, time } = b;
    const k = g.kick > 0 ? g.kick / 0.09 : 0;
    view.gun.position.copy(view.base);
    view.gun.position.z += k * 4;
    view.gun.position.y += Math.sin(time * 3) * 0.3;
    // Point it at the cross-hair.
    aimPoint.set(input.aim.x * view.tanH * 300, input.aim.y * view.tanV * 300, -300).sub(view.base);
    view.gun.rotation.set(Math.atan2(aimPoint.y, Math.hypot(aimPoint.x, aimPoint.z)) + k * 0.25, Math.atan2(-aimPoint.x, -aimPoint.z), 0, "YXZ");
    view.flash.visible = g.flash > 0 && core.state === "playing";
    if (view.flash.visible) {
      view.flash.rotation.z = Math.random() * 6;
      view.flash.scale.setScalar(0.8 + Math.random() * 0.7);
    }
  }

  // ---------- Camera: your eyes, just behind the wall ----------

  function aimCamera(yaw: number): void {
    camera.position.set(0, CAM.h, CAM.z);
    camera.rotation.set(CAM.pitch, yaw, 0, "YXZ");
    camera.updateMatrixWorld();
  }

  /** 0 for a phone held upright, 1 for a phone on its side. */
  const landscape = (aspect: number): number => clamp((aspect - 0.8) / (1.5 - 0.8), 0, 1);

  function tiltToWall(): void {
    let lo = -1.3, hi = 1.0;
    for (let i = 0; i < 18; i++) {
      CAM.pitch = (lo + hi) / 2;
      aimCamera(0);
      if (project(W / 2, WALL_TOP, WALL_Y).y > CAM.wall) lo = CAM.pitch; else hi = CAM.pitch;
    }
    CAM.pitch = hi;
    aimCamera(0);
  }

  b.setFit(() => {
    // Upright, the view is tall, so the wall takes a bit more of the bottom.
    const k = landscape(camera.aspect);
    CAM.wide = 85 + (135 - 85) * k;
    CAM.wall = -0.64 - 0.14 * k;
    CAM.far = 0.1 + 0.05 * k;
    view.tanH = Math.tan((CAM.wide / 2) * Math.PI / 180);
    view.tanV = view.tanH / camera.aspect;
    camera.fov = (2 * Math.atan(view.tanV) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    let best = EYE, bestFar = -9;
    for (let h = EYE; h <= 220; h += 4) {
      CAM.h = h;
      tiltToWall();
      const far = project(W / 2, 0, -40).y;
      if (far > bestFar) { bestFar = far; best = h; }
      if (far >= CAM.far) break;
    }
    CAM.h = best;
    tiltToWall();
    // The deck starts just behind the line from your eyes to the top of the wall.
    const deck = Math.max(0, Math.round(CAM.h - EYE));
    const front = Math.max(wz(WALL_Y) + 12, CAM.z - ((CAM.z - wz(WALL_Y)) * (CAM.h - deck)) / (CAM.h - WALL_TOP) + 4);
    if (deck !== DECK.h || front !== DECK.front) { DECK.h = deck; DECK.front = front; buildDeck(); }
    placeViewModel();
    b.hazeBeyondField();
  });

  // ---------- What is under the cross-hair ----------

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const ball = new THREE.Sphere();
  const crate = new THREE.Box3();
  const hitP = new THREE.Vector3();

  interface Target { x: number; y: number; h: number; on: boolean }
  /** The spot on the field your army shoots at, its height, and whether it is an enemy or a box. */
  function pickTarget(): Target {
    const g = b.g;
    ndc.set(input.aim.x, input.aim.y);
    ray.setFromCamera(ndc, camera);
    const r = ray.ray;
    const near = { dist: Infinity, target: null as Target | null };
    const closer = (o: Target): void => {
      const d = hitP.distanceTo(r.origin);
      if (d < near.dist) { near.dist = d; near.target = o; }
    };
    g.enemies.forEach((e) => {
      const T = ENEMIES[e.type];
      ball.center.set(wx(e.x), T.tank ? T.r * 0.6 : T.r * 1.2, wz(e.y));
      ball.radius = T.r * 1.25;
      if (r.intersectSphere(ball, hitP)) closer({ x: e.x, y: e.y, h: ball.center.y, on: true });
    });
    g.doors.forEach((p) => {
      p.list.forEach((d) => {
        if (d.gone || d.broken) return;
        const zf = wz(p.y + p.h);
        crate.min.set(wx(d.x0), 0, zf - DOOR_DEPTH);
        crate.max.set(wx(d.x1), DOOR_H - doorSink(p), zf);
        if (r.intersectBox(crate, hitP)) closer({ x: hitP.x + W / 2, y: p.y + p.h - 4, h: hitP.y, on: true });
      });
    });
    if (near.target) return near.target;
    // The grass under the cross-hair, or far down the field when you aim at the sky or the wall.
    const dx = r.direction.x, dz = r.direction.z, flat = Math.hypot(dx, dz) || 1;
    if (r.direction.y < -0.01) {
      const k = -r.origin.y / r.direction.y;
      const y = fieldY(r.origin.z + dz * k);
      if (y < WALL_Y - 40 && y > -100) return { x: r.origin.x + dx * k + W / 2, y, h: 8, on: false };
    }
    const len = dz < -0.05 * flat ? Math.min(900, (SQUAD_Y + 100) / (-dz / flat)) : 400;
    return { x: W / 2 + (dx / flat) * len, y: SQUAD_Y + (dz / flat) * len, h: 20, on: false };
  }

  // Turn with the buttons or keys, or by holding your finger at a side of the view.
  function turnView(dt: number): void {
    let turn = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (input.held && Math.abs(input.aim.x) > EDGE) turn += Math.sign(input.aim.x) * (Math.abs(input.aim.x) - EDGE) / (1 - EDGE);
    if (input.up || input.down) input.aim.y = clamp(input.aim.y + ((input.up ? 1 : 0) - (input.down ? 1 : 0)) * 1.2 * dt, -0.9, 0.9);
    view.yaw = clamp(view.yaw - turn * 2.4 * dt, -MAX_YAW, MAX_YAW);
  }

  function render(dt: number): void {
    const { g, time } = b;
    const playing = core.state === "playing";
    turnView(dt);
    // While waiting for you to start, the view slowly looks around at your army and the field.
    if (!playing) view.yaw += (Math.sin(time * 0.35) * MAX_YAW * 0.55 - view.yaw) * Math.min(1, dt * 2);
    const sh = g.shake > 0 ? g.shake : 0;
    aimCamera(view.yaw);
    if (sh) {
      camera.rotation.x += (Math.random() - 0.5) * sh * 0.06;
      camera.rotation.y += (Math.random() - 0.5) * sh * 0.06;
      camera.position.y += (Math.random() - 0.5) * sh * 10;
    }
    camera.rotation.x += g.kick * 0.05; // a small kick up with every shot
    camera.updateMatrixWorld();

    if (playing) {
      const tg = pickTarget();
      g.target.x = tg.x;
      g.target.y = tg.y;
      g.targetH = tg.h;
      el.cross.classList.toggle("on", tg.on);
    }
    el.cross.hidden = !playing;
    el.cross.classList.toggle("hit", g.hitMark > 0);
    el.cross.style.left = String(((input.aim.x + 1) / 2) * 100) + "%";
    el.cross.style.top = String(((1 - input.aim.y) / 2) * 100) + "%";

    // The wall's health is on the HUD, not over the wall.
    const health = b.updateWall();
    b.wallBar.group.visible = false;
    el.wallFill.style.width = String(Math.max(0, health * 100)) + "%";
    el.wallGauge.classList.toggle("gone", g.wall <= 0);
    b.updateTowers();
    b.updateShield();
    if (b.updateSquad()) setViewModel(g.tier);
    updateViewModel();
    b.syncAll();
    b.draw();
  }

  return {
    show() { b.show(); },
    hide() {
      b.hide();
      el.cross.hidden = true;
    },
    render(dt, ms) {
      b.read(ms);
      render(dt);
    },
    // The cross-hair starts on the middle of the field, looking straight ahead.
    centreAim() {
      view.yaw = 0;
      aimCamera(0);
      const p = project(W / 2, 30, 200);
      input.aim.x = 0;
      input.aim.y = clamp(p.y, -0.6, 0.6);
    },
    // The cross-hair goes where your finger (or the mouse) is.
    aimAt(e) {
      const rect = stage.getBoundingClientRect();
      input.aim.x = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -0.99, 0.99);
      input.aim.y = clamp(1 - ((e.clientY - rect.top) / rect.height) * 2, -0.95, 0.95);
    },
  };
}
