import type { Container3D, Model3D } from "@pixi/3d";
import { part, type ModelName } from "./models.js";

/**
 * Everything a creature does with its own body. It's all made up on the spot from how it moves: models have no clips,
 * only nodes with names (see scripts/art/characters.py). What the whole model does, such as flying and tumbling, is in actors.ts.
 */
interface Style {
  /** `hop`: like a frog. `walk`: one foot after the other. `crawl`: on all fours, hands and feet crosswise. */
  gait: "hop" | "walk" | "crawl";
  /** Radians of the walk for every meter. */
  pace: number;
  /** Meters: how far feet reach, how high they lift, and how high it bounces. */
  reach: number; lift: number; bounce: number;
  /** Radians: how it sways from side to side, turns its shoulders, swings its arms, and leans into its speed. */
  roll: number; twist: number; arms: number; lean: number;
  /** Meters it throws itself forward to hit. */
  lunge: number;
  /** Radians: how much it rocks while it stands around. */
  sway: number;
}
const BIPED: Style = { gait: "walk", pace: 2.3, reach: 0.27, lift: 0.2, bounce: 0.15, roll: 0.09, twist: 0.22, arms: 0.9, lean: 0.26, lunge: 0.12, sway: 0.02 };
const STYLES: Partial<Record<ModelName, Style>> = {
  wizard: BIPED,
  bogling: { ...BIPED, gait: "hop", pace: 3.6, bounce: 0.5, roll: 0.05, twist: 0, arms: 0.5, lean: 0.1, lunge: 0.45 },
  shellback: { ...BIPED, gait: "crawl", pace: 2.9, reach: 0.2, lift: 0.16, bounce: 0.05, roll: 0.13, twist: 0.1, lean: 0.05, lunge: 0.35 },
  popper: { ...BIPED, pace: 5, reach: 0.2, lift: 0.16, bounce: 0.09, roll: 0.17, twist: 0.12, lean: 0.3, lunge: 0, sway: 0.07 },
  spitter: { ...BIPED, pace: 3.2, lift: 0.2, bounce: 0.12, roll: 0.14, twist: 0.25, lean: 0.12, lunge: 0.15 },
  grumblestump: { ...BIPED, pace: 1.5, reach: 0.6, lift: 0.55, bounce: 0.22, roll: 0.13, twist: 0.16, arms: 0.55, lean: 0.1, lunge: 0.5 },
  bones: { ...BIPED, pace: 3.4, roll: 0.14, twist: 0.35, arms: 1.1, lunge: 0.35 },
  toad: { ...BIPED, gait: "crawl", pace: 2, bounce: 0.05, roll: 0.04, lean: 0.06, lunge: 0.3 },
  chicken: { ...BIPED, pace: 0, bounce: 0, roll: 0, twist: 0, lean: 0.35, lunge: 0 },
  snowman: { ...BIPED, pace: 0, bounce: 0, lunge: 0.1, sway: 0.13 },
  golem: { ...BIPED, pace: 2.2, reach: 0.3, lift: 0.3, bounce: 0.12, roll: 0.16, twist: 0.2, arms: 0.7, lean: 0.12, lunge: 0.4 },
};

/** What hangs or stands loose, and swings along behind. */
interface Dangle {
  /** Stiffer springs swing faster. */
  spring: number; drag: number; idle: number; max: number;
  /** It hangs down instead of standing up. */
  hangs?: boolean;
}
const DANGLES: Record<string, Dangle> = {
  HatTip: { spring: 75, drag: 0.12, idle: 0.1, max: 0.85 },
  HatEnd: { spring: 42, drag: 0.22, idle: 0.22, max: 1.3 },
  Beard: { spring: 60, drag: 0.03, idle: 0.04, max: 0.35, hangs: true },
  Skirt: { spring: 90, drag: 0.035, idle: 0.015, max: 0.26, hangs: true },
  Scarf: { spring: 50, drag: 0.06, idle: 0.1, max: 0.6, hangs: true },
  Sprout: { spring: 60, drag: 0.12, idle: 0.12, max: 0.9 },
  Tail: { spring: 50, drag: 0.08, idle: 0.2, max: 0.7 },
  Cap: { spring: 160, drag: 0.05, idle: 0.03, max: 0.3 },
  Fuse: { spring: 90, drag: 0.1, idle: 0.1, max: 0.7 },
  Hat: { spring: 200, drag: 0.02, idle: 0, max: 0.2 },
};

const NODES = ["Body", "Head", "Eyes", "Pupils", "Brow", "Maw", "Jaw", "Sac", "Tip", "HandL", "HandR", "FootL", "FootR", ...Object.keys(DANGLES)] as const;
interface Joint { node: Container3D; x: number; y: number; z: number; }

/** What it's doing this frame. Angles are the simulation's velocity in the model's own directions: ahead, and to its left. */
export interface Doing {
  ahead: number; aside: number; turning: number;
  /** 0 to 1: about to hit, hitting, holding up a spell, and in the air. */
  windup: number; hit: number; raised: number; flying: number;
  frozen: boolean; tumbling: boolean;
  /** Radians to the left of straight ahead of what it looks at, or null when nothing is interesting. */
  look: number | null;
}
export type Mood = "" | "cheer" | "glum" | "dizzy";
/** Things to do while nothing happens. */
const FIDGETS = ["hat", "tap", "stretch", "hop", "look"] as const;

const clamp = (value: number, most: number) => Math.max(-most, Math.min(most, value));

export function createRig(model: Model3D, name: ModelName, height: number) {
  const style = STYLES[name] ?? BIPED;
  const joints = new Map<string, Joint>();
  for (const each of NODES) {
    const node = part(model, each);
    if (node) { joints.set(each, { node, x: node.position.x, y: node.position.y, z: node.position.z }); }
  }
  const get = (each: string) => joints.get(each);
  const [body, head, eyes, brow, maw, jaw, sac, tip] = ["Body", "Head", "Eyes", "Brow", "Maw", "Jaw", "Sac", "Tip"].map(get);
  const [handL, handR, footL, footR] = ["HandL", "HandR", "FootL", "FootR"].map(get);
  const dangling = Object.keys(DANGLES).filter((each) => joints.has(each)).map((each, i) => ({ ...DANGLES[each], joint: get(each), i, x: 0, z: 0, vx: 0, vz: 0 }));

  const seed = Math.random() * 100;
  let clock = seed;
  let phase = seed;
  let walking = 0;
  const lean = { x: 0, z: 0, vx: 0, vz: 0 };
  let blink = Math.random() * 4;
  let wince = 0;
  let yaw = 0;
  let glance = 0;
  let nextGlance = 0;
  let fidget: (typeof FIDGETS)[number] | "" = "";
  let fidgetAge = 0;
  let nextFidget = 2 + Math.random() * 6;
  let lastUp = 0;
  let happy = 0;
  let glum = 0;
  let dizzy = 0;

  const rig = {
    joints, dangling,
    mood: "" as Mood,
    /** Where its feet are in the walk, for dust. */
    onStep: null as ((side: number) => void) | null,
    /** Something hurt it: it squeezes its eyes shut. */
    wince() { wince = 0.22; },
    /** Lets go of everything. The rest is up to gravity. */
    limp() {
      for (const { node, x, y, z } of joints.values()) {
        node.position.set(x, y, z);
        node.rotation.set(0, 0, 0);
      }
      if (maw) { maw.node.visible = false; }
      eyes?.node.scale.set(1, 0.14, 1);
    },
    /** `up` is how high it hopped, and `stretch` how much taller it is right now. */
    update(dt: number, { ahead, aside, turning, windup, hit, raised, flying, frozen, tumbling, look }: Doing): { up: number; stretch: number } {
      if (frozen) { return { up: 0, stretch: 0 }; }
      clock += dt;
      const speed = Math.hypot(ahead, aside);
      const toward = (now: number, wanted: number, rate: number) => now + (wanted - now) * (1 - Math.exp(-rate * dt));
      walking = toward(walking, speed > 0.4 && flying === 0 ? 1 : 0, 12);
      happy = toward(happy, rig.mood === "cheer" ? 1 : 0, 6);
      glum = toward(glum, rig.mood === "glum" ? 1 : 0, 3);
      dizzy = toward(dizzy, rig.mood === "dizzy" ? 1 : 0, 6);
      const before = phase;
      phase += Math.min(speed, 8) * dt * style.pace;
      const [sin, cos] = [Math.sin(phase), Math.cos(phase)];
      const [dirF, dirS] = speed > 0.1 ? [ahead / speed, aside / speed] : [1, 0];
      if (walking > 0.5 && Math.floor(before / Math.PI) !== Math.floor(phase / Math.PI) && (style.gait !== "hop" || Math.floor(phase / Math.PI) % 2 === 0)) { rig.onStep?.(Math.floor(phase / Math.PI) % 2 ? 1 : -1); }

      // it leans after its speed like something soft: past it, and back
      const calm = walking < 0.1 && windup === 0 && hit === 0 && raised < 0.1 && flying === 0 && rig.mood === "";
      for (let left = dt; left > 0; left -= 1 / 60) {
        const each = Math.min(left, 1 / 60);
        lean.vx += ((ahead / 5.5) * style.lean * 160 - lean.x * 160 - lean.vx * 11) * each;
        lean.vz += ((-aside / 5.5) * style.lean * 160 - lean.z * 160 - lean.vz * 11) * each;
        lean.x += lean.vx * each;
        lean.z += lean.vz * each;
      }

      // boredom
      if (!calm) { fidget = ""; nextFidget = Math.max(nextFidget, 1.5); } else if (fidget) {
        fidgetAge += dt / 1.3;
        if (fidgetAge >= 1) { fidget = ""; nextFidget = 2.5 + Math.random() * 6; }
      } else {
        nextFidget -= dt;
        if (nextFidget <= 0) { fidget = FIDGETS[Math.floor(Math.random() * FIDGETS.length)]; fidgetAge = 0; }
      }
      const doing = (what: typeof fidget) => (fidget === what ? Math.sin(fidgetAge * Math.PI) ** 0.6 : 0);

      let up = 0;
      let stretch = Math.sin(clock * 2.4) * 0.018;
      let pitch = lean.x - windup * 0.4 + Math.sin(hit * Math.PI) * 0.5 + glum * 0.18 - doing("stretch") * 0.14;
      let roll = lean.z + sin * style.roll * walking + Math.sin(clock * (style.sway > 0.05 ? 3.4 : 1.2)) * style.sway;
      let twist = cos * style.twist * walking + doing("look") * Math.sin(clock * 3) * 0.3;
      let rise = Math.abs(sin) * style.bounce * walking;
      let legs = 0;
      if (style.gait === "hop") {
        // two thirds of a hop is in the air
        const at = ((phase / (Math.PI * 2)) % 1) / 0.68;
        rise = 0;
        if (at < 1) {
          up = Math.sin(at * Math.PI) * style.bounce * walking;
          stretch += Math.cos(at * Math.PI) ** 2 * 0.16 * walking;
          pitch += (at - 0.5) * 0.7 * walking;
          legs = Math.sin(at * Math.PI) * walking;
        } else { stretch -= Math.sin(((at - 1) / 0.47) * Math.PI) * 0.24 * walking; }
      }
      if (happy > 0.01) {
        const jump = Math.abs(Math.sin(clock * 6.5));
        up += jump * height * 0.3 * happy;
        stretch += (jump - 0.5) * 0.14 * happy;
        twist += Math.sin(clock * 3.2) * 0.5 * happy;
      }
      if (fidget === "hop") {
        const jump = Math.abs(Math.sin(fidgetAge * Math.PI * 2));
        up += jump * height * 0.16;
        stretch += (jump - 0.5) * 0.12;
      }
      stretch += windup * 0.08 - Math.sin(hit * Math.PI) * 0.1 + doing("stretch") * 0.1 - glum * 0.06;
      if (dizzy > 0.01) {
        roll += Math.sin(clock * 5) * 0.24 * dizzy;
        pitch += Math.cos(clock * 5) * 0.2 * dizzy;
      }
      if (tumbling) { pitch = roll = twist = 0; }
      body.node.rotation.set(pitch, twist, roll);
      body.node.position.set(body.x, body.y + rise, body.z + Math.sin(hit * Math.PI) * style.lunge - windup * style.lunge * 0.5);

      // feet reach out toward where it goes, also when that's sideways or backwards
      const step = (foot: Joint | undefined, turn: number, extra = 0) => {
        if (!foot) { return; }
        const out = -Math.cos(phase + turn) * style.reach * walking * (style.gait === "hop" ? 0 : 1);
        const high = Math.max(0, Math.sin(phase + turn)) * style.lift * walking * (style.gait === "hop" ? 0 : 1);
        foot.node.position.set(foot.x + out * dirS, foot.y + high + extra, foot.z + out * dirF);
        foot.node.rotation.set(high * 2.2 / Math.max(1, height / 2) + legs * 1.1 + flying * Math.sin(clock * 22 + turn) * 0.8, 0, 0);
      };
      step(footL, 0, doing("tap") * Math.abs(Math.sin(clock * 11)) * 0.1);
      step(footR, Math.PI);
      if (style.gait === "crawl") {
        step(handL, Math.PI);
        step(handR, 0);
        if (hit > 0) { for (const hand of [handL, handR]) { hand?.node.rotation.set(-Math.sin(hit * Math.PI) * 0.8, 0, 0); } }
      } else {
        const thrown = Math.sin(hit * Math.PI);
        const flap = flying * Math.sin(clock * 24) * 0.7;
        const cheer = happy * (1.75 + Math.sin(clock * 13) * 0.35);
        const shared = -thrown * 1.5 - flying * 2.2 - windup * 2.1 - legs * 1.3 - doing("stretch") * 2.4;
        const breath = Math.sin(clock * 2.4 + 1) * 0.06;
        handL?.node.rotation.set(shared - cos * style.arms * walking * dirF - raised * 1.7 - cheer + flap - doing("hat") * 2.5, 0, breath + cos * dirS * 0.3 * walking + doing("hat") * 0.6 + happy * 0.3);
        // the staff hand goes further, and the staff swings with it
        handR?.node.rotation.set(shared + cos * style.arms * 0.7 * walking * dirF - raised * 1.9 - cheer - flap - thrown * 0.3, thrown * 0.5 * (name === "wizard" ? 1 : 0), -breath - happy * 0.3 + doing("look") * -0.25);
      }

      // it looks around, blinks, and squints when it's angry
      nextGlance -= dt;
      if (nextGlance <= 0) {
        nextGlance = 0.8 + Math.random() * 2.6;
        glance = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.5;
      }
      yaw = toward(yaw, clamp(look ?? (calm ? glance : glance * 0.4), 0.95), 9);
      head?.node.rotation.set(-pitch * 0.5 + glum * 0.35 - windup * 0.2, yaw - twist * 0.7, -roll * 0.6 + Math.sin(clock * 1.7) * 0.03 + dizzy * Math.sin(clock * 4) * 0.3);
      if (head) { head.node.position.set(head.x, head.y - rise * 0.25, head.z + (name === "shellback" ? Math.sin(hit * Math.PI) * 0.16 - windup * 0.42 : 0)); }
      blink -= dt;
      if (blink < -0.13) { blink = Math.random() < 0.2 ? 0.12 : 1.2 + Math.random() * 4; }
      wince = Math.max(0, wince - dt);
      const shut = wince > 0 || blink < 0;
      if (eyes) {
        eyes.node.scale.set(1, shut ? 0.14 : 1 - windup * 0.25 + raised * 0.12 - glum * 0.45, 1);
        if (!head) { eyes.node.rotation.set(0, yaw * 0.45, 0); }
      }
      if (brow) {
        brow.node.position.y = brow.y - windup * 0.14 + Math.sin(clock * 0.9) * 0.05;
        brow.node.rotation.set(windup * 0.12, 0, Math.sin(clock * 0.7) * 0.05);
      }
      if (maw) {
        const open = Math.max(windup * 0.75, Math.sin(Math.min(1, hit * 1.3) * Math.PI) * 1.1, fidget === "stretch" ? doing("stretch") * 0.8 : 0);
        maw.node.visible = open > 0.05;
        maw.node.scale.set(0.5 + open * 0.5, Math.max(0.05, open), 0.6 + open * 0.4);
      }
      if (jaw) { jaw.node.rotation.x = Math.abs(Math.sin(clock * 13)) * (0.08 + walking * 0.16 + hit * 0.5); }
      if (sac) {
        const full = 1 + Math.sin(clock * 3.1) * 0.07 + windup * 0.75 - Math.sin(hit * Math.PI) * 0.35;
        sac.node.scale.set(full, full, full);
      }
      if (tip) {
        const glow = 1 + Math.sin(clock * 6) * 0.12 + raised * 0.5 + (name === "popper" ? windup * 1.6 : 0);
        tip.node.scale.set(glow, glow, glow);
      }

      const vertical = dt > 0 ? clamp((rise + up - lastUp) / dt, 5) : 0;
      lastUp = rise + up;
      for (const each of dangling) {
        const way = each.hangs ? -1 : 1;
        const breeze = Math.sin(clock * 2.1 + each.i * 1.4) * each.idle;
        const wantX = clamp(-ahead * each.drag - vertical * each.drag * 0.9 + breeze, each.max) * way;
        const wantZ = clamp(aside * each.drag - turning * each.drag * 0.35 + breeze * 0.6, each.max) * way;
        for (let left = dt; left > 0; left -= 1 / 60) {
          const step = Math.min(left, 1 / 60);
          each.vx += ((wantX - each.x) * each.spring - each.vx * Math.sqrt(each.spring) * 0.55) * step;
          each.vz += ((wantZ - each.z) * each.spring - each.vz * Math.sqrt(each.spring) * 0.55) * step;
          each.x += each.vx * step;
          each.z += each.vz * step;
        }
        each.joint.node.rotation.set(clamp(each.x, each.max * 1.4), 0, clamp(each.z, each.max * 1.4));
      }
      const hat = get("Hat");
      if (hat) { hat.node.position.y = hat.y + flying * 0.22 * height + doing("hat") * 0.08 * height + clamp(-vertical, 1) * 0.012 * height; }
      return { up, stretch };
    },
  };
  return rig;
}
export type Rig = ReturnType<typeof createRig>;
