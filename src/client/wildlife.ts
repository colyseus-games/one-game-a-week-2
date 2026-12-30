import { IcosahedronGeometry, Mesh3D, Quaternion, type Container3D } from "@pixi/3d";
import { CAULDRON_R, DOCK_HALF, ISLAND_R } from "../shared/constants.js";
import { SCENERY, PROPS } from "../shared/scenery.js";
import type { Effects } from "./effects.js";
import { glow, makeModel, part, shadeless, type ModelName } from "./models.js";
import { SWAMP_Y, type Loose } from "./scene.js";
import { landed } from "./scenery.js";

/** Somebody who walks around, and how wide they are. */
export interface Walker { x: number; z: number; r: number; }
/** The part of the world around the camera where motes and leaves drift. */
const AIR = { x: 28, z: 24 };
const UP = { x: 0, y: 1, z: 0 };
const turned = new Quaternion();
const between = (a: number, b: number) => a + Math.random() * (b - a);
/** Close to `middle`, however far it has drifted. */
const wrap = (value: number, middle: number, size: number) => value - Math.round((value - middle) / size) * size;

interface Plant extends Loose { lift: number; tiltX: number; tiltZ: number; vx: number; vz: number; size: number; glows: boolean; lit: number; phase: number; }
interface Butterfly { node: Container3D; wings: Container3D[]; home: Plant; x: number; y: number; z: number; vx: number; vz: number; phase: number; scared: number; }
interface Froglet { node: Container3D; eyes: Container3D; x: number; z: number; turn: number; wait: number; jump: number; fromX: number; fromZ: number; toX: number; toZ: number; away: number; }

/** Flowers, critters and whatever floats about. Nobody bumps into them, and every player sees their own. */
export function createWildlife(root: Container3D, { plants: greens, floaters }: { plants: Loose[]; floaters: Loose[] }) {
  const free = (x: number, z: number, room: number) =>
    Math.hypot(x, z) > CAULDRON_R + 2 && Math.min(Math.abs(x), Math.abs(z)) > DOCK_HALF + 0.3 && SCENERY.every(([kind, px, pz]) => Math.hypot(px - x, pz - z) > PROPS[kind].r + room);
  const put = (name: ModelName, x: number, y: number, z: number, turn: number, size: number, robe = -1) => {
    const node = shadeless(makeModel(name, root, robe));
    node.position.set(x, y, z);
    node.rotation.y = turn;
    node.scale.set(size, size, size);
    return node;
  };
  const plant = ({ node, x, z, turn }: Loose, glows = false, lift = 0): Plant => ({ node, x, z, turn, lift, glows, tiltX: 0, tiltZ: 0, vx: 0, vz: 0, lit: 0, size: node.scale.x, phase: Math.random() * 6 });
  const plants = greens.map((green) => plant(green));
  const flowers: Plant[] = [];
  // flowers come in patches of one color, and glowcaps hide beside things
  for (let patch = 0; patch < 15; patch++) {
    const angle = between(0, Math.PI * 2);
    const r = 4.5 + Math.sqrt(Math.random()) * (ISLAND_R - 7);
    for (let i = 0; i < 4; i++) {
      const [x, z] = [Math.cos(angle) * r + between(-1, 1), Math.sin(angle) * r + between(-1, 1)];
      if (free(x, z, 0.15)) { flowers.push(plant({ node: put("flower", x, 0, z, between(-0.6, 0.6), between(0.9, 1.35), patch % 4), x, z, turn: between(-0.6, 0.6) })); }
    }
  }
  plants.push(...flowers);
  for (const [i, [kind, px, pz]] of SCENERY.entries()) {
    if (i % 2 || kind === "barrel") { continue; }
    const angle = between(0.2, Math.PI - 0.2); // on the side the camera sees
    const far = PROPS[kind].r + 0.35;
    const [x, z] = [px + Math.cos(angle) * far, pz + Math.sin(angle) * far];
    if (free(x, z, 0.1)) { plants.push(plant({ node: put("glowcap", x, 0, z, between(0, 6), between(0.9, 1.4)), x, z, turn: between(0, 6) }, true)); }
  }
  for (let i = 0; i < 34; i++) {
    const angle = between(0, Math.PI * 2);
    const r = ISLAND_R + between(0.7, 3.4);
    const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
    if (Math.min(Math.abs(x), Math.abs(z)) > DOCK_HALF + 1.6) { put("reed", x, SWAMP_Y, z, between(-0.5, 0.5), between(0.9, 1.4)); }
  }

  const butterflies: Butterfly[] = Array.from({ length: 9 }, (_, i) => {
    const home = flowers[(i * 7) % flowers.length];
    const node = put("butterfly", home.x, 1, home.z, 0, 1, i % 4);
    return { node, wings: [part(node, "HandL"), part(node, "HandR")], home, x: home.x, y: 1, z: home.z, vx: 0, vz: 0, phase: i * 2.3, scared: 0 };
  });
  const spot = () => {
    for (;;) {
      const angle = between(0, Math.PI * 2);
      const r = between(5, ISLAND_R - 1.5);
      const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
      if (free(x, z, 0.4)) { return { x, z }; }
    }
  };
  const froglets: Froglet[] = Array.from({ length: 9 }, () => {
    const at = spot();
    const node = put("froglet", at.x, 0, at.z, 0, 1);
    return { node, eyes: part(node, "Eyes"), ...at, turn: between(0, 6), wait: between(0, 4), jump: 1, fromX: at.x, fromZ: at.z, toX: at.x, toZ: at.z, away: 0 };
  });

  const jumper = put("fish", 0, SWAMP_Y - 3, 0, 0, 1.25);
  const fish = { x: 0, z: 0, angle: 0, age: 0, wait: 2 };

  // motes of magic, and leaves on the wind
  const speck = new IcosahedronGeometry({ radius: 1, detail: 0 });
  const motes = Array.from({ length: 30 }, (_, i) => ({
    mesh: new Mesh3D({ geometry: speck, material: glow([0xfff3a0, 0xffe066, 0x9bffc0, 0xd9a8ff][i % 4], { passes: {} }), castShadow: false, receiveShadow: false, parent: root }),
    x: between(-14, 14), y: between(0.5, 3), z: between(-12, 12), phase: between(0, 6), rate: between(0.6, 1.5), size: between(0.035, 0.07),
  }));
  const leaves = Array.from({ length: 12 }, (_, i) => ({
    mesh: new Mesh3D({ geometry: speck, material: glow([0x7bc950, 0xff9ecb, 0xffd23f][i % 3], { passes: {} }), castShadow: false, receiveShadow: false, parent: root }),
    x: between(-14, 14), y: between(0, 5), z: between(-12, 12), phase: between(0, 6), size: between(0.08, 0.13),
  }));
  let ripple = 0;
  let time = 0;

  return {
    /** Another land, with other things in the way: what would grow through them is gone. */
    settle(solids: readonly { x: number; y: number; r: number }[]) {
      for (const it of plants) { it.node.visible = !solids.some((solid) => Math.hypot(solid.x - it.x, solid.y - it.z) < solid.r + 0.2); }
    },
    /** `x` and `z` are what the camera looks at. */
    update(dt: number, effects: Effects, walkers: readonly Walker[], x: number, z: number) {
      time += dt;
      const gust = 0.5 + 0.5 * Math.sin(time * 1.3);

      for (const it of plants) {
        if (Math.abs(it.x - x) > 18 || Math.abs(it.z - z) > 16) { continue; }
        let [wantX, wantZ, near] = [0, 0, 0];
        for (const walker of walkers) {
          const [dx, dz] = [it.x - walker.x, it.z - walker.z];
          const far = Math.hypot(dx, dz);
          const reach = walker.r + 0.7;
          if (it.glows && far < 4) { near = 1; }
          if (far > reach || far < 0.01) { continue; }
          const push = (1 - far / reach) * 1.5;
          wantX += (dz / far) * push;
          wantZ -= (dx / far) * push;
        }
        for (let left = dt; left > 0; left -= 1 / 60) {
          const step = Math.min(left, 1 / 60);
          it.vx += ((Math.max(-1.1, Math.min(1.1, wantX)) - it.tiltX) * 130 - it.vx * 8) * step;
          it.vz += ((Math.max(-1.1, Math.min(1.1, wantZ)) - it.tiltZ) * 130 - it.vz * 8) * step;
          it.tiltX += it.vx * step;
          it.tiltZ += it.vz * step;
        }
        it.node.quaternion.setFromEuler({ x: it.tiltX, y: 0, z: it.tiltZ }).multiply(turned.setFromAxisAngle(UP, it.turn));
        if (!it.glows) { continue; }
        // they perk up when somebody's around, and let go of a spark
        it.lit += (near - it.lit) * (1 - Math.exp(-5 * dt));
        const size = it.size * (1 + Math.sin(time * 1.6 + it.phase) * 0.07 + it.lit * 0.35);
        it.node.scale.set(size, size * (1 + Math.sin(time * 3.2 + it.phase) * 0.05), size);
        if (Math.random() < dt * (0.25 + it.lit * 1.6)) { effects.puff(0x7fe8ff, it.x + between(-0.2, 0.2), 0.4, it.z + between(-0.2, 0.2), 0.055, 1.3, between(-0.2, 0.2), 0.8, 0); }
      }

      for (const [i, it] of floaters.entries()) {
        it.node.position.set(it.x + Math.sin(time * 0.23 + i) * 0.35, it.node.position.y + Math.cos(time * 1.1 + i * 1.7) * 0.035 * dt, it.z + Math.cos(time * 0.19 + i * 2) * 0.3);
        if (it.turn !== 0) { it.node.rotation.set(Math.sin(time * 1.2 + i) * 0.05, it.turn + Math.sin(time * 0.3 + i) * 0.2, Math.cos(time + i) * 0.05); }
      }
      ripple -= dt;
      if (ripple <= 0) {
        ripple = between(0.5, 1.2);
        const { x: rx, z: rz } = floaters[Math.floor(Math.random() * floaters.length)];
        if (Math.abs(rx - x) < 16 && Math.abs(rz - z) < 14) { effects.ripple(rx, rz, between(0.7, 1.5)); }
      }

      for (const it of butterflies) {
        it.phase += dt;
        const scare = walkers.find((walker) => Math.hypot(walker.x - it.x, walker.z - it.z) < walker.r + 1.1);
        it.scared = scare ? 1 : Math.max(0, it.scared - dt * 0.5);
        if (Math.random() < dt * 0.15) { it.home = flowers[Math.floor(Math.random() * flowers.length)]; }
        const [hx, hz] = [it.home.x + Math.sin(it.phase * 0.9) * 0.9 - it.x, it.home.z + Math.cos(it.phase * 1.3) * 0.9 - it.z];
        const far = Math.max(0.5, Math.hypot(hx, hz));
        const pace = 1.3 + it.scared * 2;
        const [fromX, fromZ] = scare ? [it.x - scare.x, it.z - scare.z] : [hx / far, hz / far];
        it.vx += (fromX * pace + Math.sin(it.phase * 5.1) * 0.9 - it.vx) * Math.min(1, dt * 3);
        it.vz += (fromZ * pace + Math.cos(it.phase * 4.3) * 0.9 - it.vz) * Math.min(1, dt * 3);
        it.x += it.vx * dt;
        it.z += it.vz * dt;
        it.y += (1.1 + Math.sin(it.phase * 2.7) * 0.35 + it.scared * 1.3 - it.y) * Math.min(1, dt * 3);
        const flap = Math.sin(it.phase * (15 + it.scared * 9));
        it.node.position.set(it.x, it.y - flap * 0.06, it.z);
        it.node.rotation.set(-0.25, Math.atan2(it.vx, it.vz), 0);
        it.wings[0].rotation.set(0, 0, 0.25 + flap * 0.95);
        it.wings[1].rotation.set(0, 0, -0.25 - flap * 0.95);
      }

      for (const it of froglets) {
        if (it.away > 0) { // under water, until it finds its way back
          it.away -= dt;
          if (it.away <= 0) { Object.assign(it, spot(), { jump: 1, wait: 1 }); }
          it.node.visible = it.away <= 0;
          continue;
        }
        if (it.jump < 1) {
          it.jump = Math.min(1, it.jump + dt * 3.2);
          const t = it.jump;
          it.x = it.fromX + (it.toX - it.fromX) * t;
          it.z = it.fromZ + (it.toZ - it.fromZ) * t;
          it.node.position.set(it.x, 4 * t * (1 - t) * 0.75, it.z);
          it.node.scale.set(1 - Math.sin(t * Math.PI) * 0.12, 1 + Math.sin(t * Math.PI) * 0.25, 1);
          if (t === 1 && !landed(it.x, it.z)) {
            it.away = between(5, 10);
            effects.splash(it.x, it.z, 0.5);
          }
          continue;
        }
        it.wait -= dt;
        const breath = Math.sin(time * 5 + it.fromX) * 0.05;
        it.node.scale.set(1 + breath, 1 - breath, 1 + breath);
        it.node.position.set(it.x, 0, it.z);
        it.node.rotation.set(0, it.turn, 0);
        it.eyes.scale.y = (time + it.fromZ) % 3.1 < 0.13 ? 0.15 : 1;
        const scare = walkers.find((walker) => Math.hypot(walker.x - it.x, walker.z - it.z) < walker.r + 1.3);
        if (!scare && it.wait > 0) { continue; }
        const angle = scare ? Math.atan2(it.x - scare.x, it.z - scare.z) + between(-0.5, 0.5) : between(0, Math.PI * 2);
        const far = scare ? 1.6 : between(0.5, 1);
        const [toX, toZ] = [it.x + Math.sin(angle) * far, it.z + Math.cos(angle) * far];
        it.wait = between(1.5, 6);
        // nothing but fear makes it jump off the island
        if (!scare && !(landed(toX, toZ) && free(toX, toZ, 0.2) && Math.hypot(toX, toZ) < ISLAND_R - 0.5)) { continue; }
        Object.assign(it, { fromX: it.x, fromZ: it.z, toX, toZ, turn: angle, jump: 0 });
        it.node.rotation.set(0, angle, 0);
      }

      if (fish.wait > 0) {
        fish.wait -= dt;
        if (fish.wait <= 0) {
          // from the water that's closest to the camera
          const angle = Math.atan2(z, x) + between(-0.6, 0.6);
          const r = ISLAND_R + between(2, 5);
          Object.assign(fish, { x: Math.cos(angle) * r, z: Math.sin(angle) * r, angle: between(0, Math.PI * 2), age: 0 });
          effects.splash(fish.x, fish.z, 0.6);
        }
      } else {
        fish.age += dt / 1.1;
        const t = Math.min(1, fish.age);
        const along = (t - 0.5) * 2.2;
        jumper.position.set(fish.x + Math.sin(fish.angle) * along, SWAMP_Y - 0.4 + 4 * t * (1 - t) * 2.5, fish.z + Math.cos(fish.angle) * along);
        jumper.rotation.set((t - 0.5) * 2.4, fish.angle, 0);
        part(jumper, "Tail").rotation.y = Math.sin(time * 28) * 0.6;
        if (t === 1) {
          fish.wait = between(3, 8);
          effects.splash(jumper.position.x, jumper.position.z, 0.6);
          jumper.position.y = SWAMP_Y - 3;
        }
      }

      for (const it of motes) {
        it.phase += dt * it.rate;
        it.x = wrap(it.x + Math.sin(it.phase * 0.7) * 0.4 * dt, x, AIR.x);
        it.z = wrap(it.z + Math.cos(it.phase * 0.5) * 0.4 * dt, z, AIR.z);
        const size = it.size * Math.max(0.01, 0.55 + 0.6 * Math.sin(it.phase * 2.2));
        it.mesh.position.set(it.x, it.y + Math.sin(it.phase) * 0.5, it.z);
        it.mesh.scale.set(size, size, size);
      }
      for (const it of leaves) {
        it.phase += dt;
        it.y -= dt * (0.45 + 0.3 * Math.sin(it.phase * 2.2));
        if (it.y < 0) { it.y += 5.5; }
        it.x = wrap(it.x + (0.5 + gust * 1.5 + Math.sin(it.phase * 2.2) * 0.8) * dt, x, AIR.x);
        it.z = wrap(it.z + Math.sin(it.phase * 1.4) * 0.5 * dt, z, AIR.z);
        const size = it.size * Math.min(1, it.y * 2, (5.5 - it.y) * 2);
        it.mesh.position.set(it.x, it.y, it.z);
        it.mesh.rotation.set(it.phase * 1.9, it.phase, Math.sin(it.phase * 2.2));
        it.mesh.scale.set(size, size * 0.18, size * 0.65);
      }
    },
  };
}
export type Wildlife = ReturnType<typeof createWildlife>;
