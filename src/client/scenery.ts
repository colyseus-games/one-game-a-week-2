import { Container3D, IcosahedronGeometry, Matrix4, Mesh3D, Ray, Vector3, type Geometry3D } from "@pixi/3d";
import type { BreakEvent } from "../rooms/MyRoom.js";
import { onLand } from "../shared/movement.js";
import { FALL_SECONDS, PROPS, type PropKind, type Solid } from "../shared/scenery.js";
import type { Effects } from "./effects.js";
import { lumpsOf, makeChest, makeLandmark, sparkOf } from "./landmarks.js";
import { glow, makeModel, part, shadeless, toon, type ModelName } from "./models.js";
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
/** Things that are only pretending to be asleep: about how high their eyes are, and how big. */
const GAZES: Partial<Record<PropKind, [up: number, size: number]>> = {
  rockA: [0.4, 1.1], rockB: [0.4, 1.1], boulder: [0.8, 1.1], stump: [0.45, 0.85], treeA: [2.3, 1.35], treeB: [2.7, 1.35],
};
/** From the camera down to the ground. */
const DOWN = new Vector3(0, -0.819, -0.574);
/** Where the camera sees the surface of a model, if it looks at a point `up` meters over `x` and `z`. */
function surface(model: Container3D, x: number, up: number, z: number): Vector3 | null {
  let best: Vector3 | null = null;
  model.traverse((mesh) => {
    if (!(mesh instanceof Mesh3D)) { return; }
    const world = mesh.getGlobalTransform();
    const ray = new Ray(new Vector3(x - DOWN.x * 9, up - DOWN.y * 9, z - DOWN.z * 9), DOWN.clone()).applyMatrix4(new Matrix4().getInverse(world));
    const far = mesh.geometry.bvh?.raycast(ray) ?? -1;
    if (far < 0) { return; }
    const at = ray.direction.clone().multiplyScalar(far).add(ray.origin).applyMatrix4(world);
    if (!best || at.y > best.y) { best = at; }
  });
  return best;
}
/** How close somebody has to come to wake them. */
const WAKES = 4.5;

interface Gaze { eyes: Container3D; pupils: Container3D; x: number; y: number; open: number; blink: number; }
interface Standing { gaze: Gaze | null; id: string; kind: PropKind; node: Container3D; x: number; z: number; turn: number; hp: number; shake: number; age: number; going: number; }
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
  let time = 0;
  /** The land of the campaign, by its element. */
  let land = "";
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
    /** Which landmarks there are from now on. */
    enter(element: string) { land = element; },
    add(id: string, kind: PropKind, x: number, z: number, r: number, turn: number, hp: number, quick = false) {
      solids.push({ id, x, y: z, r, hole: kind === "hole" });
      const node = new Container3D({ parent: root, position: { x, y: 0, z } });
      node.rotation.y = turn;
      let gaze: Gaze | null = null;
      if (kind === "hole") { makeHole(node, r); } else if (kind === "landmark" || kind === "chest") {
        // their front is toward the camera
        node.rotation.y = turn = kind === "chest" ? 0 : Math.sin(turn) * 0.35;
        if (kind === "chest") { makeChest(node); } else { makeLandmark(node, land); }
      } else {
        const boulder = kind === "boulder";
        const model = makeModel((boulder ? "rockA" : kind) as ModelName, node);
        if (boulder) { model.scale.set(0.5, 1.9, 0.85); }
        if (kind === "hut") { model.scale.set(0.88, 0.88, 0.88); }
        if (GAZES[kind]) {
          // the eyes are toward the camera, however the thing itself is turned
          const [up, size] = GAZES[kind];
          const at = surface(model, x, up, z) ?? { x, y: up, z: z + r * 0.7 };
          const holder = new Container3D({ parent: node });
          holder.rotation.y = -turn;
          const face = shadeless(makeModel("gaze", holder));
          face.position.set(at.x - x, at.y + 0.02, at.z - z + 0.02);
          face.rotation.x = -0.6;
          face.scale.set(size, size, size);
          const [eyes, pupils] = [part(face, "Eyes"), part(face, "Pupils")];
          gaze = { eyes, pupils, x: pupils.position.x, y: pupils.position.y, open: 0, blink: Math.random() * 4 };
        }
      }
      standing.set(id, { gaze, id, kind, node, x, z, turn, hp, shake: 0, age: quick ? 1 : 0, going: 0 });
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
        const colors = kind === "landmark" ? lumpsOf(land) : kind === "chest" ? [0x9a5a34, 0xffc933] : LUMPS[kind];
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
    /** `walkers` are those worth waking up for. */
    update(dt: number, effects: Effects | null, walkers: readonly { x: number; z: number }[] = []) {
      time += dt;
      for (const it of [...standing.values()]) {
        it.age += dt;
        const { gaze } = it;
        let closest: { x: number; z: number } | null = null;
        let far = WAKES;
        if (gaze || it.kind === "chest" || it.kind === "landmark" || it.kind === "barrel" || it.kind === "mushroom") {
          for (const walker of walkers) {
            const distance = Math.hypot(walker.x - it.x, walker.z - it.z);
            if (distance < far) { far = distance; closest = walker; }
          }
        }
        if (gaze) {
          const eager = 1 - Math.exp(-(closest ? 9 : 2) * dt);
          gaze.open += ((closest ? 1 : 0) - gaze.open) * eager;
          gaze.blink -= dt;
          if (gaze.blink < -0.13) { gaze.blink = 1.5 + Math.random() * 4; }
          gaze.eyes.scale.y = Math.max(0.1, gaze.blink < 0 ? 0.1 : gaze.open * (1 + it.shake * 0.4));
          if (closest) {
            const [dx, dz] = [(closest.x - it.x) / Math.max(0.5, far), (closest.z - it.z) / Math.max(0.5, far)];
            gaze.pupils.position.x += (gaze.x + dx * 0.07 - gaze.pupils.position.x) * eager;
            gaze.pupils.position.y += (gaze.y - dz * 0.06 - gaze.pupils.position.y) * eager;
          }
        }
        it.shake = Math.max(0, it.shake - dt * 3);
        if (it.going > 0) { it.going += dt * 3; }
        const grown = Math.min(1, it.age * 4);
        const pop = it.kind === "hole" ? grown : grown * (1 + Math.sin(grown * Math.PI) * 0.3);
        const size = Math.max(0.001, pop * (1 - Math.min(1, it.going)));
        // mushrooms breathe, faster with company, and barrels are nervous
        const breath = it.kind === "mushroom" ? Math.sin(time * (closest ? 7 : 2) + it.x) * (closest ? 0.07 : 0.04) : 0;
        const nerves = (it.kind === "barrel" || it.kind === "chest") && closest && far < 2.5 ? Math.sin(time * 45) * 0.035 : 0;
        it.node.scale.set(size * (1 - breath), size * (1 + breath), size * (1 - breath));
        it.node.rotation.set(Math.sin(it.shake * 26) * it.shake * 0.12 + nerves, it.turn, Math.cos(it.shake * 22) * it.shake * 0.1);
        if (effects && (it.kind === "landmark" || it.kind === "chest") && Math.random() < dt * (closest ? 9 : 3)) {
          effects.puff(it.kind === "chest" ? 0xffc933 : sparkOf(land), it.x + between(-0.6, 0.6), it.kind === "chest" ? 0.9 : between(0.8, 2.2), it.z + between(-0.4, 0.4), between(0.06, 0.13), 1.1, 0, between(0.8, 1.6), 0);
        }
        if (effects && it.kind === "hut" && Math.random() < dt * 2.2) {
          const [cos, sin] = [Math.cos(it.turn), Math.sin(it.turn)];
          effects.puff(0xf4f1e8, it.x + 0.84 * cos - 0.53 * sin, 3.3, it.z - 0.84 * sin - 0.53 * cos, between(0.16, 0.28), 2.2, 0.5, 0.8, 0);
        }
        if (effects && nerves !== 0 && it.kind === "barrel" && Math.random() < dt * 14) { effects.puff(0xffc933, it.x + 0.15, 1.45, it.z, 0.07, 0.35, between(-1, 1), 1.5, between(-1, 1), 4); }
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
