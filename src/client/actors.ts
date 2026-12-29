import { FlatMaterial, IcosahedronGeometry, Mesh3D, type Container3D, type Model3D } from "@pixi/3d";
import { MONSTERS, SLAM_RADIUS, type MonsterKind } from "../shared/constants.js";
import { onLand } from "../shared/movement.js";
import type { Effects } from "./effects.js";
import { ELEMENT_COLORS, makeModel, part, type ModelName } from "./models.js";
import { SWAMP_Y } from "./scene.js";
import { lookOf, spellMaterial } from "./shaders.js";

const MODELS: Record<MonsterKind, ModelName> = { bogling: "bogling", shellback: "shellback", popper: "popper", spitter: "spitter", boss: "grumblestump" };
export const HEIGHTS: Record<MonsterKind, number> = { bogling: 1.05, shellback: 1.6, popper: 0.95, spitter: 1.35, boss: 5 };

const block = new IcosahedronGeometry({ radius: 1, detail: 0 });
const ice = new FlatMaterial({ baseColor: 0xb8f3ff, alphaMode: "blend", alpha: 0.6, passes: { outline: true } });
const bubble = spellMaterial("shell", lookOf("s"), { fade: 0.8 });
const warning = new FlatMaterial({ baseColor: 0xff3b2c, alphaMode: "blend", alpha: 0.35 });
const spot = new IcosahedronGeometry({ radius: 1, detail: 3 });

/** Anything that walks: it squashes when it's hit, and hops when it's pushed. */
function createActor(root: Container3D, model: Model3D, height: number, turnSpeed: number) {
  const parts = ["Body", "Hat", "HandL", "HandR", "FootL", "FootR"].map((name) => part(model, name));
  const [body, hat, handL, handR, footL, footR] = parts;
  const rest = parts.map((node) => node && { x: node.position.x, y: node.position.y, z: node.position.z });
  let squash = 0;
  let squashSpeed = 0;
  let hopAge = 0;
  let hopTime = 0;
  let hopHeight = 0;
  const seed = Math.random() * 6;
  let stride = seed;
  let walking = 0;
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

  return {
    model, body, hat, height,
    x: 0, z: 0, y: 0, speed: 0,
    parts, rest,
    squash(strength: number) { squashSpeed -= strength; },
    hop(distance: number) {
      hopAge = 0;
      hopTime = 0.25 + distance * 0.07;
      hopHeight = distance * 0.28;
    },
    /** One long jump, `up` meters high. */
    leap(seconds: number, up: number) {
      hopAge = 0;
      hopTime = seconds;
      hopHeight = up;
    },
    /** A quick jab with both hands. */
    jab() { cast = 1; },
    /** Holds both hands up, for as long as a spell is on its way. */
    channel(on: boolean) { channeling = on; },
    update(dt: number, x: number, z: number, facing: number | null, windup: number, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects) {
      const moved = Number.isNaN(lastX) ? 0 : Math.hypot(x - lastX, z - lastZ);
      if (facing === null && moved > 0.003) { facing = Math.atan2(z - lastZ, x - lastX); }
      this.speed = dt > 0 ? moved / dt : 0;
      lastX = x;
      lastZ = z;
      born = Math.min(1, born + dt * 4);
      this.x = x;
      this.z = z;
      if (facing !== null && !frozen) {
        // models face +Z, and the simulation's angles start at +X
        const wanted = Math.PI / 2 - facing;
        turn += Math.atan2(Math.sin(wanted - turn), Math.cos(wanted - turn)) * (1 - Math.exp(-turnSpeed * dt));
      }

      hopAge = Math.min(hopTime, hopAge + dt);
      const t = hopTime > 0 ? hopAge / hopTime : 1;
      const hop = 4 * t * (1 - t) * hopHeight;
      const airborne = t < 1;
      for (let left = dt; left > 0; left -= 1 / 60) { // a spring blows up in big steps
        const part = Math.min(left, 1 / 60);
        squashSpeed += (-squash * 260 - squashSpeed * 14) * part;
        squash = Math.max(-0.5, Math.min(0.5, squash + squashSpeed * part));
      }

      walking += ((this.speed > 0.4 && !airborne && !frozen ? 1 : 0) - walking) * (1 - Math.exp(-12 * dt));
      stride += Math.min(this.speed, 7) * dt * (2.6 / Math.sqrt(height));
      const step = Math.sin(stride);
      const bob = Math.abs(Math.cos(stride)) * 0.09 * walking * height * 0.6;
      const idle = Math.sin(performance.now() / 420 + seed) * 0.012 * (frozen ? 0 : 1);
      const flat = squash + idle - windup * 0.12;
      model.position.set(x, hop + bob + this.y, z);
      model.scale.set((1 - flat * 0.6) * born, (1 + flat) * born, (1 - flat * 0.6) * born);
      // tumbling through the air, leaning into the walk, rearing back before a hit
      model.rotation.set(airborne ? Math.sin(t * Math.PI) * -0.7 : walking * 0.08 - windup * 0.25, turn, step * 0.06 * walking);

      cast = Math.max(0, cast - dt * 4);
      const jab = Math.sin(cast * Math.PI);
      raised += ((channeling ? 1 : 0) - raised) * (1 - Math.exp(-28 * dt));
      const lift = airborne ? 2.4 : raised * 1.7;
      handL?.rotation.set(-step * 0.7 * walking - jab * 1.4 - lift - windup * 1.8, 0, 0);
      handR?.rotation.set(step * 0.7 * walking - jab * 1.4 - lift - windup * 1.8, 0, 0);
      footL?.rotation.set(step * 0.9 * walking, 0, 0);
      footR?.rotation.set(-step * 0.9 * walking, 0, 0);
      if (hat) { hat.position.y = rest[1].y + (airborne ? Math.sin(t * Math.PI) * 0.22 * height : 0) - squash * 0.1; }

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

export function createWizard(root: Container3D, robe: number) {
  const actor = createActor(root, makeModel("wizard", root, robe), 1.8, 18);
  const [body, , ...limbs] = actor.parts;
  let out = 0; // seconds since they were knocked out
  let swimming = false;

  return Object.assign(actor, {
    updateWizard(dt: number, x: number, z: number, aim: number, alive: boolean, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects) {
      if (alive) {
        if (out > 0) { effects.burst(0xf4f1e8, x, z, 12, 3, 0.35); }
        out = 0;
        actor.y = 0;
        actor.model.visible = true;
      } else {
        if (out === 0) {
          swimming = !onLand(x, z);
          if (!swimming) { effects.burst(0xf4f1e8, x, z, 14, 3, 0.35); }
        }
        const before = actor.y;
        out += dt;
        // into the swamp, or nothing left but the hat
        actor.y = swimming ? -9 * out * out : 0;
        if (swimming && before > SWAMP_Y && actor.y <= SWAMP_Y) { effects.splash(x, z); }
        actor.model.visible = !swimming || actor.y > SWAMP_Y - 1.5;
      }
      for (const node of [body, ...limbs]) { node.visible = alive || swimming; }
      actor.update(dt, x, z, alive ? aim : null, 0, alive && frozen, alive && slowed, alive && shielded, effects);
      if (!alive && !swimming) { actor.hat.position.y = Math.max(0.08, actor.rest[1].y - out * out * 5); }
    },
  });
}

export function createMonster(root: Container3D, kind: MonsterKind) {
  const actor = createActor(root, makeModel(MODELS[kind], root), HEIGHTS[kind], 8);
  let windup = 0;
  let circle: Mesh3D = null;
  /** Seconds since it was beaten, once it was. */
  let gone = -1;
  let swimming = false;

  return Object.assign(actor, {
    kind,
    beaten(effects: Effects) {
      gone = 0;
      circle?.destroy();
      circle = null;
      swimming = !onLand(actor.x, actor.z);
      if (!swimming) {
        const big = kind === "boss" ? 3 : 1;
        effects.burst(0xf4f1e8, actor.x, actor.z, 10 * big, 3 * big, 0.3 * Math.sqrt(big), actor.height / 2);
        effects.burst(0x5fb6b0, actor.x, actor.z, 6 * big, 4 * big, 0.2 * Math.sqrt(big), actor.height / 2);
      }
    },
    /** Returns false when there's nothing left to draw. */
    updateMonster(dt: number, x: number, z: number, winding: boolean, frozen: boolean, slowed: boolean, shielded: boolean, effects: Effects): boolean {
      if (gone >= 0) {
        gone += dt;
        if (!swimming) { return false; }
        const before = actor.y;
        actor.y = -9 * gone * gone;
        actor.update(dt, actor.x, actor.z, null, 0, false, false, false, effects);
        if (before > SWAMP_Y && actor.y <= SWAMP_Y) { effects.splash(actor.x, actor.z); }
        return actor.y > SWAMP_Y - actor.height;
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
      actor.update(dt, x, z, null, windup, frozen, slowed, shielded, effects);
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
