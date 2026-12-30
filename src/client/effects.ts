import { CylinderGeometry, FlatMaterial, Geometry3D, IcosahedronGeometry, Mesh3D, type BaseMaterial3D, type Container3D } from "@pixi/3d";
import type { ActEvent } from "../rooms/allies.js";
import { DOCK_END, DOCK_HALF, ISLAND_R, SLAM_RADIUS } from "../shared/constants.js";
import {
  ELEMENTS, ELEMENT_RULES, FANS, ICE_RADIUS, JET_HALF, JET_LENGTH, RADIUS, SELF_RADIUS, STEAM_RADIUS, fromCaster, solve, type Placed, type Shape,
} from "../shared/spells.js";
import type { BoomEvent, CastEvent, ShotEvent, ThreatEvent } from "../rooms/MyRoom.js";
import { BEAM_HALF, GRANDS, type GrandKind } from "../shared/grands.js";
import { createGrandEffects, isGrand, type Aim } from "./grands.js";
import { ELEMENT_COLORS, ROBES, glow } from "./models.js";
import { createPreparations } from "./prepare.js";
import { SWAMP_Y } from "./scene.js";
import { createPieces, lookOf, plainLook, type Look, type Piece } from "./shaders.js";

const STEAM = 0xf4f1e8;
const GOO = 0xb6f03c;
const DANGER = 0xff3b2c;
const GOLD = 0xffc933;
/** What each burst looks like: whether it marks the ground, the bits that fly, and what its shader is made of. */
const BOOMS: Record<BoomEvent["kind"], { ground: number; bits: number[]; look?: Look }> = {
  popper: { ground: 0xff6b2c, bits: [0xe8413c, GOLD, 0xff6b2c], look: lookOf("f") },
  goo: { ground: GOO, bits: [GOO, 0x7a3a96], look: plainLook(GOO, "l") },
  shards: { ground: ELEMENT_COLORS.i, bits: [ELEMENT_COLORS.i, 0xffffff], look: lookOf("i") },
  souls: { ground: ELEMENT_COLORS.d, bits: [ELEMENT_COLORS.d, 0xf4f1e8], look: lookOf("d") },
  bang: { ground: ELEMENT_COLORS.v, bits: [ELEMENT_COLORS.v, GOLD, ELEMENT_COLORS.w, ELEMENT_COLORS.l], look: lookOf("v") },
  flames: { ground: 0, bits: [] },
  garden: { ground: 0, bits: [] },
  meteor: { ground: 0xff6b2c, bits: [0xe8413c, GOLD, 0x6a4a5c], look: lookOf("ffs") },
  whirl: { ground: 0, bits: [ELEMENT_COLORS.w, 0xffffff] },
  frostbite: { ground: 0, bits: [] },
  deepfreeze: { ground: ELEMENT_COLORS.i, bits: [ELEMENT_COLORS.i, 0xffffff], look: lookOf("i") },
  gnaw: { ground: 0, bits: [] },
  crush: { ground: ELEMENT_COLORS.d, bits: [ELEMENT_COLORS.d, ELEMENT_COLORS.v, 0xf4f1e8], look: lookOf("ddv") },
  drop: { ground: ELEMENT_COLORS.v, bits: [ELEMENT_COLORS.v, 0xcfa069, 0xf4f1e8], look: lookOf("vvl") },
  dawn: { ground: 0, bits: [] },
  thunder: { ground: ELEMENT_COLORS.t, bits: [ELEMENT_COLORS.t, 0xffffff], look: lookOf("t") },
  timber: { ground: 0, bits: [0xcfa069, 0xe0a458] },
  rubble: { ground: 0, bits: [0xb3afcb, 0xcfa069] },
  spores: { ground: ELEMENT_COLORS.l, bits: [ELEMENT_COLORS.l, 0xff5fa2, 0xf4f1e8], look: lookOf("lv") },
  egg: { ground: 0xff6b2c, bits: [0xff6b2c, GOLD], look: lookOf("f") },
  snowball: { ground: 0, bits: [0xffffff, ELEMENT_COLORS.i] },
  trick: { ground: 0, bits: [ELEMENT_COLORS.v, 0x8e44ec, GOLD] },
  stomp: { ground: 0xcfa069, bits: [0xb3afcb, 0xcfa069], look: plainLook(0xcfa069) },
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
  bolt: disc(RADIUS.bolt),
  slide: disc(RADIUS.slide),
  well: disc(RADIUS.well),
  blast: disc(RADIUS.blast),
  self: disc(SELF_RADIUS),
  jet: flat([[0, -JET_HALF], [JET_LENGTH, -JET_HALF], [JET_LENGTH, JET_HALF], [0, JET_HALF]]),
  cone: fan(FANS.cone),
  scythe: fan(FANS.scythe),
};
const SHAPE_COLORS = { blast: 0xffffff, ...Object.fromEntries(ELEMENTS.map((element) => [ELEMENT_RULES[element].shape, ELEMENT_COLORS[element]])) } as Record<Shape, number>;

/** How far from straight down the meteors fall. */
const ROCK_LEAN = 0.45;
const ROCK_TAIL = 3.4;

interface Puff { mesh: Mesh3D; x: number; y: number; z: number; vx: number; vy: number; vz: number; gravity: number; size: number; age: number; life: number; }
interface Fade {
  mesh: Mesh3D; material: FlatMaterial; alpha: number; age: number; life: number;
  /** How big it is, and how much of that it starts with. */
  size: number; from: number;
}
interface Shot { event: ShotEvent; gone: number; total: number; trail: number; pieces: Piece[]; }
interface Lob { mesh: Mesh3D; event: ActEvent; from: { x: number; y: number; z: number }; color: number; age: number; tongue: boolean; }
interface Threat { size: number; rock?: Piece[]; ring: Mesh3D; fill: Mesh3D; materials: FlatMaterial[]; goo: Mesh3D | null; event: ThreatEvent; from: { x: number; z: number }; age: number; }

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
  const pieces = createPieces(root);
  const { add, ease, rise } = pieces;
  const shots = new Map<number, Shot>();
  const zones = new Map<string, { kind: string; x: number; y: number; r: number; mesh?: Mesh3D; ground?: Piece[]; next: number }>();
  const threats: Threat[] = [];
  const lobs: Lob[] = [];
  const cord = new CylinderGeometry({ radiusTop: 0.13, radiusBottom: 0.13, height: 1, radialSegments: 8 });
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

  /** A cartoon explosion: a lump that swells and tears apart, over a splash on the ground. */
  function explode(look: Look, x: number, z: number, r: number, life = 0.5) {
    add("disc", look, { x, y: 0.06, z, w: r, life: life * 1.15, flow: 1.4, rough: 1, order: 1, play: (t, piece) => piece.set({ grow: ease(t), hollow: rise(t, 0.25) * 0.75, erode: rise(t, 0.45) }) });
    add("blob", look, { x, y: r * 0.2, z, w: 0.1, life, wobble: 0.05, rough: 0.9, order: 3, play: (t, piece) => {
      const size = r * (0.25 + 0.5 * ease(t));
      piece.size(size, size * 0.85, size);
      piece.mesh.position.y = r * (0.2 + 0.25 * t);
      piece.set({ erode: rise(t, 0.12) * 0.9, glow: 0.22 * (1 - t) });
    } });
  }
  /** What a cast looks like, for each shape: x and z are the caster for those that start there, else the center. */
  function conjure(event: CastEvent, look: Look) {
    const { shape, self, angle } = event;
    const [x, z] = !self && fromCaster(shape) ? [event.x, event.y] : [event.cx, event.cy];
    if (self) {
      add("disc", look, { x, y: 0.06, z, w: SELF_RADIUS, life: 0.55, order: 1 });
      add("column", look, { x, z, w: SELF_RADIUS * 0.7, h: 2.2, life: 0.55, flow: 5, rough: 0.8 });
      return;
    }
    const { size } = event;
    if (shape === "jet") {
      const length = JET_LENGTH * size;
      const wide = JET_HALF * size;
      const play = (t: number, piece: Piece) => piece.set({ grow: ease(Math.min(1, t * 1.8)) * 1.05, hollow: rise(t, 0.4) ** 2, erode: rise(t, 0.5) * 0.7 });
      add("strip", look, { x, y: 0.06, z, w: length, d: wide * 1.35, angle, life: 0.6, flow: 9, fade: 0.8, rough: 0.9, order: 1, play });
      add("tube", look, { x: x + Math.cos(angle) * 0.4, y: 0.85, z: z + Math.sin(angle) * 0.4, w: length - 0.4, h: wide * 0.75, d: wide * 0.75, angle, life: 0.55, flow: 12, wobble: 0.07, rough: 0.7, order: 3, play });
      return;
    }
    if (shape === "cone") {
      const { length, half } = FANS.cone;
      const play = (t: number, piece: Piece) => piece.set({ grow: ease(Math.min(1, t * 1.6)) * 1.05, hollow: rise(t, 0.35), erode: rise(t, 0.4) * 0.8 });
      add("fan", look, { x, y: 0.06, z, w: length * size, angle, span: half, life: 0.75, flow: 3, rough: 0.8, order: 1, play });
      add("cone", look, { x: x + Math.cos(angle) * 0.3, y: 0.9, z: z + Math.sin(angle) * 0.3, w: length * size * 0.95, h: 1.1 * size, d: Math.sin(half) * length * size * 0.9, angle, life: 0.65, flow: 8, fade: 0.8, rough: 1.2, order: 3, play });
      return;
    }
    if (shape === "scythe") {
      const { length, half } = FANS.scythe;
      const sweep = (late: number) => (t: number, piece: Piece) => piece.set({ grow: ease(rise(t, late, 0.8)) * 1.1, hollow: rise(t, 0.3 + late) ** 1.5 * 1.05, erode: rise(t, 0.6) * 0.8 });
      add("crescent", look, { x, y: 1, z, w: length * size, angle, span: half, life: 0.5, flow: 2, glow: 0.12, order: 4, play: sweep(0) });
      add("crescent", { ...look, light: look.main, main: look.deep }, { x, y: 0.7, z, w: length * size * 0.86, angle, span: half, life: 0.6, fade: 0.8, flow: 2, order: 3, play: sweep(0.12) });
      add("fan", look, { x, y: 0.05, z, w: length * size, angle, span: half, life: 0.5, fade: 0.5, rough: 1.3, ink: 0.3, order: 1 });
      return;
    }
    const r = RADIUS[shape] * size;
    if (shape === "ring") {
      add("disc", look, { x, y: 0.06, z, w: r, life: 0.9, flow: 1, rough: 0.7, order: 1 });
      add("column", look, { x, z, w: r * 0.92, h: 2.6 * size, life: 0.9, flow: 2.5, fade: 0.7, rough: 0.9, order: 3 });
    } else if (shape === "dome") {
      add("disc", look, { x, y: 0.06, z, w: r, life: 0.6, order: 1 });
      add("dome", look, { x, z, w: r, life: 0.85, flow: 1, order: 4, play: (t, piece) => {
        const grown = r * (0.3 + 0.7 * ease(Math.min(1, t * 2)));
        piece.size(grown, grown * 0.85, grown);
        piece.set({ erode: rise(t, 0.45), glow: 0.4 * (1 - rise(t, 0, 0.4)) });
      } });
    } else if (shape === "mirage") {
      add("disc", look, { x, y: 0.06, z, w: r, life: 0.95, swirl: 4, flow: 0.4, order: 1 });
      add("shell", look, { x, y: 0.9, z, w: r, life: 0.7, wobble: 0.06, order: 4, play: (t, piece) => {
        const grown = r * (0.2 + 0.7 * ease(t));
        piece.size(grown, grown * 0.8, grown);
        piece.set({ erode: rise(t, 0.3) });
      } });
    } else if (shape === "well") {
      // everything runs toward the middle, and the middle closes
      add("disc", look, { x, y: 0.06, z, w: r, life: 0.8, swirl: 7, flow: -2, rough: 0.8, order: 1, play: (t, piece) => piece.set({ grow: 1 - 0.75 * rise(t, 0.15), erode: rise(t, 0.6) }) });
      add("blob", look, { x, y: 1, z, w: 0.1, life: 0.75, wobble: 0.07, order: 4, play: (t, piece) => piece.size(0.75 * size * Math.sin(Math.min(1, t * 1.05) * Math.PI) + 0.01) });
      add("shell", look, { x, y: 1, z, w: r, life: 0.6, order: 3, play: (t, piece) => { piece.size(r * (1 - ease(t) * 0.9)); piece.set({ erode: rise(t, 0.5) }); } });
      for (let i = 0; i < 12; i++) {
        const turn = (i / 12) * Math.PI * 2;
        puff(look.light, x + Math.cos(turn) * r, 0.5, z + Math.sin(turn) * r, 0.16, 0.45, -Math.cos(turn) * r * 2, 1.2, -Math.sin(turn) * r * 2);
      }
    } else {
      if (shape === "bolt") { grands.zap({ sky: true, points: [[x + 0.8, z], [x, z]], hits: [] }); }
      explode(look, x, z, r, 0.45 + size * 0.1);
    }
  }

  const aim = footprint("self", 0xffffff, 0.3);
  aim.mesh.visible = false;

  const grands = createGrandEffects(root, pieces, { burst, puff });
  const preparations = createPreparations(pieces, { burst, puff });

  return {
    burst,
    puff,
    /** Our own casts, until the server answers. */
    prepare: preparations.start,
    answer: preparations.answer,
    dropPrepared: preparations.drop,
    preparing: preparations.busy,
    grand: grands.cast,
    zap: grands.zap,
    moveZone: grands.move,
    /** Shows what a click would do. */
    preview(placed: Placed | null, grand: GrandKind | null) {
      aim.mesh.visible = placed !== null;
      if (!placed) { return; }
      if (grand) {
        const beam = grand === "beam";
        const { radius } = GRANDS[grand];
        aim.mesh.geometry = FOOTPRINTS[beam ? "jet" : "self"];
        aim.material.baseColor = GOLD;
        put(aim.mesh, beam ? { ...placed, shape: "jet" } : placed);
        aim.mesh.scale.set(beam ? radius / JET_LENGTH : radius / SELF_RADIUS, 1, beam ? BEAM_HALF / JET_HALF : radius / SELF_RADIUS);
        return;
      }
      aim.mesh.geometry = FOOTPRINTS[placed.self ? "self" : placed.shape];
      aim.material.baseColor = SHAPE_COLORS[placed.shape];
      put(aim.mesh, placed);
      const size = placed.self ? 1 : placed.size;
      aim.mesh.scale.set(size, 1, size);
    },
    cast(event: CastEvent) {
      const spell = solve(event.mix);
      const size = event.self ? 1 : event.size;
      conjure(event, lookOf(event.mix));
      // the big ones flash too
      if (size > 1) { put(flash(event.shape, 0xffffff, 0.7, 0.16, size, 0.2), event); }
      // blobs of every element in the mix, all over what the spell touched
      const colors = [...event.mix].map((element) => ELEMENT_COLORS[element]);
      const cos = Math.cos(event.angle);
      const sin = Math.sin(event.angle);
      for (let i = 0; i < 14 * size * size; i++) {
        const color = colors[i % colors.length];
        if (!event.self && fromCaster(event.shape)) {
          const far = between(0.6, event.shape === "jet" ? JET_LENGTH : FANS[event.shape].length) * size;
          const turn = event.shape === "jet" ? 0 : between(-1, 1) * FANS[event.shape].half;
          const along = far * Math.cos(turn);
          const aside = event.shape === "jet" ? between(-1, 1) * JET_HALF * size : far * Math.sin(turn);
          puff(color, event.x + cos * along * 0.4 - sin * aside * 0.4, between(0.3, 1), event.y + sin * along * 0.4 + cos * aside * 0.4,
            between(0.1, 0.24) * size, between(0.35, 0.6), (cos * along - sin * aside) * 1.7, between(0, 1.5), (sin * along + cos * aside) * 1.7, 2);
        } else {
          const radius = event.self ? SELF_RADIUS : RADIUS[event.shape as keyof typeof RADIUS] * size;
          const angle = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * radius;
          puff(color, event.cx + Math.cos(angle) * far * 0.5, between(0.3, 0.9), event.cy + Math.sin(angle) * far * 0.5,
            between(0.1, 0.26) * size, between(0.35, 0.65), Math.cos(angle) * far * 1.6, between(1, event.shape === "ring" ? 3.5 : 5), Math.sin(angle) * far * 1.6, event.shape === "ring" ? 0 : 8);
        }
      }
      if (spell.shatter) { burst(0xffffff, event.cx, event.cy, 10, 7, 0.16, 1); }
      if (spell.oops) { for (const color of [0x8e44ec, 0xff5fa2, 0xffc933]) { burst(color, event.cx, event.cy, 8, 9, 0.3, 1); } }
    },
    boom({ kind, x, y, r, hits }: BoomEvent) {
      const { ground, bits, look } = BOOMS[kind];
      if (bits.length === 0) { return; }
      if (kind === "thunder") { grands.zap({ sky: true, points: [[x + 0.8, y], [x, y]], hits: [] }); }
      if (ground) {
        if (kind === "deepfreeze" || kind === "drop") { add("disc", look, { x, y: 0.06, z: y, w: r, life: 0.8, rough: 0.8, order: 1 }); } else { explode(look, x, y, r, kind === "goo" ? 0.4 : 0.5); }
        flash("self", 0xffffff, 0.85, 0.12, r / SELF_RADIUS, 0.2).position.set(x, 0.07, y);
      }
      const big = kind === "popper" || kind === "bang" || kind === "crush";
      for (const color of bits) { burst(color, x, y, Math.ceil((big ? 26 : ground ? 14 : 8) / bits.length), big ? 9 : 6, big ? 0.42 : ground ? 0.28 : 0.16, 0.6); }
      if (kind === "souls") { for (let i = 0; i < 5; i++) { puff(0xf4f1e8, x + between(-0.5, 0.5), 0.5, y + between(-0.5, 0.5), 0.3, 0.9, 0, 3.5, 0); } }
      if (hits.length > 2 && ground) { burst(0xffffff, x, y, 6, 8, 0.2, 1); }
    },
    /** A summoned friend throws something, or licks somebody. */
    act(event: ActEvent, from: { x: number; y: number; z: number }, robe: number) {
      const { kind } = event;
      if (kind === "bones" || kind === "golem") { return; }
      const tongue = kind === "toad";
      const color = tongue ? 0xff5fa2 : kind === "snowmen" ? 0xffffff : kind === "chicken" ? 0xffc933 : ROBES[robe];
      const mesh = new Mesh3D({ geometry: tongue ? cord : lump, material: paint(color), castShadow: false, receiveShadow: false, parent: root });
      const size = kind === "chicken" ? 0.26 : 0.2;
      if (!tongue) { mesh.scale.set(size, kind === "chicken" ? 0.34 : size, size); }
      lobs.push({ mesh, event, from: { ...from }, color, age: 0, tongue });
    },
    /** Something is about to land: the circle fills up until it does. */
    threat(event: ThreatEvent, from: { x: number; z: number }) {
      // a spell shows its own shape, everything else is a circle
      const { placed } = event;
      const shape = placed && !placed.self ? placed.shape : "self";
      const size = placed ? (placed.self ? 1 : placed.size) : event.r / SELF_RADIUS;
      const ring = footprint(shape, DANGER, 0.3);
      const fill = footprint(shape, DANGER, 0.4);
      for (const { mesh } of [ring, fill]) { if (placed) { put(mesh, placed); } else { mesh.position.set(event.x, 0.06, event.y); } }
      ring.mesh.scale.set(size, 1, size);
      fill.mesh.scale.set(0.01, 1, 0.01);
      if (event.from) { from = { x: event.from.x, z: event.from.y }; }
      const goo = event.kind === "goo" || event.kind === "lava" ? new Mesh3D({ geometry: lump, material: paint(event.kind === "goo" ? GOO : 0xff6b2c), castShadow: true, parent: root }) : null;
      const lobbed = event.kind === "lava" ? 0.5 : 0.35;
      goo?.scale.set(lobbed, lobbed, lobbed);
      goo?.position.set(from.x, 1, from.z);
      const rock = event.kind === "meteor" ? [
        add("blob", BOOMS.meteor.look, { x: event.x, y: 20, z: event.y, w: 0.62, wobble: 0.07, order: 5 }),
        add("cone", lookOf("f"), { x: event.x, y: 20, z: event.y, w: ROCK_TAIL, h: 0.6, d: 0.6, flow: -9, rough: 1.4, wobble: 0.05, order: 4, play: (_t, piece) => piece.set({ grow: 1, erode: 0.1 }) }),
      ] : undefined;
      if (rock) { rock[1].mesh.rotation.set(0, 0, -Math.PI / 2 - ROCK_LEAN); }
      threats.push({ size, rock, ring: ring.mesh, fill: fill.mesh, materials: [ring.material, fill.material], goo, event, from: { ...from }, age: 0 });
    },
    /** A bit for each dock that's about to be busy. */
    docks(mask: number) {
      landings.forEach(({ mesh, material }, dock) => {
        mesh.visible = (mask & (1 << dock)) !== 0;
        material.alpha = 0.45 + Math.sin(time * 9) * 0.25;
      });
    },
    shoot(event: ShotEvent) {
      const size = 0.42 * solve(event.mix).size ** 2;
      const look = lookOf(event.mix);
      const angle = Math.atan2(event.ty - event.y, event.tx - event.x);
      const at = { x: event.x, y: 0.9, z: event.y };
      const balls = [
        add("blob", look, { ...at, w: size, wobble: 0.1, glow: 0.15, order: 4 }),
        // the tail, wide end forward
        add("cone", look, { ...at, w: size * 4.5, h: size * 0.9, d: size * 0.9, angle, flow: -9, rough: 1.3, wobble: 0.06, order: 3, erode: 0.1 }),
      ];
      shots.set(event.id, { pieces: balls, event, gone: 0, total: Math.hypot(event.tx - event.x, event.ty - event.y), trail: 0 });
    },
    burstShot(id: number) {
      for (const piece of shots.get(id)?.pieces ?? []) { piece.end(0.08); }
      shots.delete(id);
    },
    slam(x: number, y: number) {
      add("disc", plainLook(0xcfa069), { x, y: 0.06, z: y, w: SLAM_RADIUS, life: 0.7, rough: 1, flow: 1.5, order: 1, play: (t, piece) => piece.set({ grow: ease(t), hollow: rise(t, 0.1) * 0.9, erode: rise(t, 0.4) }) });
      for (let i = 0; i < 26; i++) {
        const angle = (i / 26) * Math.PI * 2;
        puff(0xcfa069, x + Math.cos(angle) * 2, 0.2, y + Math.sin(angle) * 2, between(0.3, 0.6), 0.6, Math.cos(angle) * 6, between(1, 4), Math.sin(angle) * 6, 9);
      }
    },
    splash(x: number, y: number, size = 1) {
      for (let i = 0; i < 14 * size; i++) {
        const angle = (i / (14 * size)) * Math.PI * 2;
        puff(i % 2 ? 0x5fb6b0 : 0xb8f3ff, x, SWAMP_Y, y, between(0.18, 0.4) * size, 0.8, Math.cos(angle) * 2.2, between(5, 8) * Math.sqrt(size), Math.sin(angle) * 2.2, 14);
      }
      this.ripple(x, y, 2.4 * size);
    },
    /** A ring that spreads over the swamp. */
    ripple(x: number, y: number, r: number) {
      add("disc", plainLook(0x5fb6b0), { x, y: SWAMP_Y + 0.1, z: y, w: r, life: 1.5, rough: 0.12, ink: 0, fade: 0.7, order: 1, play: (t, piece) => piece.set({ grow: ease(t), hollow: 0.1 + 0.88 * ease(Math.min(1, t * 1.1)) }) });
    },
    addZone(id: string, kind: string, x: number, y: number, r: number, by = "") {
      if (isGrand(kind)) { grands.start(id, kind, by, x, y, r); return; }
      let mesh: Mesh3D;
      let ground: Piece[];
      const settle = (_t: number, piece: Piece) => piece.set({ grow: ease(Math.min(1, piece.age * 2)) });
      const on = { x, y: 0.045, z: y, w: r, order: 1, flow: 0, play: settle };
      if (kind === "flames") {
        ground = [
          add("disc", lookOf("f"), { ...on, rough: 1, erode: 0.1 }),
          add("column", lookOf("f"), { ...on, w: r * 0.85, h: 1.3, flow: 3.5, rough: 1.7, erode: 0.24, order: 3 }),
        ];
      }
      if (kind === "garden") { ground = [add("disc", lookOf("l"), { ...on, fade: 0.8 })]; }
      if (kind === "star") { ground = [add("disc", plainLook(GOLD, "v"), { ...on, swirl: 3, fade: 0.8 })]; }
      if (kind === "steam") { ground = [add("shell", plainLook(STEAM), { ...on, y: 0.4, w: r * 0.95, h: 1.7, fade: 0.55, rough: 1.4, erode: 0.12, ink: 0.4, order: 4 })]; }
      if (kind === "ice") { ground = [add("disc", lookOf("i"), { ...on, y: 0.075, w: r * 1.02, rough: 0.12, fade: 0.9 })]; }
      if (kind === "star") {
        burst(GOLD, x, y, 12, 4, 0.2, 1);
        mesh = new Mesh3D({ geometry: STAR, material: paint(GOLD), castShadow: true, parent: root });
        mesh.scale.set(0.7, 0.7, 0.7);
      }
      if (kind === "decoy") { burst(ELEMENT_COLORS.v, x, y, 10, 3, 0.25, 1); }
      zones.set(id, { kind, x, y, r, mesh, ground, next: 0 });
    },
    removeZone(id: string) {
      grands.stop(id);
      const zone = zones.get(id);
      if (zone?.kind === "decoy") { burst(ELEMENT_COLORS.v, zone.x, zone.y, 14, 4, 0.3, 1); }
      if (zone?.kind === "star") { for (const element of ELEMENTS) { burst(ELEMENT_COLORS[element], zone.x, zone.y, 4, 7, 0.25, 1); } }
      zone?.mesh?.destroy();
      for (const piece of zone?.ground ?? []) { piece.end(); }
      zones.delete(id);
    },
    /** `aimOf` tells where a wizard stands and points, for beams. `me` is whose casts are prepared here. */
    update(dt: number, aimOf: Aim, me = "") {
      time += dt;
      preparations.update(dt, aimOf(me));
      pieces.update(dt);
      grands.update(dt, aimOf);
      for (let i = lobs.length - 1; i >= 0; i--) {
        const { mesh, event, from, color, tongue } = lobs[i];
        lobs[i].age += dt;
        const t = lobs[i].age / (tongue ? 0.4 : event.seconds);
        if (t >= 1) {
          mesh.destroy();
          lobs.splice(i, 1);
          continue;
        }
        if (tongue) {
          // out and back in
          const [dx, dz] = [event.x - from.x, event.y - from.z];
          const long = Math.max(0.05, Math.hypot(dx, dz) * Math.sin(t * Math.PI));
          const turn = Math.atan2(dz, dx);
          mesh.position.set(from.x + (Math.cos(turn) * long) / 2, 0.85, from.z + (Math.sin(turn) * long) / 2);
          mesh.rotation.set(0, -turn, Math.PI / 2);
          mesh.scale.set(1, long, 1);
          continue;
        }
        mesh.position.set(from.x + (event.x - from.x) * t, from.y * (1 - t) + 0.3 + 5 * t * (1 - t) * (event.kind === "chicken" ? 0 : 1), from.z + (event.y - from.z) * t);
        if (Math.random() < dt * 30) { puff(color, mesh.position.x, mesh.position.y, mesh.position.z, 0.1, 0.3); }
      }
      for (let i = threats.length - 1; i >= 0; i--) {
        const threat = threats[i];
        threat.age += dt;
        const { event, from, goo } = threat;
        const t = Math.min(1, threat.age / event.seconds);
        const size = Math.max(0.01, threat.size * t);
        threat.fill.scale.set(size, 1, size);
        goo?.position.set(from.x + (event.x - from.x) * t, 1 - t + 12 * t * (1 - t), from.z + (event.y - from.z) * t);
        for (const [i, piece] of (threat.rock ?? []).entries()) {
          const up = (1 - t) * 17 + i * ROCK_TAIL;
          piece.mesh.position.set(event.x + Math.sin(ROCK_LEAN) * up, 0.4 + Math.cos(ROCK_LEAN) * up, event.y);
          if (t === 1) { piece.end(0.05); }
        }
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
        const [ball, tail] = shot.pieces;
        ball.mesh.position.set(px, 0.9, pz);
        const { x: long } = tail.mesh.scale;
        const angle = -tail.mesh.rotation.y;
        // it can't be longer than the way it came
        tail.set({ hollow: Math.max(0, 1 - (shot.gone + 0.2) / long) });
        tail.mesh.position.set(px - Math.cos(angle) * long, 0.9, pz - Math.sin(angle) * long);
        shot.trail -= dt;
        if (shot.trail <= 0) {
          shot.trail = 0.05;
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
