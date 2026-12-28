import { FlatMaterial, Geometry3D, IcosahedronGeometry, Mesh3D, SphereGeometry, type BaseMaterial3D, type Container3D } from "@pixi/3d";
import { SLAM_RADIUS } from "../shared/constants.js";
import {
  ELEMENTS, ELEMENT_RULES, FANS, ICE_RADIUS, JET_HALF, JET_LENGTH, RADIUS, SELF_RADIUS, STEAM_RADIUS, fromCaster, solve, type Placed, type Shape,
} from "../shared/spells.js";
import type { CastEvent, ShotEvent } from "../rooms/MyRoom.js";
import { ELEMENT_COLORS, glow } from "./models.js";
import { SWAMP_Y } from "./scene.js";

const STEAM = 0xf4f1e8;

/** A flat outline on the ground turned into a filled shape. The first point has to see all the others. */
function flat(points: [number, number][]): Geometry3D {
  const indices: number[] = [];
  for (let i = 1; i < points.length - 1; i++) { indices.push(0, i + 1, i); }
  return new Geometry3D({
    positions: new Float32Array(points.flatMap(([x, z]) => [x, 0, z])),
    normals: new Float32Array(points.flatMap(() => [0, 1, 0])),
    indices: new Uint16Array(indices),
  });
}
const arc = (radius: number, from: number, to: number, steps: number): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps).map((a) => [Math.cos(a) * radius, Math.sin(a) * radius]);
const disc = (radius: number) => flat(arc(radius, 0, Math.PI * 2, 40));

const fan = ({ length, half }: { length: number; half: number }) => flat([[0, 0], ...arc(length, -half, half, 16)]);

/** Pointing along +X from the caster, or around the aim point. */
const FOOTPRINTS: Record<Shape | "self", Geometry3D> = {
  ball: disc(RADIUS.ball),
  ring: disc(RADIUS.ring),
  dome: disc(RADIUS.dome),
  mirage: disc(RADIUS.mirage),
  blast: disc(RADIUS.blast),
  self: disc(SELF_RADIUS),
  jet: flat([[0, -JET_HALF], [JET_LENGTH, -JET_HALF], [JET_LENGTH, JET_HALF], [0, JET_HALF]]),
  cone: fan(FANS.cone),
  scythe: fan(FANS.scythe),
};
const SHAPE_COLORS = { blast: 0xffffff, ...Object.fromEntries(ELEMENTS.map((element) => [ELEMENT_RULES[element].shape, ELEMENT_COLORS[element]])) } as Record<Shape, number>;

interface Puff { mesh: Mesh3D; x: number; y: number; z: number; vx: number; vy: number; vz: number; gravity: number; size: number; age: number; life: number; }
interface Fade { mesh: Mesh3D; material: FlatMaterial; alpha: number; age: number; life: number; }

export function createEffects(root: Container3D) {
  const puffs: Puff[] = [];
  const spare: Mesh3D[] = [];
  const fades: Fade[] = [];
  const shots = new Map<number, { mesh: Mesh3D; event: ShotEvent; gone: number; total: number; trail: number }>();
  const zones = new Map<string, { kind: string; x: number; y: number; mesh?: Mesh3D; next: number }>();
  const lump = new IcosahedronGeometry({ radius: 1, detail: 1 });
  const paints = new Map<number, BaseMaterial3D>();
  const paint = (color: number) => {
    if (!paints.has(color)) { paints.set(color, glow(color)); }
    return paints.get(color);
  };
  const between = (a: number, b: number) => a + Math.random() * (b - a);

  function puff(color: number, x: number, y: number, z: number, size: number, life: number, vx = 0, vy = 0, vz = 0, gravity = 0) {
    if (puffs.length > 220) { return; }
    const mesh = spare.pop() ?? new Mesh3D({ geometry: lump, material: paint(color), castShadow: false, receiveShadow: false, parent: root });
    mesh.material = paint(color);
    mesh.visible = true;
    mesh.scale.set(0.01, 0.01, 0.01);
    mesh.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    puffs.push({ mesh, x, y, z, vx, vy, vz, gravity, size, age: 0, life });
  }
  function burst(color: number, x: number, z: number, count: number, speed: number, size: number, y = 0.5) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const out = between(0.4, 1) * speed;
      puff(color, x, y, z, size * between(0.6, 1.2), between(0.35, 0.7), Math.cos(angle) * out, between(1, 4), Math.sin(angle) * out, 9);
    }
  }

  function footprint(shape: Shape | "self", color: number, alpha: number) {
    const material = new FlatMaterial({ baseColor: color, alphaMode: "blend", alpha });
    const mesh = new Mesh3D({ geometry: FOOTPRINTS[shape], material, castShadow: false, receiveShadow: false, renderOrder: 1, parent: root });
    return { mesh, material };
  }
  const put = (mesh: Mesh3D, { shape, self, x, y, cx, cy, angle }: Placed) => {
    const outward = !self && fromCaster(shape);
    mesh.position.set(outward ? x : cx, 0.05, outward ? y : cy);
    mesh.rotation.y = -angle;
  };

  const aim = footprint("self", 0xffffff, 0.3);
  aim.mesh.visible = false;

  return {
    burst,
    puff,
    /** Shows what a click would do. */
    preview(mix: string, placed: Placed | null) {
      aim.mesh.visible = placed !== null;
      if (!placed) { return; }
      aim.mesh.geometry = FOOTPRINTS[placed.self ? "self" : placed.shape];
      aim.material.baseColor = SHAPE_COLORS[placed.shape];
      put(aim.mesh, placed);
    },
    cast(event: CastEvent) {
      const spell = solve(event.mix);
      const { mesh, material } = footprint(event.self ? "self" : event.shape, SHAPE_COLORS[event.shape], 0.7);
      put(mesh, event);
      fades.push({ mesh, material, alpha: 0.7, age: 0, life: 0.45 });
      // blobs of every element in the mix, all over what the spell touched
      const colors = [...event.mix].map((element) => ELEMENT_COLORS[element]);
      const cos = Math.cos(event.angle);
      const sin = Math.sin(event.angle);
      for (let i = 0; i < 24; i++) {
        const color = colors[i % colors.length];
        if (!event.self && fromCaster(event.shape)) {
          const far = between(0.6, event.shape === "jet" ? JET_LENGTH : FANS[event.shape].length);
          const turn = event.shape === "jet" ? 0 : between(-1, 1) * FANS[event.shape].half;
          const along = far * Math.cos(turn);
          const aside = event.shape === "jet" ? between(-1, 1) * JET_HALF : far * Math.sin(turn);
          puff(color, event.x + cos * along * 0.4 - sin * aside * 0.4, between(0.3, 1), event.y + sin * along * 0.4 + cos * aside * 0.4,
            between(0.15, 0.36), between(0.35, 0.6), (cos * along - sin * aside) * 1.7, between(0, 1.5), (sin * along + cos * aside) * 1.7, 2);
        } else {
          const radius = event.self ? SELF_RADIUS : RADIUS[event.shape as keyof typeof RADIUS];
          const angle = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * radius;
          puff(color, event.cx + Math.cos(angle) * far * 0.5, between(0.3, 0.9), event.cy + Math.sin(angle) * far * 0.5,
            between(0.18, 0.42), between(0.35, 0.65), Math.cos(angle) * far * 1.6, between(1, event.shape === "ring" ? 3.5 : 5), Math.sin(angle) * far * 1.6, event.shape === "ring" ? 0 : 8);
        }
      }
      if (spell.shatter) { burst(0xffffff, event.cx, event.cy, 10, 7, 0.16, 1); }
      if (spell.oops) { for (const color of [0x8e44ec, 0xff5fa2, 0xffc933]) { burst(color, event.cx, event.cy, 8, 9, 0.3, 1); } }
    },
    shoot(event: ShotEvent) {
      const mesh = new Mesh3D({ geometry: lump, material: paint(ELEMENT_COLORS.f), castShadow: false, parent: root });
      mesh.scale.set(0.38, 0.38, 0.38);
      shots.set(event.id, { mesh, event, gone: 0, total: Math.hypot(event.tx - event.x, event.ty - event.y), trail: 0 });
    },
    burstShot(id: number) {
      shots.get(id)?.mesh.destroy();
      shots.delete(id);
    },
    slam(x: number, y: number) {
      const { mesh, material } = footprint("blast", 0xff6b2c, 0.6);
      mesh.position.set(x, 0.05, y);
      const scale = SLAM_RADIUS / RADIUS.blast;
      mesh.scale.set(scale, 1, scale);
      fades.push({ mesh, material, alpha: 0.6, age: 0, life: 0.5 });
      for (let i = 0; i < 26; i++) {
        const angle = (i / 26) * Math.PI * 2;
        puff(0xcfa069, x + Math.cos(angle) * 2, 0.2, y + Math.sin(angle) * 2, between(0.3, 0.6), 0.6, Math.cos(angle) * 6, between(1, 4), Math.sin(angle) * 6, 9);
      }
    },
    splash(x: number, y: number) {
      for (let i = 0; i < 14; i++) {
        const angle = (i / 14) * Math.PI * 2;
        puff(i % 2 ? 0x5fb6b0 : 0xb8f3ff, x, SWAMP_Y, y, between(0.18, 0.4), 0.8, Math.cos(angle) * 2.2, between(5, 8), Math.sin(angle) * 2.2, 14);
      }
    },
    addZone(id: string, kind: string, x: number, y: number) {
      let mesh: Mesh3D;
      if (kind === "decoy") { burst(ELEMENT_COLORS.v, x, y, 10, 3, 0.25, 1); }
      if (kind === "ice") {
        mesh = new Mesh3D({ geometry: ICE, material: iceTop, castShadow: false, position: { x, y: 0.03, z: y }, parent: root });
        mesh.rotation.y = Math.random() * 6;
      }
      zones.set(id, { kind, x, y, mesh, next: 0 });
    },
    removeZone(id: string) {
      const zone = zones.get(id);
      if (zone?.kind === "decoy") { burst(ELEMENT_COLORS.v, zone.x, zone.y, 14, 4, 0.3, 1); }
      zone?.mesh?.destroy();
      zones.delete(id);
    },
    update(dt: number) {
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.age += dt;
        if (p.age >= p.life) {
          p.mesh.visible = false;
          spare.push(p.mesh);
          puffs[i] = puffs[puffs.length - 1];
          puffs.pop();
          continue;
        }
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const t = p.age / p.life;
        const size = p.size * Math.min(1, t * 6) * (1 - t * t * t);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.scale.set(size, size, size);
      }
      for (let i = fades.length - 1; i >= 0; i--) {
        const fade = fades[i];
        fade.age += dt;
        fade.material.alpha = fade.alpha * Math.max(0, 1 - fade.age / fade.life);
        if (fade.age >= fade.life) {
          fade.mesh.destroy();
          fade.material.destroy();
          fades.splice(i, 1);
        }
      }
      for (const [id, shot] of shots) {
        shot.gone += 20 * dt; // as fast as the server's
        const { x, y, tx, ty } = shot.event;
        const t = shot.total > 0 ? Math.min(1, shot.gone / shot.total) : 1;
        const [px, pz] = [x + (tx - x) * t, y + (ty - y) * t];
        shot.mesh.position.set(px, 0.9, pz);
        shot.mesh.rotation.y += dt * 12;
        shot.trail -= dt;
        if (shot.trail <= 0) {
          shot.trail = 0.03;
          puff(Math.random() < 0.5 ? 0xffc933 : ELEMENT_COLORS.f, px, 0.9, pz, between(0.15, 0.28), 0.3, 0, 1, 0);
        }
        if (shot.gone > shot.total + 20) { this.burstShot(id); } // its burst got lost with the connection
      }
      for (const zone of zones.values()) {
        zone.next -= dt;
        if (zone.next > 0) { continue; }
        const angle = Math.random() * Math.PI * 2;
        const far = Math.sqrt(Math.random());
        if (zone.kind === "steam") {
          zone.next = 0.045;
          puff(STEAM, zone.x + Math.cos(angle) * far * STEAM_RADIUS * 0.85, 0.3, zone.y + Math.sin(angle) * far * STEAM_RADIUS * 0.85, between(0.35, 0.75), between(0.7, 1.1), 0, between(0.5, 1.2), 0);
        } else if (zone.kind === "decoy") {
          zone.next = 0.1;
          puff(ELEMENT_COLORS.v, zone.x + Math.cos(angle) * 0.7, between(0.1, 1.2), zone.y + Math.sin(angle) * 0.7, between(0.08, 0.16), 0.7, 0, 1.4, 0);
        } else {
          zone.next = 0.25;
          puff(0xffffff, zone.x + Math.cos(angle) * far * ICE_RADIUS, 0.1, zone.y + Math.sin(angle) * far * ICE_RADIUS, 0.09, 0.6, 0, 0.8, 0);
        }
      }
    },
  };
}
export type Effects = ReturnType<typeof createEffects>;

const ICE = new SphereGeometry({ radius: ICE_RADIUS, widthSegments: 11, heightSegments: 8 });
{ // squashed into a puddle here, so its outline keeps its width
  const positions = ICE.positions as Float32Array;
  for (let i = 1; i < positions.length; i += 3) { positions[i] *= 0.03; }
}
const iceTop = glow(0xb8f3ff);
