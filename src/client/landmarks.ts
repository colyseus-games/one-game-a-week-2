import { Container3D, CylinderGeometry, IcosahedronGeometry, Mesh3D, TorusGeometry, type BaseMaterial3D, type Geometry3D } from "@pixi/3d";
import type { Element } from "../shared/spells.js";
import { ELEMENT_COLORS, glow, INK, toon } from "./models.js";
import { box } from "./scene.js";

const CREAM = 0xf4f1e8;
const GOLD = 0xffc933;
const ball = new IcosahedronGeometry({ radius: 1, detail: 3 });
const rock = new IcosahedronGeometry({ radius: 1, detail: 0 });
const drum = new CylinderGeometry({ radiusTop: 1, radiusBottom: 1, height: 1, radialSegments: 20 });
const hill = new CylinderGeometry({ radiusTop: 0.38, radiusBottom: 1, height: 1, radialSegments: 14 });
const hoop = new TorusGeometry({ radius: 1, tube: 0.13 });
const slab = box(1, 1, 1);

const paints = new Map<string, BaseMaterial3D>();
function paint(kind: "toon" | "flat" | "glow", color: number) {
  const key = `${kind}${color}`;
  if (!paints.has(key)) { paints.set(key, kind === "glow" ? glow(color) : toon(color, kind === "flat" ? { flatShading: true } : {})); }
  return paints.get(key);
}

type Triple = [x: number, y: number, z: number];
/** [shape, how it's painted, color, where, size, turned] */
type Part = [Geometry3D, "toon" | "flat" | "glow", number, Triple, Triple, Triple?];
const around = (count: number, part: (angle: number, i: number) => Part) => Array.from({ length: count }, (_, i) => part((i / count) * Math.PI * 2, i));

/** What every land is known for, about 2.5 m tall. */
const LANDMARKS: Record<Element, Part[]> = {
  // a small volcano
  f: [[hill, "toon", 0x5a3040, [0, 0.75, 0], [0.95, 1.5, 0.95]], [drum, "glow", 0xff6b2c, [0, 1.5, 0], [0.33, 0.1, 0.33]], [ball, "glow", GOLD, [0.05, 1.55, 0], [0.18, 0.18, 0.18]],
    [ball, "glow", 0xff6b2c, [0.3, 1.1, 0.42], [0.12, 0.42, 0.1], [0.4, 0, -0.35]], [ball, "glow", 0xff6b2c, [-0.38, 0.85, 0.46], [0.1, 0.5, 0.1], [0.4, 0, 0.35]]],
  // a fountain
  w: [[drum, "toon", 0xc99a5b, [0, 0.2, 0], [0.9, 0.4, 0.9]], [drum, "glow", 0x2e9bff, [0, 0.41, 0], [0.76, 0.06, 0.76]], [drum, "toon", 0xe0b878, [0, 0.8, 0], [0.18, 0.9, 0.18]],
    [drum, "toon", 0xc99a5b, [0, 1.3, 0], [0.5, 0.18, 0.5]], [ball, "glow", 0x7cc4ff, [0, 1.5, 0], [0.34, 0.45, 0.34]]],
  // crystals
  i: [[rock, "toon", 0xb8f3ff, [0, 1, 0], [0.42, 1.5, 0.42]], [rock, "toon", 0x8fd8f5, [0.5, 0.6, 0.15], [0.3, 0.95, 0.3], [0, 0.5, -0.45]], [rock, "toon", 0xe6fbff, [-0.48, 0.55, 0.2], [0.28, 0.9, 0.28], [0.1, 1, 0.5]],
    [rock, "toon", 0x8fd8f5, [0.1, 0.4, 0.5], [0.24, 0.65, 0.24], [0.5, 0, 0]]],
  // a flower the size of a tree
  l: [[drum, "toon", 0x2f9c4a, [0, 0.95, 0], [0.11, 1.9, 0.11]], [ball, "toon", 0x43bb58, [0.4, 0.7, 0], [0.42, 0.1, 0.22], [0, 0, 0.5]], [ball, "toon", 0x43bb58, [-0.4, 0.45, 0], [0.42, 0.1, 0.22], [0, 0, -0.5]],
    ...around(7, (a): Part => [ball, "toon", 0xff5fa2, [Math.cos(a) * 0.52, 2 + Math.sin(a) * 0.45, -Math.sin(a) * 0.26], [0.36, 0.3, 0.14], [-0.5, 0, 0]]),
    [ball, "toon", GOLD, [0, 2.03, 0.08], [0.32, 0.3, 0.22], [-0.5, 0, 0]]],
  // a shield nobody can lift
  s: [[slab, "flat", 0x9a94bc, [0, 0.2, 0], [1.2, 0.4, 0.8]], [drum, "toon", GOLD, [0, 1.25, 0], [0.88, 0.2, 0.88], [Math.PI / 2 - 0.25, 0, 0]], [drum, "toon", 0x3f6aa5, [0, 1.28, 0.1], [0.64, 0.12, 0.64], [Math.PI / 2 - 0.25, 0, 0]],
    [ball, "toon", GOLD, [0, 1.31, 0.17], [0.24, 0.24, 0.18]]],
  // somebody's grave, and somebody's at home
  d: [[slab, "flat", 0x3e3557, [0, 0.12, 0], [1.4, 0.24, 0.8]], [slab, "flat", 0x8f89ac, [0, 0.8, 0], [1.05, 1.2, 0.32]], [drum, "toon", 0x8f89ac, [0, 1.38, 0], [0.52, 0.32, 0.52], [Math.PI / 2, 0, 0]],
    [ball, "glow", 0x9b4dff, [-0.2, 1.3, 0.17], [0.11, 0.14, 0.05]], [ball, "glow", 0x9b4dff, [0.2, 1.3, 0.17], [0.11, 0.14, 0.05]]],
  // it's looking at you, or is it
  v: [[hill, "toon", 0x8e5ad6, [0, 0.45, 0], [0.62, 0.9, 0.62]], [ball, "toon", CREAM, [0, 1.5, 0], [0.7, 0.62, 0.62]], [ball, "glow", 0xff5fc8, [0, 1.62, 0.44], [0.34, 0.34, 0.2]], [ball, "glow", INK, [0, 1.68, 0.6], [0.16, 0.18, 0.08]],
    [hoop, "toon", GOLD, [0, 1.5, 0], [0.95, 0.95, 0.95], [0.35, 0, 0.25]]],
  // a lightning rod that has seen things
  t: [[hill, "toon", 0x3b4a66, [0, 0.3, 0], [0.75, 0.6, 0.75]], [drum, "toon", 0xb9743c, [0, 1.3, 0], [0.09, 1.7, 0.09]], ...[0.9, 1.3, 1.7].map((y, i): Part => [hoop, "toon", 0xe0a458, [0, y, 0], [0.42 - i * 0.09, 0.5, 0.42 - i * 0.09]]),
    [ball, "glow", 0xffe94a, [0, 2.3, 0], [0.28, 0.28, 0.28]]],
  // stones on stones on stones
  e: [[rock, "toon", 0xa8623c, [0, 0.45, 0], [0.9, 0.55, 0.85]], [rock, "toon", 0xc98048, [0.08, 1.2, 0], [0.64, 0.42, 0.6], [0, 0.7, 0.1]], [rock, "toon", 0xa8623c, [-0.05, 1.8, 0], [0.45, 0.34, 0.42], [0, 1.6, -0.12]],
    [rock, "toon", 0xe0a868, [0.02, 2.28, 0], [0.27, 0.24, 0.26], [0, 0.3, 0.1]]],
  // nothing, floating
  o: [[rock, "toon", 0x3d3478, [0, 0.2, 0], [0.8, 0.35, 0.75]], [ball, "glow", 0x140a33, [0, 1.5, 0], [0.55, 0.55, 0.55]], [hoop, "glow", 0xb0a4ff, [0, 1.5, 0], [0.88, 0.88, 0.88], [0.45, 0, 0.3]],
    [rock, "toon", 0x6a5cc8, [0.75, 0.95, 0.1], [0.14, 0.14, 0.14]], [rock, "toon", 0x6a5cc8, [-0.7, 2.05, 0], [0.17, 0.17, 0.17]]],
};
const CHEST: Part[] = [
  [slab, "flat", 0x9a5a34, [0, 0.32, 0], [1.15, 0.6, 0.75]], [drum, "toon", 0xb9743c, [0, 0.62, 0], [0.375, 1.15, 0.36], [0, 0, Math.PI / 2]],
  ...[-0.42, 0.42].map((x): Part => [drum, "toon", GOLD, [x, 0.62, 0], [0.4, 0.14, 0.39], [0, 0, Math.PI / 2]]),
  [slab, "flat", GOLD, [0, 0.6, 0.38], [0.3, 0.34, 0.12]], [ball, "glow", INK, [0, 0.58, 0.45], [0.06, 0.09, 0.04]],
];

function build(parent: Container3D, parts: Part[]) {
  const model = new Container3D({ parent });
  for (const [geometry, kind, color, [x, y, z], size, turned = [0, 0, 0]] of parts) {
    const mesh = new Mesh3D({ geometry, material: paint(kind, color), position: { x, y, z }, castShadow: kind !== "glow", parent: model });
    mesh.scale.set(...size);
    mesh.rotation.set(...turned);
  }
  return model;
}
export const makeLandmark = (parent: Container3D, element: string) => build(parent, LANDMARKS[element as Element] ?? LANDMARKS.e);
export const makeChest = (parent: Container3D) => build(parent, CHEST);
/** The colors a landmark breaks into. */
export const lumpsOf = (element: string) => (LANDMARKS[element as Element] ?? LANDMARKS.e).map(([, , color]) => color);
export const sparkOf = (element: string) => ELEMENT_COLORS[element] ?? CREAM;
