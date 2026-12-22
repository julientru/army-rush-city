// The battle in 3D, seen from behind your army. The battle itself is in game/army.ts and the 3D
// world in views/battle3d.ts; this adds the camera, which follows your army, and the rush up the field.
import type * as THREE from "three";
import { H, shotHeight, SQUAD_Y, W, WALL_Y } from "../game/data";
import { glass, part } from "../three/kit";
import type { WeaponKind } from "../types/game";
import type { BattleCore, BattleView } from "../types/view";
import { createBattle3D } from "./battle3d";

// How it feels, not how it plays: the ground rushes by at SCROLL units a second and
// everyone runs TEMPO times faster on the spot. Enemy and shot speeds stay the same.
const SCROLL = 150;
const TEMPO = 1.6;

// A streak behind every small shot, longer for faster ones: [material, thickness].
const TRAIL_WHITE = glass(0xffffff, 0.45);
const TRAIL_SMOKE = glass(0xdee2e6, 0.6);
const TRAILS: Partial<Record<WeaponKind, readonly [THREE.Material, number]>> = {
  stone: [TRAIL_WHITE, 4], axe: [TRAIL_WHITE, 4], arrow: [TRAIL_WHITE, 2], dart: [TRAIL_WHITE, 3],
  pellet: [TRAIL_WHITE, 2.5], ball: [TRAIL_SMOKE, 8], shell: [TRAIL_SMOKE, 6], missile: [TRAIL_SMOKE, 6],
};
const SPEED_LINE = glass(0xffffff, 0.15);

export function createView3D(core: BattleCore): BattleView | null {
  const { stage } = core;
  const wz = (y: number): number => y - H;
  const made = createBattle3D(core, {
    cls: "view-3d", fov: 50, near: 5, wz, tempo: TEMPO, knockBody: true, drawHero: true,
    placeUnit(u, s) { u.position.set(s.x - W / 2, 0, wz(s.y) + ((made?.g.kick ?? 0) > 0 ? 3 : 0)); },
    trail(root, bullet) {
      const trail = TRAILS[bullet.kind];
      if (!trail) return null;
      const m = part(root, "box", trail[0], [trail[1], trail[1], -bullet.vy * 0.07], [0, 0, -bullet.vy * 0.035 + 4]);
      m.renderOrder = 4;
      return m;
    },
    placeBullet(bullet, v) {
      v.root.position.set(bullet.x - W / 2, shotHeight(bullet.kind), wz(bullet.y));
      if (bullet.vx) v.root.rotation.y = Math.atan2(-bullet.vx, -bullet.vy); // tower shots fly at an angle
    },
    doorSink: () => 0,
    shotEnd: () => 10,
    wallTop: "#9a8865",
    towerScale: 1,
    shieldSize: [W + 40, 70, 34],
    shieldY: () => ((made?.g.wall ?? 1) > 0 ? WALL_Y : SQUAD_Y) - 4,
  });
  if (!made) return null;
  const b = made;
  const { camera, scene, project } = b;

  // Speed lines: streaks of wind rushing past along both sides of the field.
  const speedLines: { mesh: THREE.Mesh; base: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const side = i % 2 ? 1 : -1;
    const mesh = part(scene, "box", SPEED_LINE, [2, 2, 60 + (i % 3) * 30], [side * (W / 2 + 6 + ((i * 29) % 50)), 6 + ((i * 17) % 40), 0]);
    mesh.renderOrder = 3;
    speedLines.push({ mesh, base: (i * 157) % 1100 });
  }

  // ---------- Camera: behind your army, looking down the field ----------

  // The camera sits behind your army and tilts down the field. It is placed as low as it can be
  // while your whole army line fits across the screen and the far end of the field reaches the top.
  const CAM = { y: 245, z: 175, pitch: 0.5 };

  function aim(lean: number): void {
    camera.position.set(lean, CAM.y, CAM.z);
    camera.rotation.set(-CAM.pitch, 0, 0);
    camera.updateMatrixWorld();
  }

  // Smallest zoom that still shows the whole width of the field where your army stands.
  function fitWidth(): void {
    let lo = 15, hi = 120;
    for (let i = 0; i < 16; i++) {
      camera.fov = (lo + hi) / 2;
      camera.updateProjectionMatrix();
      if (project(-26, 0, SQUAD_Y + 14).x > -1 && project(W + 26, 0, SQUAD_Y + 14).x < 1) hi = camera.fov; else lo = camera.fov;
    }
    camera.fov = hi;
    camera.updateProjectionMatrix();
  }

  b.setFit(() => {
    // On a wide screen the camera is placed as for a square view, and the extra width just shows
    // more of the country beside the field. On a tall screen your army stands higher, above the
    // ⬅️ ➡️ buttons, which also moves the far end of the field up.
    const aspect = camera.aspect;
    const tall = aspect < 1;
    const farTop = tall ? 0.3 : 0.44;
    const armyBottom = tall ? Math.max(-0.8, -1 + 280 / stage.clientHeight) : -0.8;
    camera.aspect = Math.min(aspect, 1);
    let found = false;
    for (let y = 300; y <= 900 && !found; y += 10) {
      CAM.y = y;
      CAM.z = 60 + y * 0.3;
      // Tilt until your army sits just above the bottom edge.
      let lo = -0.3, hi = 1.5;
      for (let i = 0; i < 16; i++) {
        CAM.pitch = (lo + hi) / 2;
        aim(0);
        fitWidth();
        if (project(W / 2, 0, SQUAD_Y + 30).y < armyBottom) lo = CAM.pitch; else hi = CAM.pitch;
      }
      CAM.pitch = hi;
      aim(0);
      fitWidth();
      found = project(W / 2, 40, -40).y > farTop;
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    b.hazeBeyondField();
  });

  function render(): void {
    const { g, time } = b;
    const lean = (g.squadX - W / 2) * 0.06;
    const sh = g.shake > 0 ? g.shake * 14 : 0;
    aim(lean + (Math.random() - 0.5) * sh + Math.sin(time * 7) * 1.5);
    // Running bounce, and a tiny kick back every time your army fires.
    camera.position.y += (Math.random() - 0.5) * sh + Math.abs(Math.sin(time * 7)) * 2.5;
    camera.position.z += g.kick > 0 ? 2 : 0;

    b.stripes.offset.y = (time * SCROLL) / 80;
    b.placeScenery(time * SCROLL);
    speedLines.forEach((l) => { l.mesh.position.z = wz(((l.base + time * SCROLL * 2.6) % 1100) - 420); });

    const health = b.updateWall();
    b.wallBar.group.visible = health > 0;
    b.updateTowers();
    b.updateShield();
    b.updateSquad();
    b.syncAll();
    b.draw();
  }

  return {
    show() { b.show(); },
    hide() { b.hide(); },
    render(_dt, ms) {
      b.read(ms);
      render();
    },
    // Where your finger is, on the line where your army stands.
    fieldX(e) {
      const rect = stage.getBoundingClientRect();
      const sx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const a = project(0, 0, SQUAD_Y).x;
      const c = project(W, 0, SQUAD_Y).x;
      return ((sx - a) / (c - a)) * W;
    },
  };
}
