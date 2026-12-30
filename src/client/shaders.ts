import { FlatMaterial, Geometry3D, IcosahedronGeometry, Mesh3D, type Container3D, type ShaderBit } from "@pixi/3d";
import { ELEMENTS } from "../shared/spells.js";
import { ELEMENT_COLORS, INK } from "./models.js";

/**
 * One shader draws every spell. The main element picks the pattern it's made of, the form says where it is, and up to
 * two more elements run through it as streaks. Everything is cut out of noise in three flat tones with an ink edge.
 *
 * `grow` and `hollow` run from 0 to 1: how far it has spread, and how far it has opened up again behind that.
 * `erode` eats it away from 0 to 1.
 */
const COMMON = `
float spellHash(vec2 p) {
  vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
  vec3 r = q + dot(q, q.yzx + 33.33);
  return fract((r.x + r.y) * r.z);
}
float spellNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(spellHash(i), spellHash(i + vec2(1.0, 0.0)), u.x), mix(spellHash(i + vec2(0.0, 1.0)), spellHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float spellFbm(vec2 p) {
  return spellNoise(p) * 0.55 + spellNoise(p * 2.03 + 17.0) * 0.3 + spellNoise(p * 4.1 + 5.0) * 0.15;
}
vec2 spellCells(vec2 p, float t) {
  vec2 cell = floor(p);
  vec2 f = fract(p);
  float near = 8.0;
  float next = 8.0;
  for (int i = -1; i <= 1; i++) {
    for (int j = -1; j <= 1; j++) {
      vec2 g = vec2(float(i), float(j));
      float h = spellHash(cell + g);
      float k = spellHash(cell + g + 57.0);
      vec2 d = g + vec2(0.5 + 0.38 * sin(t + h * 6.28), 0.5 + 0.38 * cos(t + k * 6.28)) - f;
      float far = length(d);
      if (far < near) { next = near; near = far; } else { if (far < next) { next = far; } }
    }
  }
  return vec2(near, next);
}
float spellHex(vec2 p) {
  vec2 s = vec2(1.0, 1.7320508);
  vec2 a = (fract(p / s) - 0.5) * s;
  vec2 b = (fract(p / s + 0.5) - 0.5) * s;
  vec2 g = abs(a);
  if (dot(b, b) < dot(a, a)) { g = abs(b); }
  return max(dot(g, s * 0.5), g.x) * 2.0;
}
float spellPattern(vec2 p, float style, float t) {
  if (style < 0.5) {
    float warp = spellFbm(p * 0.9 + vec2(0.0, 0.0 - t * 1.5));
    return smoothstep(0.18, 0.85, spellFbm(p * 1.5 + vec2(warp * 1.6, warp - t * 2.6)));
  }
  if (style < 1.5) {
    vec2 c = spellCells(p * 1.1 + vec2(spellNoise(p + t) * 0.5, 0.0), t * 3.0);
    return smoothstep(1.05, 0.1, c.y - c.x) * 0.55 + smoothstep(0.75, 0.95, spellFbm(p * 1.3 - t) + 0.25) * 0.5;
  }
  if (style < 2.5) {
    vec2 c = spellCells(p * 1.25, 1.0);
    return fract(c.x * 1.3 + spellHash(floor(p * 1.25)) * 0.12) * 0.55 + (1.0 - smoothstep(0.03, 0.12, c.y - c.x)) * 0.6;
  }
  if (style < 3.5) {
    vec2 c = spellCells(p * 1.35 + vec2(0.0, 0.0 - t * 0.9), t);
    return (1.0 - smoothstep(0.12, 0.34, c.x)) * 0.8 + spellNoise(p * 1.2 - t) * 0.42 + 0.1;
  }
  if (style < 4.5) {
    return smoothstep(0.78, 0.95, spellHex(p * 1.25)) * 0.75 + spellNoise(p * 0.7 + t * 1.5) * 0.45;
  }
  if (style < 5.5) {
    float warp = spellFbm(p * 0.8 + t * 0.6);
    return smoothstep(0.25, 0.8, spellFbm(vec2(p.x * 0.7 + warp * 3.0, p.y * 1.3 - warp * 2.0 + t)));
  }
  if (style < 6.5) { return 0.5 + 0.48 * sin(p.x * 3.0 + spellFbm(p * 0.7 + t * 0.4) * 5.0 + t * 4.0); }
  if (style < 7.5) {
    float vein = abs(spellFbm(p * 1.1 + vec2(floor(t * 11.0) * 3.7, 0.0)) - 0.5);
    return 1.0 - smoothstep(0.01, 0.13, vein) * 0.75;
  }
  if (style < 8.5) {
    vec2 c = spellCells(p * 0.95, 1.0);
    return smoothstep(0.03, 0.12, c.y - c.x) * (0.42 + 0.42 * spellNoise(floor(p * 2.4) * 1.7));
  }
  vec2 c = spellCells(p * 1.5 + vec2(t * 0.25, 0.0), t * 0.4);
  return (1.0 - smoothstep(0.05, 0.17, c.x)) + spellFbm(p * 0.7 - t * 0.5) * 0.5;
}
`;

/** The forms, and the number each has in the shader. */
const MODES = { disc: 0, strip: 1, fan: 2, crescent: 3, tube: 4, cone: 4, shell: 5, dome: 5, blob: 6, column: 7, funnel: 8 };
export type Form = keyof typeof MODES;

const PAINT = `{
  vec3 at = vSpell * material.extent;
  float mode = material.mode;
  float t = uTime + material.seed;
  float facing = abs(dot(normalize(normal), vec3(0.0, 0.819, 0.574)));
  float cover = 1.0;
  float core = 0.0;
  float body = 1.0;
  vec2 q = vec2(at.x + at.z * 0.55, at.z * 0.45 - at.y);
  if (mode < 0.5) {
    float r = length(vSpell.xz);
    float size = material.extent.x;
    float turn = material.swirl * (1.2 - r) + material.swirl * t * 0.35;
    vec2 plane = vec2(at.x * cos(turn) - at.z * sin(turn), at.x * sin(turn) + at.z * cos(turn));
    q = plane - plane / (0.3 + length(plane)) * material.flow * material.grow;
    cover = min((material.grow - r) * size * 2.0, (r - material.hollow) * size * 2.0 + step(material.hollow, 0.001) * 9.0);
    core = 0.18 * (1.0 - r);
  }
  if (mode > 0.5 && mode < 1.5) {
    q = vec2(at.z * 1.2, at.x * 0.45 - t * material.flow);
    cover = min(min((material.grow - vSpell.x) * material.extent.x, (vSpell.x - material.hollow) * material.extent.x + 0.3), (1.0 - abs(vSpell.z)) * material.extent.z * 2.0);
    core = 0.3 * (1.0 - abs(vSpell.z));
  }
  if (mode > 1.5 && mode < 3.5) {
    float r = length(vSpell.xz);
    float a = atan(vSpell.z, vSpell.x) / material.span;
    float size = material.extent.x;
    if (mode < 2.5) {
      q = vec2(a * 4.0, r * size * 0.8 - t * material.flow);
      cover = min(min((material.grow - r) * size * 1.5, (r - material.hollow) * size * 1.5 + 0.3), (1.0 - abs(a)) * (r + 0.05) * size);
      core = 0.25 * (1.0 - r);
    } else {
      float s = a * 0.5 + 0.5;
      float thin = sin(3.14159 * clamp((s - material.hollow) / max(0.05, material.grow - material.hollow), 0.0, 1.0));
      q = vec2(s * 5.0 - t * material.flow, r * size);
      cover = min((0.98 - r) * size * 2.5, (r - 0.98 + 0.55 * thin) * size * 2.5);
      cover = min(cover, thin * 4.0 - 0.3);
      core = 0.5 * smoothstep(0.7, 0.95, r);
    }
  }
  if (mode > 3.5 && mode < 4.5) {
    q = vec2(at.z * 1.1 + at.y * 0.8, at.x * 0.45 - t * material.flow);
    cover = min((material.grow - vSpell.x) * material.extent.x, (vSpell.x - material.hollow) * material.extent.x + 0.35);
    core = facing * 0.35 - 0.1;
  }
  if (mode > 4.5 && mode < 5.5) {
    body = 0.32 + 0.6 * smoothstep(0.62, 0.2, facing);
    core = 0.25 * smoothstep(0.5, 0.1, facing);
  }
  if (mode > 5.5 && mode < 6.5) { core = facing * 0.5 - 0.22; }
  if (mode > 6.5 && mode < 7.5) {
    q = vec2(at.x * 1.6 + at.z * 0.3, at.y * 0.55 - t * material.flow);
    cover = (material.grow - vSpell.y) * 1.6 + (1.0 - vSpell.y) * 0.25;
    body = 0.85 - 0.45 * vSpell.y;
  }
  if (mode > 7.5) {
    float around = atan(vSpell.z, vSpell.x);
    float band = 0.5 + 0.5 * sin(around * 2.0 + vSpell.y * 15.0 - t * material.flow * 5.0);
    q = vec2(around * 1.5 - t * material.flow * 2.0, at.y * 1.2);
    cover = min(band * 1.7 - 1.25 + material.span, (material.grow - vSpell.y) * 3.0);
    core = band * 0.25;
  }
  float n = spellPattern(q * material.scale + material.seed, material.style, t);
  float m = spellFbm(q * material.scale * 0.8 + vec2(material.seed + 31.0, t * 0.5));
  float f = min(cover, 1.0) + (n - 0.5) * material.rough - material.erode * 1.7;
  float value = clamp(n, 0.0, 1.0) + core + material.glow;
  float edge = max(fwidth(value), 0.02);
  float low = smoothstep(0.36 - edge, 0.36 + edge, value);
  float high = smoothstep(0.7 - edge, 0.7 + edge, value);
  vec3 color = mix(mix(material.deep.rgb, material.tone.rgb, low), material.light.rgb, high);
  float mEdge = max(fwidth(m), 0.02);
  color = mix(color, mix(material.second.rgb, material.light.rgb, high * 0.7), smoothstep(0.56 - mEdge, 0.56 + mEdge, m) * material.second.a);
  color = mix(color, mix(material.third.rgb, material.light.rgb, high * 0.7), smoothstep(0.41 + mEdge, 0.41 - mEdge, m) * material.third.a);
  float soft = max(fwidth(f), 0.015);
  float line = smoothstep(0.11 + soft, 0.11, f);
  if (mode > 3.5 && mode < 7.0) { line = max(line, smoothstep(0.3, 0.24, facing) * material.ink); }
  color = mix(color, material.outline.rgb, line * material.ink);
  albedo = decodeColor(color);
  alpha = smoothstep(0.0, soft, f) * material.fade * mix(body, 0.95, max(line * material.ink, high * 0.6));
}`;

const BEND = `{
  float sway = uTime + material.seed;
  vec3 wave = normal * (sin(position.x * 7.0 + sway * 9.0) + sin(position.y * 6.0 - sway * 7.0) + sin(position.z * 8.0 + sway * 8.0)) * material.wobble;
  vec3 bend = vec3(sin(position.y * 4.0 - sway * 5.0), 0.0, cos(position.y * 4.0 - sway * 5.0)) * material.bend * position.y;
  position = vec4(position.xyz + wave + bend, 1.0);
}`;

/** The shader is written once, in the part of GLSL that has a word for word translation. WebGPU gets that. */
const toWgsl = (code: string) => code
  .replace(/^(float|vec2) (\w+)\((.*?)\) \{/gm, (_, type, name, args) =>
    `fn ${name}(${args.replace(/(float|vec2) (\w+)/g, (_: string, each: string, arg: string) => `${arg}: ${each}`)}) -> ${type} {`)
  .replace(/\b(?:float|int|vec[234]) (\w+) =/g, "var $1 =")
  .replace(/(?<!> |: )\bfloat\(/g, "f32(")
  .replace(/\bfloat\b/g, "f32")
  .replace(/\bvec([234])\b/g, "vec$1<f32>")
  .replace(/\batan\(/g, "atan2(")
  .replace(/\bvSpell\b/g, "input.vSpell")
  .replace(/\buTime\b/g, "global.uTime");

const spellBit: ShaderBit = {
  name: "spell",
  interStage: { vSpell: "vec3<f32>" },
  bindings: {
    material: {
      deep: "vec4<f32>", tone: "vec4<f32>", light: "vec4<f32>", second: "vec4<f32>", third: "vec4<f32>", outline: "vec4<f32>",
      extent: "vec3<f32>", mode: "f32", style: "f32", scale: "f32", grow: "f32", hollow: "f32", erode: "f32", fade: "f32", flow: "f32",
      swirl: "f32", rough: "f32", glow: "f32", ink: "f32", span: "f32", seed: "f32", wobble: "f32", bend: "f32",
    },
  },
  gpu: { header: toWgsl(COMMON), vertex: { beforeTransform: toWgsl(BEND), end: "output.vSpell = input.aPosition.xyz;" }, fragment: { material: toWgsl(PAINT) } },
  gl: { header: COMMON, vertex: { beforeTransform: BEND, end: "vSpell = aPosition.xyz;" }, fragment: { material: PAINT } },
} as ShaderBit;

const rgba = (color: number, alpha = 1) => [(color >> 16) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255, alpha];
function blend(from: number, to: number, share: number) {
  const part = (shift: number) => Math.round(((from >> shift) & 255) * (1 - share) + ((to >> shift) & 255) * share) << shift;
  return part(16) | part(8) | part(0);
}
/** The pattern of each element, and its tones where lighter and darker aren't enough. A new element gets fire's. */
const STYLES: Record<string, number> = { f: 0, w: 1, i: 2, l: 3, s: 4, d: 5, v: 6, t: 7, e: 8, o: 9 };
const TONES: Record<string, [deep: number, light: number]> = {
  f: [0xd8301e, 0xffe066], w: [0x1b5fd0, 0xd4f5ff], i: [0x6cc4f0, 0xffffff], l: [0x21b866, 0xf6ffc2],
  s: [0xe8920e, 0xfffbd8], d: [0x43198c, 0xe9ccff], v: [0xc944b4, 0xfff0a8],
  t: [0xe0a010, 0xffffff], e: [0x6e4335, 0xe8b87a], o: [0x140a33, 0xcfd2ff],
};

export interface Look { style: number; deep: number; main: number; light: number; second?: number; third?: number; }
/** The most common element of a mix makes the spell, the others are streaks in it. */
export function lookOf(mix: string): Look {
  const count = (element: string) => mix.split(element).length;
  const [first, second, third] = ELEMENTS.filter((element) => mix.includes(element)).sort((a, b) => count(b) - count(a));
  const main = ELEMENT_COLORS[first];
  const [deep, light] = TONES[first] ?? [blend(main, INK, 0.4), blend(main, 0xffffff, 0.7)];
  return { style: STYLES[first] ?? 0, deep, main, light, second: ELEMENT_COLORS[second], third: ELEMENT_COLORS[third] };
}
/** The same for something that isn't made of elements. */
export const plainLook = (color: number, element = "f"): Look => ({ style: STYLES[element], deep: blend(color, INK, 0.4), main: color, light: blend(color, 0xffffff, 0.7) });

export interface Knobs {
  grow?: number; hollow?: number; erode?: number; fade?: number; flow?: number; swirl?: number; scale?: number;
  /** How ragged its edges are, how bright it is, and whether it has an ink edge. */
  rough?: number; glow?: number; ink?: number;
  /** Half the angle of a fan, in radians. For a funnel, how closed it is: 1 is two bands, 2 no gaps. */
  span?: number;
  wobble?: number; bend?: number;
}
/** What the shader draws with, for a mesh of any shape. */
export function spellMaterial(form: Form, look: Look, knobs: Knobs = {}): FlatMaterial {
  const material = new FlatMaterial({ alphaMode: "blend", doubleSided: form === "column" || form === "funnel" || form === "tube" || form === "cone", extraBits: [spellBit] });
  Object.assign(material.data, {
    deep: rgba(look.deep), tone: rgba(look.main), light: rgba(look.light), outline: rgba(INK),
    second: rgba(look.second ?? 0, look.second === undefined ? 0 : 1), third: rgba(look.third ?? 0, look.third === undefined ? 0 : 1),
    extent: [1, 1, 1], mode: MODES[form], style: look.style, seed: Math.random() * 40,
    grow: 1, hollow: 0, erode: 0, fade: 1, flow: 2, swirl: 0, scale: 1, rough: 0.5, glow: 0, ink: 1, span: 1, wobble: 0, bend: 0, ...knobs,
  });
  return material;
}

/** Points in rows, joined into a skin. Every row has the same number of points. */
function skin(rows: { point: number[]; normal: number[] }[][]): Geometry3D {
  const wide = rows[0].length;
  const all = rows.flat();
  const indices: number[] = [];
  for (let row = 0; row < rows.length - 1; row++) {
    for (let i = 0; i < wide - 1; i++) {
      const a = row * wide + i;
      indices.push(a, a + wide, a + 1, a + 1, a + wide, a + wide + 1);
    }
  }
  return new Geometry3D({
    positions: new Float32Array(all.flatMap(({ point }) => point)), normals: new Float32Array(all.flatMap(({ normal }) => normal)), indices: new Uint16Array(indices),
  });
}
const steps = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** Around +Y, 0 to 1 high. `radius` is for each height. */
const turned = (radius: (y: number) => number, rows: number) => skin(steps(rows).map((y) => steps(28).map((s) => {
  const [c, z] = [Math.cos(s * Math.PI * 2), -Math.sin(s * Math.PI * 2)];
  return { point: [c * radius(y), y, z * radius(y)], normal: [c, 0, z] };
})));
/** Along +X, 0 to 1 long. */
const along = (radius: (x: number) => number) => skin(steps(16).map((x) => steps(16).map((s) => {
  const [y, z] = [Math.cos(s * Math.PI * 2), Math.sin(s * Math.PI * 2)];
  return { point: [x, y * radius(x), z * radius(x)], normal: [0, y, z] };
})));
const up = [0, 1, 0];
const round = skin(steps(3).map((r) => steps(40).map((s) => ({ point: [Math.cos(s * Math.PI * 2) * r, 0, -Math.sin(s * Math.PI * 2) * r], normal: up }))));

/** All a meter in size, so a mesh's scale is its size in meters. */
const GEOMETRIES: Record<Form, Geometry3D> = {
  disc: round, fan: round, crescent: round,
  strip: skin([0, 1].map((x) => [1, -1].map((z) => ({ point: [x, 0, z], normal: up })))),
  tube: along((x) => Math.min(1, 0.55 + x * 1.5)),
  cone: along((x) => 0.06 + 0.94 * x),
  shell: new IcosahedronGeometry({ radius: 1, detail: 3 }),
  blob: new IcosahedronGeometry({ radius: 1, detail: 3 }),
  dome: skin(steps(8).map((v) => steps(28).map((s) => {
    const [r, y] = [Math.cos((v * Math.PI) / 2), Math.sin((v * Math.PI) / 2)];
    const point = [Math.cos(s * Math.PI * 2) * r, y, -Math.sin(s * Math.PI * 2) * r];
    return { point, normal: point };
  }))),
  column: turned(() => 1, 6),
  funnel: turned((y) => 0.16 + 0.84 * y * y, 14),
};

export interface Piece {
  mesh: Mesh3D; age: number;
  set(knobs: Knobs): void;
  size(x: number, y?: number, z?: number): void;
  /** Lets it fade, from wherever it is. */
  end(seconds?: number): void;
}
interface Options extends Knobs {
  x: number; y?: number; z: number;
  /** Meters in each direction. `h` and `d` are the same as `w` when left out. */
  w: number; h?: number; d?: number;
  /** The simulation's angle: 0 is +X. */
  angle?: number;
  /** Seconds, or forever until `end()`. */
  life?: number;
  order?: number;
  /** Every frame, with `t` from 0 to 1 over its life. Without it, it spreads fast and erodes in the second half. */
  play?: (t: number, piece: Piece, dt: number) => void;
}

const ease = (t: number) => 1 - (1 - t) ** 4;
const rise = (t: number, from: number, to = 1) => Math.max(0, Math.min(1, (t - from) / (to - from)));

/** Pieces of spells on their way through their short lives. */
export function createPieces(root: Container3D) {
  const live: { piece: Piece; material: FlatMaterial; life: number; play: Options["play"]; ending: number; ends: number }[] = [];
  return {
    ease, rise,
    add(form: Form, look: Look, { x, y = 0, z, w, h = w, d = w, angle = 0, life = Infinity, order = 2, play, ...knobs }: Options): Piece {
      const material = spellMaterial(form, look, knobs);
      const mesh = new Mesh3D({ geometry: GEOMETRIES[form], material, castShadow: false, receiveShadow: false, renderOrder: order, position: { x, y, z }, parent: root });
      mesh.rotation.y = -angle;
      const piece: Piece = {
        mesh, age: 0,
        set: (each) => { Object.assign(material.data, each); },
        size(x, y = x, z = x) {
          mesh.scale.set(x, y, z);
          material.data.extent = [x, y, z];
        },
        end(seconds = 0.35) { if (entry.ends === 0) { entry.ends = seconds; } },
      };
      const entry = {
        piece, material, life, ending: 0, ends: 0,
        play: play ?? (life === Infinity ? undefined : (t: number) => { piece.set({ grow: ease(Math.min(1, t * 1.6)), erode: rise(t, 0.3) }); }),
      };
      piece.size(w, h, d);
      entry.play?.(0, piece, 0);
      live.push(entry);
      return piece;
    },
    update(dt: number) {
      for (let i = live.length - 1; i >= 0; i--) {
        const entry = live[i];
        const { piece, material, life, play } = entry;
        piece.age += dt;
        play?.(life === Infinity ? 0 : Math.min(1, piece.age / life), piece, dt);
        if (entry.ends > 0) {
          entry.ending += dt / entry.ends;
          piece.set({ erode: Math.min(1, entry.ending) });
        }
        if (piece.age < life && entry.ending < 1) { continue; }
        piece.mesh.destroy();
        material.destroy();
        live.splice(i, 1);
      }
    },
  };
}
export type Pieces = ReturnType<typeof createPieces>;
