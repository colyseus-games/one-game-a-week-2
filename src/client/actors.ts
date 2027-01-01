import { FlatMaterial, IcosahedronGeometry, Mesh3D, Quaternion, type Container3D, type Model3D } from "@pixi/3d";
import type { AllyKind } from "../shared/allies.js";
import { ISLAND_R, MONSTERS, SLAM_RADIUS, type MonsterKind } from "../shared/constants.js";
import { createRig, type Mood } from "./animate.js";
import type { Effects } from "./effects.js";
import { ELEMENT_COLORS, ROBES, glow, makeModel, part, type ModelName } from "./models.js";
import { SWAMP_Y } from "./scene.js";
import { dressUp, robeColors } from "./wardrobe.js";
import { readLook } from "../shared/items.js";
import { landed } from "./scenery.js";
import { lookOf, spellMaterial } from "./shaders.js";

const MODELS: Record<MonsterKind, ModelName> = { bogling: "bogling", shellback: "shellback", popper: "popper", spitter: "spitter", boss: "grumblestump", archmage: "wizard" };
export const HEIGHTS: Record<MonsterKind, number> = { bogling: 1.05, shellback: 1.6, popper: 0.95, spitter: 1.35, boss: 5, archmage: 3 };

const block = new IcosahedronGeometry({ radius: 1, detail: 0 });
const ice = new FlatMaterial({ baseColor: 0xb8f3ff, alphaMode: "blend", alpha: 0.6, passes: { outline: true } });
const bubble = spellMaterial("shell", lookOf("s"), { fade: 0.8 });
const warning = new FlatMaterial({ baseColor: 0xff3b2c, alphaMode: "blend", alpha: 0.35 });
const spot = new IcosahedronGeometry({ radius: 1, detail: 3 });
/** From this push on, a body tumbles head over heels: once for every so many meters. */
const TUMBLES = 3;
const SOMERSAULT = 6;
const scratch = new Quaternion();

/** A hand, a foot or a hat that swings on its own once nothing holds it. */
interface Joint { x: number; z: number; vx: number; vz: number; }
/** A body that has given up: it flies, bounces, and lies where it ends up. */
interface Doll {
  x: number; y: number; z: number; vx: number; vy: number; vz: number;
  /** Which way it went, how far it has rolled that way, and how fast. */
  dirX: number; dirZ: number; roll: number; spin: number;
  age: number; still: number; swam: boolean;
}

/** How long something takes to climb out of the swamp, in seconds. */
const CLIMB = 0.75;

/** Anything that walks: it squashes when it's hit, and hops when it's pushed. How it moves its limbs is in animate.ts. */
function createActor(root: Container3D, name: ModelName, robe: number, height: number, turnSpeed: number, big = 1, look = "") {
  const model = makeModel(name, root, robe, look ? robeColors(readLook(look)) : undefined);
  const shining = look ? dressUp(model, readLook(look)) : null;
  const rig = createRig(model, name, height);
  const [hat, handL, handR, footL, footR] = ["Hat", "HandL", "HandR", "FootL", "FootR"].map((each) => rig.joints.get(each));
  let squash = 0;
  let squashSpeed = 0;
  let hopAge = 0;
  let hopTime = 0;
  let hopHeight = 0;
  /** Meters a second, evened out. */
  let velX = 0;
  let velZ = 0;
  /** Seconds since it began to climb out of the swamp. */
  let climb = CLIMB;
  let watched: { x: number; z: number } | null = null;
  let turn = 0;
  let cast = 0;
  let channeling = false;
  let raised = 0;
  let lastX = NaN;
  let lastZ = NaN;
  let frost: Mesh3D = null;
  let guard: Mesh3D = null;
  let born = 0;
  let snow = 0;
  let hopDirX = 0;
  let hopDirZ = 1;
  let rolls = 0;
  const joints: Joint[] = [1, 2, 3, 4, 5].map(() => ({ x: 0, z: 0, vx: 0, vz: 0 }));
  /** How loose the joints are, from 0 to 1. */
  let loose = 0;
  let doll: Doll = null;
  /** The last thing that hit it: where it was going, and how hard. */
  let blow = { x: 0, z: 0, power: 0 };

  /** Leaned and turned as usual, and rolled `roll` around its middle toward a direction. */
  function pose(x: number, y: number, z: number, leanX: number, leanZ: number, roll: number, dirX: number, dirZ: number) {
    model.quaternion.setFromEuler({ x: leanX, y: turn, z: leanZ });
    if (roll !== 0) { model.quaternion.premultiply(scratch.setFromAxisAngle({ x: dirZ, y: 0, z: -dirX }, roll)); }
    const middle = height * 0.42;
    const out = Math.sin(roll) * middle;
    model.position.set(x - dirX * out, y + middle * (1 - Math.cos(roll)), z - dirZ * out);
  }
  /** Limbs swing after what the body does: `pull` is how hard it's thrown about. */
  function dangle(dt: number, pull: number) {
    joints.forEach((joint, i) => {
      for (let left = dt; left > 0; left -= 1 / 60) {
        const part = Math.min(left, 1 / 60);
        const phase = performance.now() / 90 + i * 2.1;
        joint.vx += (Math.sin(phase) * pull * 90 - joint.x * 55 - joint.vx * 4) * part;
        joint.vz += (Math.cos(phase * 0.8) * pull * 60 - joint.z * 55 - joint.vz * 4) * part;
        joint.x = Math.max(-2.4, Math.min(2.4, joint.x + joint.vx * part));
        joint.z = Math.max(-1.3, Math.min(1.3, joint.z + joint.vz * part));
      }
    });
  }

  return {
    model, rig, height, shining,
    /** `turn` is where it faces: 0 is +Z. */
    x: 0, z: 0, y: 0, speed: 0, turn: 0,
    squash(strength: number) {
      squashSpeed -= strength;
      if (strength > 4) { rig.wince(); }
    },
    /** What it keeps an eye on. */
    watch(at: { x: number; z: number } | null) { watched = at; },
    feel(mood: Mood) { rig.mood = mood; },
    /** It arrives out of the water, over the end of the dock. */
    climb(effects: Effects, x: number, z: number) {
      climb = 0;
      const far = Math.hypot(x, z);
      effects.splash(x * (1 + 1.6 / far), z * (1 + 1.6 / far));
    },
    hop(distance: number) {
      hopAge = 0;
      hopTime = 0.25 + distance * 0.07;
      hopHeight = distance * 0.28;
      rolls = distance >= TUMBLES && height < 3 ? Math.max(1, Math.round(distance / SOMERSAULT)) : 0;
      const far = Math.hypot(blow.x, blow.z);
      if (far > 0) { hopDirX = blow.x / far; hopDirZ = blow.z / far; } else { rolls = 0; }
    },
    /** Something hit it. If it was the last thing, that's where the body goes. */
    struck(x: number, z: number, power: number) { blow = { x, z, power }; },
    /** Lets go of everything. */
    collapse() {
      const far = Math.hypot(blow.x, blow.z) || 1;
      const angle = Math.random() * Math.PI * 2;
      const [dirX, dirZ] = blow.power > 0 ? [blow.x / far, blow.z / far] : [Math.cos(angle), Math.sin(angle)];
      // big ones only tip over
      const power = Math.min(11, 2.5 + blow.power) * (height > 3 ? 0.25 : 1);
      doll = { x: this.x, y: model.position.y, z: this.z, vx: dirX * power, vy: height > 3 ? 1 : 3 + power * 0.55, vz: dirZ * power, dirX, dirZ, roll: 0.01, spin: height > 3 ? 1.1 : 4 + power * 0.9, age: 0, still: 0, swam: false };
      for (const joint of joints) { joint.vx = (Math.random() - 0.5) * 30; joint.vz = (Math.random() - 0.5) * 22; }
      frost?.destroy();
      guard?.destroy();
      frost = guard = null;
      model.visible = true;
      rig.limp();
    },
    recover() {
      doll = null;
      blow = { x: 0, z: 0, power: 0 };
      hopAge = hopTime = 0;
      born = 0;
      // back out of the cauldron
      this.leap(0.55, 2.4);
      lastX = lastZ = NaN;
      for (const joint of joints) { joint.x = joint.z = joint.vx = joint.vz = 0; }
    },
    /** One step of a body that has collapsed. Returns false once it has been still for `rest` seconds, or is under water. */
    flop(dt: number, rest: number, effects: Effects): boolean {
      const d = doll;
      d.age += dt;
      const flat = Math.PI / 2;
      for (let left = dt; left > 0; left -= 1 / 60) {
        const part = Math.min(left, 1 / 60);
        d.vy -= 17 * part;
        d.x += d.vx * part;
        d.y += d.vy * part;
        d.z += d.vz * part;
        d.roll += d.spin * part;
        // lying down, it's only half as thick as it was wide
        const ground = -height * 0.22 * Math.abs(Math.sin(d.roll));
        if (d.y > ground || !landed(d.x, d.z) || d.y < ground - 0.8) { continue; }
        d.y = ground;
        if (d.vy < -2.2) {
          effects.burst(0xcfa069, d.x, d.z, height > 3 ? 24 : 5, height > 3 ? 6 : 2.5, height > 3 ? 0.45 : 0.16, 0.15);
          squashSpeed -= Math.min(8, -d.vy);
          for (const joint of joints) { joint.vx += (Math.random() - 0.5) * 18; joint.vz += (Math.random() - 0.5) * 14; }
          d.vy *= -0.38;
        } else { d.vy = 0; }
        d.vx *= 1 - 5 * part;
        d.vz *= 1 - 5 * part;
        // it settles on its front or on its back, whichever is nearer
        const lying = (Math.round((d.roll - flat) / Math.PI) * Math.PI) + flat;
        const slow = Math.hypot(d.vx, d.vz);
        if (slow < 4) { d.spin += ((lying - d.roll) * 50 - d.spin * 9) * part; } else { d.spin += (slow * 1.6 - d.spin) * 4 * part; }
        d.still = slow < 0.6 && Math.abs(lying - d.roll) < 0.15 ? d.still + part : 0;
      }
      for (let left = dt; left > 0; left -= 1 / 60) {
        const part = Math.min(left, 1 / 60);
        squashSpeed += (-squash * 260 - squashSpeed * 14) * part;
        squash = Math.max(-0.5, Math.min(0.5, squash + squashSpeed * part));
      }
      this.x = d.x;
      this.z = d.z;
      pose(d.x, d.y, d.z, 0, 0, d.roll, d.dirX, d.dirZ);
      model.scale.set((1 - squash * 0.6) * big, (1 + squash) * big, (1 - squash * 0.6) * big);
      loose = 1;
      dangle(dt, Math.min(1, Math.hypot(d.vx, d.vy, d.vz) / 9));
      [handL, handR, footL, footR].forEach((each, i) => each?.node.rotation.set(joints[i].x - (i < 2 ? 0.9 : 0), 0, joints[i].z));
      rig.dangling.forEach(({ joint, max }, i) => joint.node.rotation.set(joints[i % 5].x * max * 0.6, 0, joints[(i + 2) % 5].z * max));
      if (hat) { hat.node.position.y = hat.y + Math.min(1, d.age * 3) * height * 0.06; }
      if (d.y < SWAMP_Y && !d.swam) {
        d.swam = true;
        effects.splash(d.x, d.z);
      }
      model.visible = d.y > SWAMP_Y - height;
      return model.visible && d.still < rest;
    },
    /** One long jump, `up` meters high. */
    leap(seconds: number, up: number) {
      rolls = 0;
      hopAge = 0;
      hopTime = seconds;
      hopHeight = up;
    },
    /** A quick jab with both hands. */
    jab() { cast = 1; },
    /** Holds both hands up, for as long as a spell is on its way. */
    channel(on: boolean) { channeling = on; },
    update(dt: number, x: number, z: number, facing: number | null, windup: number, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects) {
      const [moveX, moveZ] = Number.isNaN(lastX) ? [0, 0] : [x - lastX, z - lastZ];
      const moved = Math.hypot(moveX, moveZ);
      if (facing === null && moved > 0.003) { facing = Math.atan2(z - lastZ, x - lastX); }
      this.speed = dt > 0 ? moved / dt : 0;
      lastX = x;
      lastZ = z;
      born = Math.min(1, born + dt * 3.2);
      this.x = x;
      this.z = z;
      const even = 1 - Math.exp(-18 * dt);
      if (dt > 0 && moved < 1.5) {
        velX += (moveX / dt - velX) * even;
        velZ += (moveZ / dt - velZ) * even;
      }
      const turned = turn;
      if (facing !== null && !frozen) {
        // models face +Z, and the simulation's angles start at +X
        const wanted = Math.PI / 2 - facing;
        turn += Math.atan2(Math.sin(wanted - turn), Math.cos(wanted - turn)) * (1 - Math.exp(-turnSpeed * dt));
      }

      this.turn = turn;
      hopAge = Math.min(hopTime, hopAge + dt);
      const t = hopTime > 0 ? hopAge / hopTime : 1;
      const hop = 4 * t * (1 - t) * hopHeight;
      const airborne = t < 1;
      for (let left = dt; left > 0; left -= 1 / 60) { // a spring blows up in big steps
        const part = Math.min(left, 1 / 60);
        squashSpeed += (-squash * 260 - squashSpeed * 14) * part;
        squash = Math.max(-0.5, Math.min(0.5, squash + squashSpeed * part));
      }

      const tumbling = airborne && rolls > 0;
      cast = Math.max(0, cast - dt * 3.4);
      raised += ((channeling ? 1 : 0) - raised) * (1 - Math.exp(-28 * dt));
      const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
      const far = watched ? Math.hypot(watched.x - x, watched.z - z) : 0;
      const { up, stretch } = rig.update(dt, {
        ahead: velX * sin + velZ * cos, aside: velX * cos - velZ * sin, turning: dt > 0 ? (turn - turned) / dt : 0,
        // it's quick to begin with, so that the hit shows when it lands
        windup, hit: cast ** 1.6, raised: tumbling ? 0 : raised, flying: airborne && !tumbling ? Math.sin(t * Math.PI) : 0, frozen, tumbling,
        look: watched && far > 0.3 && far < 14 ? Math.atan2(((watched.x - x) * cos - (watched.z - z) * sin) / far, ((watched.x - x) * sin + (watched.z - z) * cos) / far) : null,
      });
      const flat = squash + stretch;
      const back = born - 1;
      const pop = big * Math.max(0.01, 1 + 2.7 * back ** 3 + 1.7 * back ** 2); // a little past its size, and back
      model.scale.set((1 - flat * 0.6) * pop, (1 + flat) * pop, (1 - flat * 0.6) * pop);
      let [px, py, pz] = [x, hop + up + this.y, z];
      if (climb < CLIMB) {
        climb = Math.min(CLIMB, climb + dt);
        const c = climb / CLIMB;
        const out = 1 + ((1 - c) * 1.6) / Math.max(1, Math.hypot(x, z));
        [px, pz] = [x * out, z * out];
        py += (SWAMP_Y - height * 0.6) * (1 - c) ** 2 + 4 * c * (1 - c) * (1.6 + height * 0.3);
        if (climb === CLIMB) { squashSpeed -= 5; }
      }
      pose(px, py, pz, airborne && !tumbling ? Math.sin(t * Math.PI) * -0.35 : 0, 0, tumbling ? rolls * Math.PI * 2 * t * (2 - t) : 0, hopDirX, hopDirZ);
      loose += ((tumbling ? 1 : 0) - loose) * (1 - Math.exp(-(tumbling ? 20 : 5) * dt));
      if (loose > 0.01) {
        dangle(dt, tumbling ? 1 : 0);
        [handL, handR, footL, footR].forEach((each, i) => {
          if (!each) { return; }
          const { x, y, z } = each.node.rotation;
          each.node.rotation.set(x + (joints[i].x - (i < 2 ? 0.8 : 0)) * loose, y, z + joints[i].z * loose);
        });
      }

      if (frozen && !frost) { frost = new Mesh3D({ geometry: block, material: ice, castShadow: false, parent: root }); }
      if (!frozen && frost) {
        frost.destroy();
        frost = null;
        effects.burst(ELEMENT_COLORS.i, x, z, 8, 3, 0.16, height / 2);
      }
      if (frost) {
        const wide = height * (height > 3 ? 0.55 : 0.62);
        frost.position.set(x, hop + height * 0.45, z);
        frost.scale.set(wide, height * 0.68, wide);
      }
      if (shielded && !guard) { guard = new Mesh3D({ geometry: spot, material: bubble, castShadow: false, receiveShadow: false, renderOrder: 2, parent: root }); }
      if (!shielded && guard) {
        guard.destroy();
        guard = null;
        effects.burst(ELEMENT_COLORS.s, x, z, 8, 4, 0.14, height / 2);
      }
      if (guard) {
        const size = height * (height > 3 ? 0.6 : 0.68) * (1 + Math.sin(performance.now() / 200) * 0.02);
        guard.position.set(x, hop + height * 0.5, z);
        guard.scale.set(size, size, size);
      }
      snow -= dt;
      if (slowed && snow <= 0) {
        snow = 0.12;
        effects.puff(ELEMENT_COLORS.i, x + (Math.random() - 0.5) * height * 0.8, 0.2, z + (Math.random() - 0.5) * height * 0.8, 0.12, 0.5, 0, 1, 0);
      }
    },
    destroy() {
      frost?.destroy();
      guard?.destroy();
      model.destroy({ children: true });
    },
  };
}

const sparkles = new Map<number, FlatMaterial>();
function sparkle(color: number) {
  if (!sparkles.has(color)) { sparkles.set(color, glow(color)); }
  return sparkles.get(color);
}

/** `look` is what they wear, as in the state. Without it, `robe` is the color of everything. */
export function createWizard(root: Container3D, robe: number, look = "") {
  const actor = createActor(root, "wizard", robe, 1.8, 18, 1, look);
  let out = false;
  const staff: Mesh3D[] = actor.shining ?? [];
  if (!actor.shining) { actor.rig.joints.get("Tip").node.traverse((node) => { if (node instanceof Mesh3D) { staff.push(node); } }); }
  let held = "";

  return Object.assign(actor, {
    /** The staff shines in the colors of the elements they're holding. */
    hold(mix: string, dt: number, effects: Effects) {
      if (mix !== held) {
        held = mix;
        for (const mesh of staff) { mesh.material = sparkle(mix ? ELEMENT_COLORS[mix.at(-1)] : 0xf4f1e8); }
      }
      if (!mix || out || Math.random() > dt * 7 * mix.length) { return; }
      const { x, y, z } = staff[0].getGlobalPosition();
      effects.puff(ELEMENT_COLORS[mix[Math.floor(Math.random() * mix.length)]], x, y, z, 0.05 + mix.length * 0.02, 0.6, (Math.random() - 0.5) * 0.8, 0.9, (Math.random() - 0.5) * 0.8);
    },
    updateWizard(dt: number, x: number, z: number, aim: number, alive: boolean, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects) {
      if (!alive) {
        if (!out) {
          out = true;
          if (landed(actor.x, actor.z)) { effects.burst(0xf4f1e8, actor.x, actor.z, 8, 3, 0.25); }
          actor.collapse();
        }
        actor.flop(dt, Infinity, effects);
        return;
      }
      if (out) {
        out = false;
        actor.recover();
        effects.burst(0xf4f1e8, x, z, 12, 3, 0.35);
      }
      actor.model.visible = true;
      actor.update(dt, x, z, aim, 0, frozen, slowed, shielded, effects);
    },
  });
}

const FRIENDS: Record<AllyKind, { model: ModelName; height: number }> = {
  bones: { model: "bones", height: 1.25 }, toad: { model: "toad", height: 1.7 }, chicken: { model: "chicken", height: 1.1 },
  snowmen: { model: "snowman", height: 1.8 }, clones: { model: "wizard", height: 1.8 }, golem: { model: "golem", height: 2.3 },
};
/** Someone a grand spell called for. */
export function createFriend(root: Container3D, kind: AllyKind, robe: number, look = "") {
  const { model, height } = FRIENDS[kind];
  const actor = createActor(root, model, robe, height, 10, 1, kind === "clones" ? look : "");
  const [wingL, wingR, tail] = ["HandL", "HandR", "Tail"].map((each) => actor.rig.joints.get(each)?.node);
  let facing: number | null = null;
  let staring = 0;
  let age = Math.random();
  let gone = false;
  let jump = 0;

  return Object.assign(actor, {
    kind,
    /** Looks at what it's about to hit. */
    lookAt(x: number, z: number) {
      facing = Math.atan2(z - actor.z, x - actor.x);
      staring = 0.7;
    },
    vanish(effects: Effects) {
      gone = true;
      if (kind === "chicken" || kind === "clones") { effects.burst(kind === "chicken" ? 0xff6b2c : 0xff8ae2, actor.x, actor.z, 14, 4, 0.28, actor.y + 0.8); }
      if (kind !== "clones") { actor.collapse(); }
    },
    /** Returns false when there's nothing left to draw. */
    updateFriend(dt: number, x: number, z: number, effects: Effects): boolean {
      if (gone) { return kind !== "clones" && actor.flop(dt, 0.5, effects); }
      age += dt;
      staring -= dt;
      if (kind === "chicken") {
        actor.y = 2.1 + Math.sin(age * 5) * 0.2;
        if (Math.random() < dt * 25) { effects.puff(Math.random() < 0.5 ? 0xffc933 : 0xff6b2c, x + (Math.random() - 0.5) * 0.5, actor.y + 0.5, z + (Math.random() - 0.5) * 0.5, 0.2, 0.45, 0, 1, 0); }
      }
      // a toad doesn't walk
      jump -= dt;
      if (kind === "toad" && actor.speed > 1 && jump <= 0) { jump = 0.5; actor.leap(0.42, 0.9); actor.squash(4); }
      actor.update(dt, x, z, staring > 0 ? facing : null, 0, false, false, false, effects);
      if (kind === "chicken") {
        const flap = Math.sin(age * 26) * 0.7;
        wingL.rotation.set(0, 0, flap);
        wingR.rotation.set(0, 0, -flap);
        tail.scale.set(1, 1 + Math.sin(age * 19) * 0.18, 1 + Math.sin(age * 23) * 0.12);
      }
      return true;
    },
  });
}
export type FriendActor = ReturnType<typeof createFriend>;

/** `robe` is for the wizards of the campaign: see `robeOf()`. */
export function createMonster(root: Container3D, kind: MonsterKind, robe = -1) {
  const actor = createActor(root, MODELS[kind], robe, HEIGHTS[kind], 8, kind === "archmage" ? HEIGHTS.archmage / 1.8 : 1);
  if (kind === "archmage") { part(actor.model, "Tip").traverse((node) => { if (node instanceof Mesh3D) { node.material = sparkle(ROBES[robe]); } }); }
  const fuse = kind === "popper" ? actor.rig.joints.get("Tip").node : null;
  let fresh = true;
  /** Where his foot came down since the last frame. */
  let stomp = 0;
  if (kind === "boss") { actor.rig.onStep = (side) => { stomp = side; }; }
  let windup = 0;
  let circle: Mesh3D = null;
  let gone = false;

  return Object.assign(actor, {
    kind,
    /** For those who should feel it: whether something heavy came down since the last time this was asked. */
    stomped: false,
    beaten(effects: Effects) {
      gone = true;
      circle?.destroy();
      circle = null;
      actor.collapse();
      // there's nothing left of a Popper
      if (kind === "popper" && landed(actor.x, actor.z)) { actor.model.visible = false; }
      if (landed(actor.x, actor.z)) { effects.burst(0x5fb6b0, actor.x, actor.z, kind === "boss" ? 18 : 6, 4, 0.2, actor.height / 2); }
    },
    /** Returns false when there's nothing left to draw. */
    updateMonster(dt: number, x: number, z: number, winding: boolean, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects): boolean {
      if (gone) {
        if (!actor.model.visible) { return false; }
        if (actor.flop(dt, kind === "boss" ? 2 : 0.7, effects)) { return true; }
        // it goes up in smoke
        if (actor.model.visible) {
          const big = kind === "boss" ? 3 : 1;
          effects.burst(0xf4f1e8, actor.x, actor.z, 8 * big, 2.5 * big, 0.3 * Math.sqrt(big), 0.4 * big);
        }
        return false;
      }
      windup = winding ? Math.min(1, windup + dt / MONSTERS[kind].windup) : Math.max(0, windup - dt * 9);
      // about to blow: it swells and shakes
      if (kind === "popper" && windup > 0) { actor.squash(Math.sin(performance.now() / 25) * 2.5 * windup); }
      if (kind === "boss") {
        if (winding && !circle) { circle = new Mesh3D({ geometry: spot, material: warning, castShadow: false, renderOrder: 1, parent: root }); }
        if (!winding && circle) { circle.destroy(); circle = null; }
        if (circle) {
          circle.position.set(x, 0.05, z);
          circle.scale.set(SLAM_RADIUS * windup, 0.01, SLAM_RADIUS * windup);
        }
      }
      if (fresh) {
        fresh = false;
        if (Math.hypot(x, z) > ISLAND_R + 0.5) { actor.climb(effects, x, z); }
      }
      actor.update(dt, x, z, null, windup, frozen, slowed, shielded, effects);
      if (stomp !== 0) {
        const [sin, cos] = [Math.sin(actor.turn), Math.cos(actor.turn)];
        effects.burst(0xcfa069, x + cos * 0.9 * stomp, z - sin * 0.9 * stomp, 7, 2.5, 0.28, 0.1);
        stomp = 0;
        this.stomped = true;
      }
      if (fuse && !frozen && Math.random() < dt * (7 + windup * 40)) {
        const { x, y, z } = fuse.getGlobalPosition();
        effects.puff(Math.random() < 0.5 ? 0xffc933 : 0xff6b2c, x, y, z, 0.07 + windup * 0.06, 0.35, (Math.random() - 0.5) * 2, 1.5, (Math.random() - 0.5) * 2, 4);
      }
      return true;
    },
    destroyAll() {
      circle?.destroy();
      actor.destroy();
    },
  });
}
export type WizardActor = ReturnType<typeof createWizard>;
export type MonsterActor = ReturnType<typeof createMonster>;
