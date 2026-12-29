import { FlatMaterial, Geometry3D, IcosahedronGeometry, Mesh3D, SphereGeometry, type BaseMaterial3D, type Container3D } from "@pixi/3d";
import { DOCK_END, DOCK_HALF, ISLAND_R, SLAM_RADIUS } from "../shared/constants.js";
import {
  ELEMENTS, ELEMENT_RULES, FANS, ICE_RADIUS, JET_HALF, JET_LENGTH, RADIUS, SELF_RADIUS, STEAM_RADIUS, fromCaster, solve, type Placed, type Shape,
} from "../shared/spells.js";
import type { BoomEvent, CastEvent, ShotEvent, ThreatEvent } from "../rooms/MyRoom.js";
import { ELEMENT_COLORS, glow } from "./models.js";
import { SWAMP_Y } from "./scene.js";

const STEAM = 0xf4f1e8;
const GOO = 0xb6f03c;
const DANGER = 0xff3b2c;
const GOLD = 0xffc933;
/** What each burst looks like: the ground, and the bits that fly. */
const BOOMS: Record<BoomEvent["kind"], { ground: number; bits: number[] }> = {
  popper: { ground: 0xff6b2c, bits: [0xe8413c, GOLD, 0xff6b2c] },
  goo: { ground: GOO, bits: [GOO, 0x7a3a96] },
  shards: { ground: ELEMENT_COLORS.i, bits: [ELEMENT_COLORS.i, 0xffffff] },
  souls: { ground: ELEMENT_COLORS.d, bits: [ELEMENT_COLORS.d, 0xf4f1e8] },
  bang: { ground: ELEMENT_COLORS.v, bits: [ELEMENT_COLORS.v, GOLD, ELEMENT_COLORS.w, ELEMENT_COLORS.l] },
  flames: { ground: 0, bits: [] },
  garden: { ground: 0, bits: [] },
  bonk: { ground: 0, bits: [0xffffff, GOLD] },
  bounce: { ground: 0, bits: [ELEMENT_COLORS.s, 0xffffff] },
};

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
interface Fade {
  mesh: Mesh3D; material: FlatMaterial; alpha: number; age: number; life: number;
  /** How big it is, and how much of that it starts with. */
  size: number; from: number;
}
interface Threat { ring: Mesh3D; fill: Mesh3D; materials: FlatMaterial[]; goo: Mesh3D | null; event: ThreatEvent; from: { x: number; z: number }; age: number; }

/** A chunky star standing on its tip, 1 m from the middle to its points. */
const STAR = (() => {
  const rim = Array.from({ length: 10 }, (_, i) => {
    const angle = Math.PI / 2 + (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.5 : 1;
    return [Math.cos(angle) * r, Math.sin(angle) * r, 0];
  });
  const points = [...rim, [0, 0, 0.35], [0, 0, -0.35]];
  return new Geometry3D({
    positions: new Float32Array(points.flat()),
    normals: new Float32Array(points.flatMap(([x, y, z]) => { const far = Math.hypot(x, y, z); return [x / far, y / far, z / far]; })),
    indices: new Uint16Array(rim.flatMap((_, i) => [i, (i + 1) % 10, 10, (i + 1) % 10, i, 11])),
  });
})();
/** Where the monsters come out: the end of a dock, along +X. */
const LANDING = flat([[ISLAND_R + 0.6, -DOCK_HALF], [DOCK_END, -DOCK_HALF], [DOCK_END, DOCK_HALF], [ISLAND_R + 0.6, DOCK_HALF]]);

export function createEffects(root: Container3D) {
  const puffs: Puff[] = [];
  const spare: Mesh3D[] = [];
  const fades: Fade[] = [];
  const shots = new Map<number, { mesh: Mesh3D; event: ShotEvent; gone: number; total: number; trail: number }>();
  const zones = new Map<string, { kind: string; x: number; y: number; r: number; mesh?: Mesh3D; ground?: ReturnType<typeof footprint>; next: number }>();
  const threats: Threat[] = [];
  const landings = [0, 1, 2, 3].map((dock) => {
    const material = new FlatMaterial({ baseColor: DANGER, alphaMode: "blend", alpha: 0.5 });
    const mesh = new Mesh3D({ geometry: LANDING, material, castShadow: false, receiveShadow: false, renderOrder: 1, position: { x: 0, y: 0.06, z: 0 }, parent: root });
    mesh.rotation.y = (-dock * Math.PI) / 2;
    mesh.visible = false;
    return { mesh, material };
  });
  let time = 0;
  const lump = new IcosahedronGeometry({ radius: 1, detail: 1 });
  const paints = new Map<number, BaseMaterial3D>();
  const paint = (color: number) => {
    if (!paints.has(color)) { paints.set(color, glow(color)); }
    return paints.get(color);
  };
  const between = (a: number, b: number) => a + Math.random() * (b - a);

  function puff(color: number, x: number, y: number, z: number, size: number, life: number, vx = 0, vy = 0, vz = 0, gravity = 0) {
    if (puffs.length > 320) { return; }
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
  /** A flash on the ground that grows as it fades. */
  function flash(shape: Shape | "self", color: number, alpha: number, life: number, size: number, from = 0.45) {
    const made = footprint(shape, color, alpha);
    made.mesh.scale.set(size * from, 1, size * from);
    fades.push({ ...made, alpha, age: 0, life, size, from });
    return made.mesh;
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
      const size = placed.self ? 1 : placed.size;
      aim.mesh.scale.set(size, 1, size);
    },
    cast(event: CastEvent) {
      const spell = solve(event.mix);
      const size = event.self ? 1 : event.size;
      put(flash(event.self ? "self" : event.shape, SHAPE_COLORS[event.shape], 0.75, 0.4, size), event);
      // the big ones flash twice
      if (size > 1) { put(flash(event.shape, 0xffffff, 0.8, 0.18, size, 0.2), event); }
      // blobs of every element in the mix, all over what the spell touched
      const colors = [...event.mix].map((element) => ELEMENT_COLORS[element]);
      const cos = Math.cos(event.angle);
      const sin = Math.sin(event.angle);
      for (let i = 0; i < 24 * size * size; i++) {
        const color = colors[i % colors.length];
        if (!event.self && fromCaster(event.shape)) {
          const far = between(0.6, event.shape === "jet" ? JET_LENGTH : FANS[event.shape].length) * size;
          const turn = event.shape === "jet" ? 0 : between(-1, 1) * FANS[event.shape].half;
          const along = far * Math.cos(turn);
          const aside = event.shape === "jet" ? between(-1, 1) * JET_HALF * size : far * Math.sin(turn);
          puff(color, event.x + cos * along * 0.4 - sin * aside * 0.4, between(0.3, 1), event.y + sin * along * 0.4 + cos * aside * 0.4,
            between(0.15, 0.36) * size, between(0.35, 0.6), (cos * along - sin * aside) * 1.7, between(0, 1.5), (sin * along + cos * aside) * 1.7, 2);
        } else {
          const radius = event.self ? SELF_RADIUS : RADIUS[event.shape as keyof typeof RADIUS] * size;
          const angle = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * radius;
          puff(color, event.cx + Math.cos(angle) * far * 0.5, between(0.3, 0.9), event.cy + Math.sin(angle) * far * 0.5,
            between(0.18, 0.42) * size, between(0.35, 0.65), Math.cos(angle) * far * 1.6, between(1, event.shape === "ring" ? 3.5 : 5), Math.sin(angle) * far * 1.6, event.shape === "ring" ? 0 : 8);
        }
      }
      if (spell.shatter) { burst(0xffffff, event.cx, event.cy, 10, 7, 0.16, 1); }
      if (spell.oops) { for (const color of [0x8e44ec, 0xff5fa2, 0xffc933]) { burst(color, event.cx, event.cy, 8, 9, 0.3, 1); } }
    },
    boom({ kind, x, y, r, hits }: BoomEvent) {
      const { ground, bits } = BOOMS[kind];
      if (bits.length === 0) { return; }
      if (ground) {
        flash("self", ground, 0.75, 0.4, r / SELF_RADIUS).position.set(x, 0.06, y);
        flash("self", 0xffffff, 0.85, 0.15, r / SELF_RADIUS, 0.2).position.set(x, 0.07, y);
      }
      const big = kind === "popper" || kind === "bang";
      for (const color of bits) { burst(color, x, y, Math.ceil((big ? 26 : ground ? 14 : 8) / bits.length), big ? 9 : 6, big ? 0.42 : ground ? 0.28 : 0.16, 0.6); }
      if (kind === "souls") { for (let i = 0; i < 5; i++) { puff(0xf4f1e8, x + between(-0.5, 0.5), 0.5, y + between(-0.5, 0.5), 0.3, 0.9, 0, 3.5, 0); } }
      if (hits.length > 2 && ground) { burst(0xffffff, x, y, 6, 8, 0.2, 1); }
    },
    /** Something is about to land: the circle fills up until it does. */
    threat(event: ThreatEvent, from: { x: number; z: number }) {
      const size = event.r / SELF_RADIUS;
      const ring = footprint("self", DANGER, 0.3);
      const fill = footprint("self", DANGER, 0.4);
      for (const { mesh } of [ring, fill]) { mesh.position.set(event.x, 0.06, event.y); }
      ring.mesh.scale.set(size, 1, size);
      fill.mesh.scale.set(0.01, 1, 0.01);
      const goo = event.kind === "goo" ? new Mesh3D({ geometry: lump, material: paint(GOO), castShadow: true, parent: root }) : null;
      goo?.scale.set(0.35, 0.35, 0.35);
      goo?.position.set(from.x, 1, from.z);
      threats.push({ ring: ring.mesh, fill: fill.mesh, materials: [ring.material, fill.material], goo, event, from: { ...from }, age: 0 });
    },
    /** A bit for each dock that's about to be busy. */
    docks(mask: number) {
      landings.forEach(({ mesh, material }, dock) => {
        mesh.visible = (mask & (1 << dock)) !== 0;
        material.alpha = 0.45 + Math.sin(time * 9) * 0.25;
      });
    },
    shoot(event: ShotEvent) {
      const mesh = new Mesh3D({ geometry: lump, material: paint(ELEMENT_COLORS.f), castShadow: false, parent: root });
      const size = 0.38 * solve(event.mix).size ** 2;
      mesh.scale.set(size, size, size);
      shots.set(event.id, { mesh, event, gone: 0, total: Math.hypot(event.tx - event.x, event.ty - event.y), trail: 0 });
    },
    burstShot(id: number) {
      shots.get(id)?.mesh.destroy();
      shots.delete(id);
    },
    slam(x: number, y: number) {
      flash("blast", 0xff6b2c, 0.6, 0.5, SLAM_RADIUS / RADIUS.blast).position.set(x, 0.05, y);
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
    addZone(id: string, kind: string, x: number, y: number, r: number) {
      let mesh: Mesh3D;
      let ground: ReturnType<typeof footprint>;
      if (kind === "flames" || kind === "garden" || kind === "star") {
        ground = footprint("self", kind === "flames" ? 0xff6b2c : kind === "garden" ? ELEMENT_COLORS.l : GOLD, kind === "flames" ? 0.55 : 0.4);
        ground.mesh.position.set(x, 0.045, y);
        ground.mesh.scale.set(r / SELF_RADIUS, 1, r / SELF_RADIUS);
      }
      if (kind === "star") {
        burst(GOLD, x, y, 12, 4, 0.2, 1);
        mesh = new Mesh3D({ geometry: STAR, material: paint(GOLD), castShadow: true, parent: root });
        mesh.scale.set(0.7, 0.7, 0.7);
      }
      if (kind === "decoy") { burst(ELEMENT_COLORS.v, x, y, 10, 3, 0.25, 1); }
      if (kind === "ice") {
        mesh = new Mesh3D({ geometry: ICE, material: iceTop, castShadow: false, position: { x, y: 0.03, z: y }, parent: root });
        mesh.rotation.y = Math.random() * 6;
      }
      zones.set(id, { kind, x, y, r, mesh, ground, next: 0 });
    },
    removeZone(id: string) {
      const zone = zones.get(id);
      if (zone?.kind === "decoy") { burst(ELEMENT_COLORS.v, zone.x, zone.y, 14, 4, 0.3, 1); }
      if (zone?.kind === "star") { for (const element of ELEMENTS) { burst(ELEMENT_COLORS[element], zone.x, zone.y, 4, 7, 0.25, 1); } }
      zone?.mesh?.destroy();
      zone?.ground?.mesh.destroy();
      zone?.ground?.material.destroy();
      zones.delete(id);
    },
    update(dt: number) {
      time += dt;
      for (let i = threats.length - 1; i >= 0; i--) {
        const threat = threats[i];
        threat.age += dt;
        const { event, from, goo } = threat;
        const t = Math.min(1, threat.age / event.seconds);
        const size = Math.max(0.01, (event.r / SELF_RADIUS) * t);
        threat.fill.scale.set(size, 1, size);
        goo?.position.set(from.x + (event.x - from.x) * t, 1 - t + 12 * t * (1 - t), from.z + (event.y - from.z) * t);
        if (t < 1) { continue; }
        for (const mesh of [threat.ring, threat.fill, goo]) { mesh?.destroy(); }
        for (const material of threat.materials) { material.destroy(); }
        threats.splice(i, 1);
      }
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
        const t = Math.min(1, fade.age / fade.life);
        fade.material.alpha = fade.alpha * (1 - t);
        const size = fade.size * (fade.from + (1 - fade.from) * (1 - (1 - t) ** 4));
        fade.mesh.scale.set(size, 1, size);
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
          const { mix } = shot.event;
          puff(Math.random() < 0.5 ? GOLD : ELEMENT_COLORS[mix[Math.floor(Math.random() * mix.length)]], px, 0.9, pz, between(0.15, 0.28) * solve(mix).size, 0.3, 0, 1, 0);
        }
        if (shot.gone > shot.total + 20) { this.burstShot(id); } // its burst got lost with the connection
      }
      for (const zone of zones.values()) {
        if (zone.kind === "star") {
          zone.mesh.position.set(zone.x, 1.15 + Math.sin(time * 4) * 0.15, zone.y);
          zone.mesh.rotation.y = Math.sin(time * 3) * 0.7;
        }
        zone.next -= dt;
        if (zone.next > 0) { continue; }
        const angle = Math.random() * Math.PI * 2;
        const far = Math.sqrt(Math.random());
        if (zone.kind === "flames") {
          zone.next = 0.05;
          puff([0xff6b2c, GOLD, 0xe8413c][Math.floor(Math.random() * 3)], zone.x + Math.cos(angle) * far * zone.r * 0.9, 0.15, zone.y + Math.sin(angle) * far * zone.r * 0.9,
            between(0.16, 0.34), between(0.35, 0.6), 0, between(1.5, 3), 0);
        } else if (zone.kind === "garden" || zone.kind === "star") {
          zone.next = zone.kind === "star" ? 0.12 : 0.07;
          puff(zone.kind === "star" ? ELEMENT_COLORS[ELEMENTS[Math.floor(Math.random() * ELEMENTS.length)]] : Math.random() < 0.3 ? 0xff5fa2 : ELEMENT_COLORS.l,
            zone.x + Math.cos(angle) * far * zone.r * 0.9, 0.1, zone.y + Math.sin(angle) * far * zone.r * 0.9, between(0.1, 0.18), 0.8, 0, between(1.2, 2.2), 0);
        } else if (zone.kind === "steam") {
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
