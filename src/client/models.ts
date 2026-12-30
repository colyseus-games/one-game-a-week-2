import { FlatMaterial, Model3D, type BaseMaterial3D, type Container3D, type Scene3DSource } from "@pixi/3d";
import { ToonMaterial } from "@pixi/3d/extras";
import { Assets, type ColorSource } from "pixi.js";
import { ELEMENTS, ELEMENT_RULES } from "../shared/spells.js";

export const INK = 0x1e1430;
export const ROBES = [0x8e44ec, 0xffc933, 0xff5fa2, 0xf4f1e8];
const TRIMS = [0xffc933, 0x8e44ec, 0xf4f1e8, 0xff5fa2];
export const ELEMENT_COLORS: Record<string, number> = Object.fromEntries(ELEMENTS.map((element) => [element, ELEMENT_RULES[element].color]));

const NAMES = [
  "wizard", "bogling", "shellback", "popper", "spitter", "grumblestump", "cauldron",
  "treeA", "treeB", "rockA", "rockB", "stump", "mushroom", "bush", "grass", "lily", "log",
  "barrel", "pillar", "wall", "hut", "bones", "toad", "chicken", "snowman", "golem",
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
const THIN = ["bush", "grass", "lily"];

function dress(material: BaseMaterial3D, robe: number, outline: boolean): BaseMaterial3D {
  const { label } = material;
  const color = label === "robe" ? ROBES[robe] : label === "trim" && robe >= 0 ? TRIMS[robe] : (material as any).baseColor;
  const key = `${label.startsWith("glow")}${outline}${color}`;
  let made = materials.get(key);
  if (!made) {
    made = label.startsWith("glow") ? glow(color) : toon(color, { outline, doubleSided: !outline });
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

/** `robe` is the player's color, for wizards. */
export function makeModel(name: ModelName, parent: Container3D, robe = -1): Model3D {
  const model = new Model3D({ source: sources.get(name), parent });
  model.materials = (material) => dress(material, robe, !THIN.includes(name));
  return model;
}

export const part = (model: Model3D, name: string) => model.getChildByLabel(name, true) as Container3D;
