import { CylinderGeometry, IcosahedronGeometry, Mesh3D, type Container3D } from "@pixi/3d";
import type { GrandEvent, ZapEvent } from "../rooms/grands.js";
import { isSummon } from "../shared/allies.js";
import { BEAM_HALF, GRANDS, GRAND_KINDS, type GrandKind } from "../shared/grands.js";
import type { Effects } from "./effects.js";
import { ELEMENT_COLORS, INK, glow, toon } from "./models.js";
import { lookOf, plainLook, type Look, type Piece, type Pieces } from "./shaders.js";

const GOLD = 0xffc933;
const CREAM = 0xf4f1e8;
export const isGrand = (kind: string): kind is GrandKind => kind in GRANDS;
const LOOKS = Object.fromEntries(GRAND_KINDS.map((kind) => [kind, lookOf(GRANDS[kind].mix)])) as Record<GrandKind, Look>;
LOOKS.float = lookOf("vvl");
LOOKS.beam = { style: 0, deep: 0xff8a1e, main: 0xffd23f, light: 0xffffff, second: ELEMENT_COLORS.l };
LOOKS.nothing = LOOKS.portal = lookOf("ooo");
LOOKS.dawn = { style: 3, deep: 0xffa52e, main: 0xffd95a, light: 0xffffff, second: ELEMENT_COLORS.l };
const BOLT: Look = plainLook(0xffe94a, "w");
const EMBERS: Look = { style: 0, deep: 0x4a2030, main: 0x9c3322, light: 0xff9a3c };
const SUN: Look = { style: 0, deep: 0xffb52e, main: 0xffd83f, light: 0xfff6b0 };
const DARK: Look = { style: 5, deep: 0x0c0618, main: 0x1a0c33, light: 0x4a1f99 };

/** Where the beam starts: the caster as drawn, not as the server saw them last. */
export type Aim = (id: string) => { x: number; z: number; angle: number } | null;
interface Running { kind: GrandKind; by: string; x: number; z: number; age: number; next: number; pieces: Piece[]; cloud?: Cloud; }
interface Cloud { kick: number; move(x: number, z: number, age: number, dt: number): void; destroy(): void; }

const lump = new IcosahedronGeometry({ radius: 1, detail: 3 });
const stick = new CylinderGeometry({ radiusTop: 1, radiusBottom: 1, height: 1, radialSegments: 8 });

/** A small thundercloud that has had enough. */
function makeCloud(root: Container3D): Cloud {
  const wool = toon(0x7d72a8);
  const eye = glow(0xffe94a);
  const ink = glow(INK);
  const add = (geometry: any, material: any, x: number, y: number, z: number, w: number, h = w, d = w) => {
    const mesh = new Mesh3D({ geometry, material, castShadow: true, receiveShadow: false, scale: { x: w, y: h, z: d }, parent: root });
    return { mesh, x, y, z };
  };
  const parts = [
    add(lump, wool, 0, 0.1, 0, 1.05, 0.85, 0.85), add(lump, wool, -0.95, -0.1, 0, 0.72, 0.6, 0.65), add(lump, wool, 0.95, -0.12, 0, 0.75, 0.6, 0.65),
    add(lump, wool, -0.45, 0.55, -0.1, 0.65), add(lump, wool, 0.5, 0.5, -0.15, 0.6),
    add(lump, eye, -0.36, 0.12, 0.83, 0.2, 0.2, 0.1), add(lump, eye, 0.36, 0.12, 0.83, 0.2, 0.2, 0.1),
    add(lump, ink, -0.32, 0.1, 0.93, 0.08, 0.1, 0.05), add(lump, ink, 0.32, 0.1, 0.93, 0.08, 0.1, 0.05),
    add(stick, ink, -0.36, 0.36, 0.88, 0.055, 0.5, 0.055), add(stick, ink, 0.36, 0.36, 0.88, 0.055, 0.5, 0.055),
    add(stick, ink, 0, -0.26, 0.92, 0.05, 0.34, 0.05),
  ];
  parts[9].mesh.rotation.z = Math.PI / 2 - 0.45;
  parts[10].mesh.rotation.z = Math.PI / 2 + 0.45;
  parts[11].mesh.rotation.z = Math.PI / 2;
  return {
    kick: 0,
    move(x: number, z: number, age: number, dt: number) {
      this.kick = Math.max(0, this.kick - dt * 5);
      const y = 3.1 + Math.sin(age * 3) * 0.12 - this.kick * 0.35;
      for (const part of parts) { part.mesh.position.set(x + part.x + Math.sin(age * 60) * this.kick * 0.08, y + part.y, z + part.z); }
    },
    destroy() {
      for (const { mesh } of parts) { mesh.destroy(); }
      for (const material of [wool, eye, ink]) { material.destroy(); }
    },
  };
}

const cone = new CylinderGeometry({ radiusTop: 0.55, radiusBottom: 1.9, height: 2, radialSegments: 14 });
/** It comes out of the ground already angry. */
function makeVolcano(root: Container3D): Cloud {
  const rock = toon(0x7c4d33);
  const lava = glow(0xff6b2c);
  const hot = glow(0xffe066);
  const add = (geometry: any, material: any, y: number, w: number, h: number) => ({ y, w, h, mesh: new Mesh3D({ geometry, material, castShadow: true, receiveShadow: false, parent: root }) });
  const parts = [add(cone, rock, 0.95, 1, 1), add(lump, lava, 1.95, 0.6, 0.26), add(lump, hot, 2.05, 0.34, 0.24)];
  return {
    kick: 0,
    move(x, z, age, dt) {
      this.kick = Math.max(0, this.kick - dt * 5);
      const grown = Math.min(1, age * 3);
      const swell = 1 + Math.sin(age * 22) * 0.04 + this.kick * 0.2;
      for (const { mesh, y, w, h } of parts) {
        mesh.position.set(x, y * grown, z);
        mesh.scale.set(w * swell, Math.max(0.01, (h * grown) / swell), w * swell);
      }
    },
    destroy() {
      for (const { mesh } of parts) { mesh.destroy(); }
      for (const material of [rock, lava, hot]) { material.destroy(); }
    },
  };
}

/** How each grand spell looks. What it does is in `src/rooms/grands.ts`. */
export function createGrandEffects(root: Container3D, pieces: Pieces, effects: Pick<Effects, "burst" | "puff">) {
  const running = new Map<string, Running>();
  const between = (a: number, b: number) => a + Math.random() * (b - a);
  const { add, ease, rise } = pieces;
  /** Grows in a blink, then stays until it's over. */
  const settle = (_t: number, piece: Piece) => piece.set({ grow: ease(Math.min(1, piece.age * 2.5)) });

  const START: Record<GrandKind, (x: number, z: number, r: number, look: Look) => Piece[]> = {
    hail: (x, z, r) => [add("disc", EMBERS, { x, y: 0.04, z, w: r, flow: 0, fade: 0.85, rough: 1.6, erode: 0.42, order: 1, play: settle })],
    twister: (x, z, r, look) => [
      add("disc", look, { x, y: 0.05, z, w: r * 0.8, swirl: 5, fade: 0.75, rough: 1, erode: 0.2, order: 1, play: settle }),
      add("funnel", { ...look, light: 0xb8f3ff }, { x, z, w: r * 0.52, h: 4.6, flow: 1.3, bend: 0.12, rough: 0.3, order: 4, play: settle }),
      add("funnel", look, { x, z, w: r * 0.36, h: 4.3, flow: 2, bend: 0.12, span: 2, rough: 0.3, order: 3, play: settle }),
    ],
    blizzard: (x, z, r, look) => [
      add("disc", look, { x, y: 0.045, z, w: r, flow: 0, fade: 0.85, rough: 0.7, swirl: 0.8, order: 1, play: settle }),
      add("dome", { ...look, style: 0, light: 0xffffff }, { x, z, w: r, h: 3.4, fade: 0.5, rough: 1.5, erode: 0.16, flow: 4, ink: 0.6, order: 4 }),
    ],
    cloud: (x, z) => [add("disc", plainLook(0x3d3560, "d"), { x, y: 0.045, z, w: 2, fade: 0.4, rough: 0.9, ink: 0, order: 1, play: settle })],
    abyss: (x, z, r, look) => [
      add("disc", look, { x, y: 0.05, z, w: r, swirl: 6, rough: 1, erode: 0.12, fade: 0.9, order: 1, play: settle }),
      add("disc", DARK, { x, y: 0.07, z, w: r * 0.45, swirl: 9, rough: 0.8, order: 2, play: settle }),
      add("blob", DARK, { x, y: 1.3, z, w: 0.1, wobble: 0.05, order: 4, play: (_t, piece) => piece.size(0.95 * ease(Math.min(1, piece.age)) + Math.sin(piece.age * 20) * 0.04) }),
      add("shell", look, { x, y: 1.3, z, w: 1.35, glow: 0.1, wobble: 0.06, order: 3, play: (_t, piece) => piece.size(1.6 - ((piece.age * 1.6) % 1) * 0.6) }),
    ],
    dawn: () => [],
    beam: (x, z, r, look) => [
      add("strip", look, { x, y: 0.06, z, w: r, d: BEAM_HALF * 1.6, fade: 0.6, flow: 14, rough: 0.9, order: 1 }),
      add("tube", look, { x, y: 1, z, w: r, h: BEAM_HALF, d: BEAM_HALF, flow: 18, wobble: 0.05, fade: 0.9, order: 4 }),
      add("tube", { ...look, main: 0xffffff, deep: 0xffee99, second: undefined }, { x, y: 1.1, z, w: r, h: BEAM_HALF * 0.3, d: BEAM_HALF * 0.3, flow: 24, wobble: 0.08, ink: 0, glow: 0.3, order: 5 }),
      add("blob", look, { x, y: 1, z, w: 0.75, wobble: 0.08, glow: 0.3, order: 6 }),
    ],
    float: (x, z, r, look) => [
      add("disc", look, { x, y: 0.05, z, w: r, swirl: 2, flow: 0.5, fade: 0.8, order: 1, play: settle }),
      add("column", look, { x, z, w: r * 0.96, h: 3.6, flow: 2.5, fade: 0.42, rough: 1.2, erode: 0.12, ink: 0.4, order: 4, play: settle }),
    ],
    // these are friends, not places
    bones: () => [], toad: () => [], chicken: () => [], snowmen: () => [], clones: () => [], golem: () => [],
    strikes: (x, z, r, look) => [add("disc", look, { x, y: 0.045, z, w: r, flow: 0, fade: 0.3, rough: 1.4, erode: 0.45, order: 1, play: settle })],
    volcano: (x, z, _r, look) => [add("disc", look, { x, y: 0.05, z, w: 2.8, flow: 0.6, rough: 1.2, erode: 0.15, order: 1, play: settle })],
    portal: (x, z, r, look) => [
      add("disc", look, { x, y: 0.05, z, w: r, swirl: 9, rough: 0.5, order: 1, play: settle }),
      add("column", look, { x, z, w: r * 0.95, h: 3, flow: -4, fade: 0.55, rough: 1, erode: 0.1, order: 4, play: settle }),
    ],
    nothing: (x, z, r, look) => [
      add("disc", look, { x, y: 0.05, z, w: r, swirl: 7, rough: 1, erode: 0.2, fade: 0.8, order: 1, play: settle }),
      add("blob", DARK, { x, y: 1.1, z, w: 0.1, wobble: 0.06, order: 4, play: (_t, piece) => piece.size(1.15 * ease(Math.min(1, piece.age * 1.5)) + Math.sin(piece.age * 14) * 0.05) }),
      add("shell", look, { x, y: 1.1, z, w: 1.5, glow: 0.15, wobble: 0.08, order: 3, play: (_t, piece) => piece.size(1.9 - ((piece.age * 1.2) % 1) * 0.6) }),
    ],
  };

  /** Every frame, and `due` when it's time for a few more loose bits. */
  function live(spell: Running, dt: number, due: boolean, aim: Aim) {
    const { kind, x, z, pieces: parts } = spell;
    const { radius } = GRANDS[kind];
    const angle = Math.random() * Math.PI * 2;
    const far = Math.sqrt(Math.random()) * radius;
    const [px, pz] = [x + Math.cos(angle) * far, z + Math.sin(angle) * far];
    if (kind === "beam") {
      const from = aim(spell.by);
      if (!from) { return; }
      const [cos, sin] = [Math.cos(from.angle), Math.sin(from.angle)];
      const grow = ease(Math.min(1, spell.age * 4));
      parts.forEach((piece, i) => {
        piece.mesh.position.x = from.x + cos * 0.7;
        piece.mesh.position.z = from.z + sin * 0.7;
        piece.mesh.rotation.y = -from.angle;
        if (i < 3) { piece.set({ grow }); }
      });
      const pulse = 1 + Math.sin(spell.age * 40) * 0.07;
      parts[1].size(radius, BEAM_HALF * pulse, BEAM_HALF * pulse);
      if (due) {
        const out = between(1, radius);
        effects.puff(Math.random() < 0.5 ? GOLD : ELEMENT_COLORS.l, from.x + cos * out, 1, from.z + sin * out, between(0.1, 0.2), 0.5, cos * 6 - sin * between(-4, 4), between(0, 3), sin * 6 + cos * between(-4, 4));
      }
      return;
    }
    for (const piece of parts) {
      piece.mesh.position.x = x;
      piece.mesh.position.z = z;
    }
    spell.cloud?.move(x, z, spell.age, dt);
    if (!due) { return; }
    if (kind === "hail") { effects.puff(Math.random() < 0.5 ? GOLD : 0xff6b2c, px, 0.1, pz, between(0.08, 0.18), 0.8, 0, between(1.5, 3), 0); }
    if (kind === "twister") {
      const y = between(0.2, 3.8);
      const wide = 0.5 + y * 0.42;
      effects.puff([0x2e9bff, 0xb8f3ff, 0xff8ae2, 0x7bc950][Math.floor(Math.random() * 4)], x + Math.cos(angle) * wide, y, z + Math.sin(angle) * wide, between(0.1, 0.24), 0.45, -Math.sin(angle) * 7, 1, Math.cos(angle) * 7);
    }
    if (kind === "blizzard") {
      for (let i = 0; i < 2; i++) {
        const turn = angle + i * 2.4;
        effects.puff(i ? 0xffffff : ELEMENT_COLORS.i, x + Math.cos(turn) * far, between(0.3, 2.6), z + Math.sin(turn) * far, between(0.06, 0.15), 0.6, -Math.sin(turn) * 7, -1.2, Math.cos(turn) * 7);
      }
    }
    if (kind === "cloud") { effects.puff(ELEMENT_COLORS.w, x + between(-1.2, 1.2), 2.5, z + between(-0.6, 0.6), 0.08, 0.35, 0, -7, 0); }
    if (kind === "volcano") { effects.puff([0xff6b2c, GOLD, 0x6a4a5c][Math.floor(Math.random() * 3)], x, 2.1, z, between(0.12, 0.26), 0.8, between(-2, 2), between(3, 6), between(-2, 2), 8); }
    if (kind === "abyss" || kind === "nothing" || kind === "portal") {
      const [ox, oz] = [Math.cos(angle) * radius, Math.sin(angle) * radius];
      effects.puff(Math.random() < 0.6 ? ELEMENT_COLORS.d : ELEMENT_COLORS.v, x + ox, 0.4, z + oz, between(0.1, 0.24), 0.55, -ox * 1.7 - oz * 0.6, 1.5, -oz * 1.7 + ox * 0.6);
    }
    if (kind === "float") { effects.puff(Math.random() < 0.6 ? ELEMENT_COLORS.v : ELEMENT_COLORS.l, px, 0.1, pz, between(0.08, 0.2), 1, 0, between(2, 4), 0); }
  }
  const PACE: Record<GrandKind, number> = { hail: 0.06, twister: 0.03, blizzard: 0.03, cloud: 0.05, abyss: 0.03, dawn: 1, beam: 0.03, float: 0.05,
    bones: 1, toad: 1, chicken: 1, snowmen: 1, clones: 1, golem: 1, strikes: 1, volcano: 0.05, portal: 0.03, nothing: 0.03 };

  return {
    /** Someone cast one: a flourish that says so. */
    cast({ kind, x, y: z }: GrandEvent, from: { x: number; z: number } | null) {
      const { radius } = GRANDS[kind];
      if (from) {
        add("column", { ...plainLook(GOLD, "l"), light: 0xffffff }, { x: from.x, z: from.z, w: 1.1, h: 3.2, life: 0.6, flow: 5 });
        effects.burst(GOLD, from.x, from.z, 8, 4, 0.16, 1.2);
      }
      if (isSummon(kind)) {
        // a ring on the ground that somebody climbs out of
        const look = LOOKS[kind];
        add("disc", look, { x, y: 0.05, z, w: radius * 1.4, life: 1.1, swirl: 5, order: 1 });
        add("column", look, { x, z, w: radius, h: 2.6, life: 0.7, flow: 4, rough: 0.9, order: 4 });
        effects.burst(CREAM, x, z, 14, 4, 0.3, 0.6);
      }
      if (kind !== "dawn") { return; }
      // the sun comes up, right here
      const look = LOOKS.dawn;
      add("disc", look, { x, y: 0.05, z, w: radius, life: 1.6, flow: 3, order: 1 });
      add("column", look, { x, z, w: radius * 0.7, h: 5, life: 1.5, flow: 3, fade: 0.5, rough: 1, order: 4 });
      add("blob", SUN, { x, y: 0, z, w: 0.1, life: 1.5, wobble: 0.04, glow: 0.1, order: 5, play: (t, piece) => {
        piece.size(1.25 * ease(Math.min(1, t * 2)) + Math.sin(t * 40) * 0.03);
        piece.mesh.position.y = -1 + 3.4 * ease(Math.min(1, t * 1.5));
        piece.set({ erode: rise(t, 0.75) });
      } });
      for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 2;
        add("strip", SUN, { x: x + Math.cos(angle) * 1.4, y: 0.09, z: z + Math.sin(angle) * 1.4, w: radius * (i % 2 ? 0.9 : 0.65), d: 0.42, angle, life: 1.1, flow: 6, rough: 0.2, ink: 0, order: 3 });
      }
      for (let i = 0; i < 26; i++) {
        const angle = Math.random() * Math.PI * 2;
        const far = Math.sqrt(Math.random()) * radius;
        effects.puff(i % 3 ? GOLD : ELEMENT_COLORS.l, x + Math.cos(angle) * far, 0.1, z + Math.sin(angle) * far, between(0.1, 0.2), between(0.8, 1.4), 0, between(1.5, 3.5), 0);
      }
    },
    start(id: string, kind: GrandKind, by: string, x: number, z: number, r: number) {
      running.set(id, { kind, by, x, z, age: 0, next: 0, pieces: START[kind](x, z, r, LOOKS[kind]), cloud: kind === "cloud" ? makeCloud(root) : kind === "volcano" ? makeVolcano(root) : undefined });
    },
    /** They move, some of them. */
    move(id: string, x: number, z: number) {
      const spell = running.get(id);
      if (spell) { spell.x = x; spell.z = z; }
    },
    stop(id: string) {
      const spell = running.get(id);
      if (!spell) { return; }
      running.delete(id);
      for (const piece of spell.pieces) { piece.end(); }
      if (spell.cloud) {
        spell.cloud.destroy();
        effects.burst(CREAM, spell.x, spell.z, 12, 3, 0.4, 3);
      }
    },
    zap({ points, sky }: ZapEvent) {
      for (const spell of running.values()) {
        if (spell.cloud && Math.hypot(spell.x - points[0][0], spell.z - points[0][1]) < 1.5) { spell.cloud.kick = 1; }
      }
      points.slice(1).forEach(([x, z], i) => {
        const [fx, fz] = points[i];
        // the first one comes down from the cloud, the others jump along the ground
        const [from, to] = [{ x: fx, y: i === 0 && sky ? 2.7 : 0.7, z: fz }, { x, y: 0.5, z }];
        const count = i === 0 && sky ? 6 : 4;
        let last = from;
        for (let j = 1; j <= count; j++) {
          const t = j / count;
          const wild = j === count ? 0 : 0.45;
          const next = { x: from.x + (to.x - from.x) * t + between(-wild, wild), y: from.y + (to.y - from.y) * t + between(-wild, wild) * 0.5, z: from.z + (to.z - from.z) * t + between(-wild, wild) };
          const flat = Math.hypot(next.x - last.x, next.z - last.z);
          const bolt = add("tube", BOLT, {
            ...last, w: Math.hypot(flat, next.y - last.y) + 0.08, h: 0.2, d: 0.2, life: 0.26 + i * 0.04, glow: 0.1, rough: 0, order: 6,
            play: (t, piece) => piece.set({ grow: 2, hollow: -1, erode: rise(t, 0.5) }),
          });
          bolt.mesh.rotation.set(0, -Math.atan2(next.z - last.z, next.x - last.x), Math.atan2(next.y - last.y, flat));
          last = next;
        }
        add("disc", BOLT, { x, y: 0.07, z, w: 0.9, life: 0.35, rough: 1.4 });
        effects.burst(0xffe94a, x, z, 6, 6, 0.13, 0.6);
      });
    },
    update(dt: number, aim: Aim) {
      for (const spell of running.values()) {
        spell.age += dt;
        spell.next -= dt;
        const due = spell.next <= 0;
        if (due) { spell.next = PACE[spell.kind]; }
        live(spell, dt, due, aim);
      }
    },
  };
}
