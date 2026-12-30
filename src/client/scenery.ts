import { Container3D, IcosahedronGeometry, Mesh3D, Vector3, type Geometry3D } from "@pixi/3d";
import type { BreakEvent } from "../rooms/MyRoom.js";
import { onLand } from "../shared/movement.js";
import { FALL_SECONDS, PROPS, type PropKind, type Solid } from "../shared/scenery.js";
import type { Effects } from "./effects.js";
import { glow, makeModel, part, toon, type ModelName } from "./models.js";
import { fan, SWAMP_Y } from "./scene.js";

/** What's in the way right now. Our own wizard is predicted with it, and everything that falls asks it for holes. */
export const solids: (Solid & { id: string })[] = [];
/** Whether there's ground there, holes included. */
export const landed = (x: number, z: number) => onLand(x, z, solids);

const count = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${name}${i}`);
/** The models made of parts, which fly off one by one. */
const PARTS: Partial<Record<PropKind, string[]>> = {
  barrel: [...count("Stave", 6), "Lid", "BandA", "BandB"],
  pillar: ["Base", "DrumA", "DrumB", "DrumC", "Cap"],
  wall: [...count("Block", 7), "Moss"],
  hut: [...count("Wall", 5), "Door", "Window", "Roof", "Chimney"],
};
/** The others break into lumps of these colors. */
const LUMPS: Partial<Record<PropKind, number[]>> = {
  rockA: [0x8a86a8, 0xb3afcb], rockB: [0x8a86a8, 0xb3afcb], boulder: [0x9a6240, 0xb9743c], stump: [0x9a6240, 0xe0a458], mushroom: [0xff5fa2, 0xf4f1e8],
};
const TREES: PropKind[] = ["treeA", "treeB"];
const LEAVES = [0x4fa653, 0x7bc950];
const WOODEN: PropKind[] = ["treeA", "treeB", "stump", "barrel", "hut", "mushroom"];
export const isWooden = (kind: PropKind) => WOODEN.includes(kind);

interface Bit { node: Container3D; r: number; vx: number; vy: number; vz: number; spin: Vector3; age: number; life: number; size: number; x: number; z: number; turn: number; owner: Container3D | null; }
interface Standing { id: string; kind: PropKind; node: Container3D; x: number; z: number; turn: number; hp: number; shake: number; age: number; going: number; }
interface Falling { tilt: Container3D; whole: Container3D; age: number; x: number; z: number; angle: number; }

const lump = new IcosahedronGeometry({ radius: 1, detail: 0 });
const between = (a: number, b: number) => a + Math.random() * (b - a);

/** Trees, ruins and everything else that stands around, until it doesn't. */
export function createScenery(root: Container3D) {
  const standing = new Map<string, Standing>();
  const bits: Bit[] = [];
  const falling: Falling[] = [];
  /** What stays on the ground until the next run. */
  const leftovers: Container3D[] = [];
  const paints = new Map<number, ReturnType<typeof toon>>();
  const paint = (color: number) => {
    if (!paints.has(color)) { paints.set(color, toon(color)); }
    return paints.get(color);
  };
  let rims: { geometry: Geometry3D; material: any; w: number; y: number; shift: number }[] = null;

  function makeHole(parent: Container3D, r: number) {
    rims ??= [
      { geometry: fan(26, (a) => 1 + 0.07 * Math.sin(a * 7) + 0.05 * Math.sin(a * 11)), material: glow(0x9a6240, { passes: {} }), w: 1.22, y: 0.03, shift: 0 },
      { geometry: fan(26, (a) => 1 + 0.05 * Math.sin(a * 6 + 1)), material: glow(0x4a2a33, { passes: {} }), w: 1.04, y: 0.036, shift: 0 },
      { geometry: fan(26, (a) => 1 + 0.04 * Math.sin(a * 5)), material: glow(0x1d474d, { passes: {} }), w: 0.84, y: 0.042, shift: 0.16 },
    ];
    for (const { geometry, material, w, y, shift } of rims) {
      const mesh = new Mesh3D({ geometry, material, castShadow: false, receiveShadow: false, position: { x: 0, y, z: shift * r }, parent });
      mesh.scale.set(w * r, 1, w * r);
    }
  }

  function throwBit(node: Container3D, r: number, x: number, z: number, turn: number, vx: number, vy: number, vz: number, owner: Container3D | null) {
    // too many at once are only slow
    if (bits.length > 150) { node.visible = false; if (!owner) { node.destroy({ children: true }); } return; }
    bits.push({ node, r, vx, vy, vz, spin: new Vector3(between(-7, 7), between(-4, 4), between(-7, 7)), age: 0, life: between(1.5, 2.6), size: node.scale.x, x, z, turn, owner });
  }

  return {
    add(id: string, kind: PropKind, x: number, z: number, r: number, turn: number, hp: number, quick = false) {
      solids.push({ id, x, y: z, r, hole: kind === "hole" });
      const node = new Container3D({ parent: root, position: { x, y: 0, z } });
      node.rotation.y = turn;
      if (kind === "hole") { makeHole(node, r); } else {
        const boulder = kind === "boulder";
        const model = makeModel((boulder ? "rockA" : kind) as ModelName, node);
        if (boulder) { model.scale.set(0.5, 1.9, 0.85); }
        if (kind === "hut") { model.scale.set(0.88, 0.88, 0.88); }
      }
      standing.set(id, { id, kind, node, x, z, turn, hp, shake: 0, age: quick ? 1 : 0, going: 0 });
    },
    /** It's gone for the simulation. If it broke, `broken` has already taken it away. */
    remove(id: string) {
      const at = solids.findIndex((solid) => solid.id === id);
      if (at >= 0) { solids.splice(at, 1); }
      const it = standing.get(id);
      if (it) { it.going = 0.001; }
    },
    clear() {
      for (const id of [...standing.keys()]) { standing.get(id).node.destroy({ children: true }); }
      standing.clear();
      solids.length = 0;
    },
    /** A new run: what was left of the old one goes. */
    sweep() { for (const node of leftovers.splice(0)) { node.destroy({ children: true }); } },
    broken({ id, kind, x, y: z, turn, angle }: BreakEvent, effects: Effects) {
      const it = standing.get(id);
      if (!it) { return; }
      standing.delete(id);
      const [dx, dz] = [Math.cos(angle), Math.sin(angle)];
      if (TREES.includes(kind)) {
        // it topples the way it was hit: turned toward there, tilted, and turned back
        const whole = new Container3D({ parent: root, position: { x, y: 0.25, z } });
        whole.rotation.y = -angle;
        const tilt = new Container3D({ parent: whole });
        const inner = makeModel(kind as ModelName, tilt);
        inner.rotation.y = turn + angle;
        it.node.destroy({ children: true });
        falling.push({ tilt, whole, age: 0, x, z, angle });
        const stump = makeModel("stump", root);
        stump.position.set(x, 0, z);
        stump.scale.set(0.55, 0.5, 0.55);
        leftovers.push(stump);
        effects.burst(0xe0a458, x, z, 10, 5, 0.16, 0.5);
        return;
      }
      effects.burst(isWooden(kind) ? 0xe0a458 : 0xb3afcb, x, z, 12, 5, 0.2, 0.6);
      const names = PARTS[kind];
      if (!names) {
        const colors = LUMPS[kind];
        const { r } = PROPS[kind];
        for (let i = 0; i < 9; i++) {
          const size = r * between(0.18, 0.42);
          const around = Math.random() * Math.PI * 2;
          const mesh = new Mesh3D({ geometry: lump, material: paint(colors[i % colors.length]), position: { x: x + Math.cos(around) * r * 0.5, y: between(0.2, 0.9), z: z + Math.sin(around) * r * 0.5 }, parent: root });
          mesh.scale.set(size, size, size);
          throwBit(mesh, size * 0.7, 0, 0, 0, dx * 3 + Math.cos(around) * 3, between(3, 7), dz * 3 + Math.sin(around) * 3, null);
        }
        it.node.destroy({ children: true });
        return;
      }
      // from here on every part is on its own, in the space of the prop
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      const [lx, lz] = [dx * cos - dz * sin, dx * sin + dz * cos];
      const inside = it.node.children[0] as Container3D;
      const flat = kind === "pillar" || kind === "wall";
      names.forEach((name) => {
        const node = part(inside as any, name);
        if (!node) { return; }
        const { x: px, y: py, z: pz } = node.position;
        const out = Math.max(0.1, Math.hypot(px, pz));
        // the higher, the further
        const speed = flat ? 0.6 + py * 2.6 : between(2, 4) + py * 1.2;
        const own = flat ? 0.6 : kind === "barrel" ? 7 : 3.5;
        throwBit(node, name === "Roof" ? 0.9 : kind === "pillar" ? 0.4 : 0.22, x, z, turn, lx * speed + (px / out) * own, flat ? between(0.5, 2.5) : between(3, 7) + py, lz * speed + (pz / out) * own, it.node);
      });
      setTimeout(() => it.node.destroy({ children: true }), 4000);
    },
    /** Something hit it, and it still stands. */
    health(id: string, hp: number, effects: Effects) {
      const it = standing.get(id);
      if (!it || it.hp === hp) { return; }
      if (hp < it.hp && it.shake < 0.3) {
        it.shake = 1;
        effects.burst(isWooden(it.kind) ? 0xe0a458 : 0xb3afcb, it.x, it.z, 4, 4, 0.13, 0.8);
        if (TREES.includes(it.kind)) { for (let i = 0; i < 5; i++) { effects.puff(LEAVES[i % 2], it.x + between(-1, 1), between(2.5, 3.8), it.z + between(-1, 1), 0.16, 0.9, between(-1, 1), 0, between(-1, 1), 5); } }
      }
      it.hp = hp;
    },
    update(dt: number, effects: Effects | null) {
      for (const it of [...standing.values()]) {
        it.age += dt;
        it.shake = Math.max(0, it.shake - dt * 3);
        if (it.going > 0) { it.going += dt * 3; }
        const grown = Math.min(1, it.age * 4);
        const pop = it.kind === "hole" ? grown : grown * (1 + Math.sin(grown * Math.PI) * 0.3);
        const size = Math.max(0.001, pop * (1 - Math.min(1, it.going)));
        it.node.scale.set(size, size, size);
        it.node.rotation.set(Math.sin(it.shake * 26) * it.shake * 0.12, it.turn, Math.cos(it.shake * 22) * it.shake * 0.1);
        if (it.going >= 1) {
          it.node.destroy({ children: true });
          standing.delete(it.id);
        }
      }
      for (let i = falling.length - 1; i >= 0; i--) {
        const tree = falling[i];
        tree.age += dt;
        const t = tree.age / FALL_SECONDS;
        const flat = Math.PI / 2 - 0.08;
        const after = tree.age - FALL_SECONDS;
        tree.tilt.rotation.z = -(t < 1 ? flat * t * t : flat - Math.abs(Math.sin(after * 9)) * 0.14 * Math.max(0, 1 - after * 2.2));
        if (t >= 1 && t - dt / FALL_SECONDS < 1 && effects) {
          for (let j = 0; j < 22; j++) {
            const far = between(1.8, 4.2);
            effects.puff(LEAVES[j % 2], tree.x + Math.cos(tree.angle) * far, 0.6, tree.z + Math.sin(tree.angle) * far, between(0.15, 0.34), between(0.6, 1.1), between(-4, 4), between(2, 5), between(-4, 4), 8);
          }
        }
        const left = Math.max(0.001, Math.min(1, (3 - tree.age) * 2));
        tree.whole.scale.set(left, left, left);
        if (tree.age >= 3) {
          tree.whole.destroy({ children: true });
          falling.splice(i, 1);
        }
      }
      for (let i = bits.length - 1; i >= 0; i--) {
        const bit = bits[i];
        const { node, spin } = bit;
        bit.age += dt;
        if (bit.age >= bit.life || node.destroyed) {
          if (!node.destroyed) { if (bit.owner) { node.visible = false; } else { node.destroy({ children: true }); } }
          bits[i] = bits[bits.length - 1];
          bits.pop();
          continue;
        }
        bit.vy -= 18 * dt;
        const p = node.position;
        p.x += bit.vx * dt;
        p.y += bit.vy * dt;
        p.z += bit.vz * dt;
        const [cos, sin] = [Math.cos(bit.turn), Math.sin(bit.turn)];
        const ground = landed(bit.x + p.x * cos + p.z * sin, bit.z - p.x * sin + p.z * cos) ? bit.r : SWAMP_Y - 1;
        if (p.y < ground && p.y > ground - 1) {
          p.y = ground;
          bit.vy = bit.vy < -2 ? bit.vy * -0.42 : 0;
          bit.vx *= 0.7;
          bit.vz *= 0.7;
          spin.multiplyScalar(0.55);
        }
        node.rotation.set(node.rotation.x + spin.x * dt, node.rotation.y + spin.y * dt, node.rotation.z + spin.z * dt);
        const size = bit.size * Math.min(1, (bit.life - bit.age) * 4);
        node.scale.set(size, size, size);
      }
    },
  };
}
export type Scenery = ReturnType<typeof createScenery>;
