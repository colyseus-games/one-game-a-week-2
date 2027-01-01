import { FlatMaterial, Mesh3D, Model3D, type BaseMaterial3D, type Container3D, type Scene3DSource, type ShaderBit } from "@pixi/3d";
import { ToonMaterial } from "@pixi/3d/extras";
import { Assets, type ColorSource } from "pixi.js";
import type { Paint } from "../shared/biomes.js";
import { ELEMENTS, ELEMENT_RULES } from "../shared/spells.js";

export const INK = 0x1e1430;
/** Those of the players, then one for the wizard of every element. */
export const ROBES: number[] = [0x8e44ec, 0xffc933, 0xff5fa2, 0xf4f1e8, ...ELEMENTS.map((element) => ELEMENT_RULES[element].color)];
const TRIMS = [0xffc933, 0x8e44ec, 0xf4f1e8, 0xff5fa2, ...ELEMENTS.map(() => INK)];
export const robeOf = (element: string) => 4 + ELEMENTS.indexOf(element as any);
export const ELEMENT_COLORS: Record<string, number> = Object.fromEntries(ELEMENTS.map((element) => [element, ELEMENT_RULES[element].color]));

const NAMES = [
  "wizard", "bogling", "shellback", "popper", "spitter", "grumblestump", "cauldron",
  "treeA", "treeB", "rockA", "rockB", "stump", "mushroom", "bush", "grass", "lily", "log",
  "barrel", "pillar", "wall", "hut", "bones", "toad", "chicken", "snowman", "golem",
  "flower", "glowcap", "reed", "butterfly", "froglet", "fish", "gaze",
] as const;
export type ModelName = (typeof NAMES)[number];

/** Two-step shading, with the ink outline that the view's `OutlinePass` draws. */
export const toon = (baseColor: ColorSource, options = {}) =>
  new ToonMaterial({ baseColor, bands: 1, specularSize: -1, rimIntensity: 0, ...options });

/** Fire, eyes and spells glow: one bright color that light and shadow leave alone. */
export const glow = (baseColor: ColorSource, options = {}) =>
  new FlatMaterial({ baseColor, passes: { outline: true }, ...options });

const sources = new Map<ModelName, Scene3DSource>();
const materials = new Map<string, BaseMaterial3D>();

/** Thin leaves would be nothing but ink. */
const THIN = ["bush", "grass", "lily", "flower", "reed", "butterfly"];

/**
 * How far the wind moves each plant, in meters at a meter high: twice as high is four times as far. The wind goes over
 * the island in waves, and leaves rustle on top of that. WGSL and GLSL only differ in how they name things.
 */
const WIND: Partial<Record<ModelName, number>> = { treeA: 0.017, treeB: 0.015, bush: 0.13, grass: 0.35, flower: 0.3, reed: 0.07 };
const blow = (declare: (type: string) => string, type: (n: number) => string, time: string) => `{
  ${declare("vec2")} root = modelMatrix[3].xz;
  ${declare("float")} t = ${time};
  ${declare("float")} gust = 0.5 + 0.5 * sin(t * 1.3 - root.x * 0.22 - root.y * 0.13);
  ${declare("float")} far = position.y * position.y * material.sway;
  ${declare("vec3")} push = ${type(3)}(far * (0.25 + gust + 0.3 * sin(t * 3.3 + root.x * 1.7)), 0.0, far * 0.6 * sin(t * 2.1 + root.y * 2.3));
  ${declare("vec3")} local = ${type(3)}(dot(push, modelMatrix[0].xyz), dot(push, modelMatrix[1].xyz), dot(push, modelMatrix[2].xyz)) / max(0.01, dot(modelMatrix[0].xyz, modelMatrix[0].xyz));
  ${declare("float")} rustle = sin(t * 6.0 + position.x * 5.0 + position.z * 4.0 + root.x) * (0.4 + gust) * min(0.05, far * 0.4);
  position = ${type(4)}(position.xyz + local + normal * rustle, 1.0);
}`;
const windBit: ShaderBit = {
  name: "wind",
  level: "shape",
  bindings: { material: { sway: "f32" } },
  gpu: { vertex: { beforeTransform: blow(() => "var", (n) => `vec${n}<f32>`, "global.uTime") } },
  gl: { vertex: { beforeTransform: blow((type) => type, (n) => `vec${n}`, "uTime") } },
};

/** What every land of the campaign has in a color of its own, by the names materials have in the models. */
const PAINTED: Record<string, keyof Paint> = { leafsgreen: "leaf", leafsdark: "leaf", grass: "plant", stem_green: "plant", moss: "plant", dirt: "rock", stone: "rock" };
/** Creatures keep their colors. */
const SCENIC: ModelName[] = ["treeA", "treeB", "rockA", "rockB", "bush", "grass", "lily", "flower", "reed", "pillar", "wall", "hut"];
const painted = new Map<BaseMaterial3D, keyof Paint>();
let paint: Paint | null = null;
/** Changes the plants and rocks that are there, and those to come. */
export function paintModels(to: Paint) {
  paint = to;
  for (const [material, what] of painted) { (material as any).baseColor = to[what]; }
}

function dress(material: BaseMaterial3D, robe: number, outline: boolean, sway: number, scenic: boolean): BaseMaterial3D {
  const { label } = material;
  const color = label === "robe" ? ROBES[robe] : label === "trim" && robe >= 0 ? TRIMS[robe] : (material as any).baseColor;
  const what = scenic ? PAINTED[label] : undefined;
  const key = `${label.startsWith("glow")}${outline}${color}/${sway}/${what}`;
  let made = materials.get(key);
  if (!made) {
    made = label.startsWith("glow") ? glow(color) : toon(color, { outline, doubleSided: !outline, ...(sway > 0 ? { extraBits: [windBit] } : {}) });
    if (sway > 0) { (made as ToonMaterial).data.sway = sway; }
    if (what) {
      painted.set(made, what);
      if (paint) { (made as any).baseColor = paint[what]; }
    }
    materials.set(key, made);
  }
  return made;
}

/** `onProgress` gets the share that has arrived, up to 1. */
export async function loadModels(onProgress = (_share: number) => {}) {
  await Promise.all(NAMES.map(async (name) => {
    sources.set(name, await Assets.load<Scene3DSource>(`assets/${name}.glb`));
    onProgress(sources.size / NAMES.length);
  }));
}

/** What a robe or a hat is made of: one material for each color. */
export function clothOf(color: number): BaseMaterial3D {
  const key = `cloth${color}`;
  if (!materials.has(key)) { materials.set(key, toon(color)); }
  return materials.get(key);
}

/** `robe` is the player's color, for wizards. With `cloth`, they have colors of their own. */
export function makeModel(name: ModelName, parent: Container3D, robe = -1, cloth?: { robe: number; trim: number }): Model3D {
  const model = new Model3D({ source: sources.get(name), parent });
  model.materials = (material) => cloth && (material.label === "robe" || material.label === "trim") ? clothOf(cloth[material.label]) : dress(material, robe, !THIN.includes(name), WIND[name] ?? 0, SCENIC.includes(name));
  return model;
}

/** Without shadows, small things take a third fewer draw calls. */
export function shadeless<T extends Container3D>(model: T): T {
  model.traverse((node) => { if (node instanceof Mesh3D) { node.castShadow = false; } });
  return model;
}

export const part = (model: Model3D, name: string) => model.getChildByLabel(name, true) as Container3D;
