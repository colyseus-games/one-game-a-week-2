import { Mesh3D, type Container3D, type Geometry3D, type Model3D } from "@pixi/3d";
import { CLOTHS, type Look } from "../shared/items.js";
import { clothOf, glow, part } from "./models.js";
import { box, lathe } from "./scene.js";

const round = () => 1;
/** From the top in the middle, down the outside, and back to the middle underneath. */
const turned = (profile: [number, number][]) => lathe(profile, 20, round);
// no UVs, like the models: those would be one more shader to compile
const ball = lathe(Array.from({ length: 9 }, (_, i): [number, number] => [Math.sin((i / 8) * Math.PI), Math.cos((i / 8) * Math.PI)]), 12, round);
const gem = lathe([[0, 1], [1, 0], [0, -1]], 5, round);
const SPARK = glow(0xf4f1e8);

const TOP_HAT = turned([[0, 0.66], [0.27, 0.66], [0.33, 0.62], [0.29, 0.35], [0.28, 0.07], [0.47, 0.06], [0.53, 0.02], [0.47, -0.03], [0, -0.03]]);
const BAND = turned([[0.2, 0.2], [0.305, 0.19], [0.3, 0.07], [0.2, 0.06]]);
const CAP = turned([[0, 0.5], [0.22, 0.46], [0.44, 0.28], [0.58, 0.04], [0.54, -0.06], [0.3, -0.02], [0, -0.02]]);
const CROWN = turned([[0.25, 0], [0.27, 0.22], [0.33, 0.23], [0.31, 0], [0.25, 0]]);
const SPIKE = turned([[0, 0.2], [0.075, 0], [0, -0.01]]);
const KETTLE = turned([[0, 0.4], [0.2, 0.38], [0.36, 0.24], [0.39, 0.1], [0.37, 0.05], [0.46, 0.03], [0.46, -0.03], [0.36, -0.05], [0, -0.04]]);
const CAPE = turned([[0, 0.9], [0.22, 0.88], [0.32, 0.72], [0.4, 0.45], [0.54, 0.08], [0.5, 0.05], [0, 0.3]]);
const COLLAR = turned([[0.2, 0.7], [0.33, 0.85], [0.44, 1.08], [0.49, 1.07], [0.42, 0.82], [0.28, 0.64], [0.2, 0.7]]);
const HANDLE = box(0.12, 0.34, 0.1);

/** Puts what a wizard wears on the bare model: models have a pointy hat, a robe and a twig. Returns what shines on the staff. */
export function dressUp(model: Model3D, { hat, hatColor, cloak, cloakColor, staff }: Look): Mesh3D[] {
  const [hatAt, body, tip] = ["Hat", "Body", "Tip"].map((name) => part(model, name));
  const main = clothOf(CLOTHS[hatColor]);
  const trim = clothOf(trimOf(hatColor, cloakColor));
  const put = (parent: Container3D, geometry: Geometry3D, material: any, x: number, y: number, z: number, w = 1, h = w, d = w) => {
    const mesh = new Mesh3D({ geometry, material, position: { x, y, z }, castShadow: true, parent });
    mesh.scale.set(w, h, d);
    return mesh;
  };
  const around = (count: number, each: (x: number, z: number, angle: number) => void) => {
    for (let i = 0; i < count; i++) { each(Math.cos((i / count) * Math.PI * 2), Math.sin((i / count) * Math.PI * 2), (i / count) * Math.PI * 2); }
  };

  hatAt.traverse((node) => {
    if (!(node instanceof Mesh3D)) { return; }
    node.material = node.material === clothOf(CLOTHS[cloakColor]) ? main : trim;
    if (hat !== 0) { node.visible = false; }
  });
  if (hat === 1) {
    put(hatAt, TOP_HAT, main, 0, 0, 0).rotation.z = -0.1;
    put(hatAt, BAND, trim, 0, 0, 0).rotation.z = -0.1;
  } else if (hat === 2) {
    put(hatAt, CAP, main, 0, 0, 0);
    for (const [x, y, z, r] of [[0.1, 0.44, 0.12, 0.1], [-0.27, 0.34, 0.16, 0.09], [0.38, 0.24, 0.18, 0.08], [0.02, 0.22, 0.44, 0.09], [-0.1, 0.42, -0.2, 0.11], [0.3, 0.3, -0.28, 0.08], [-0.44, 0.18, -0.1, 0.08]]) {
      put(hatAt, ball, clothOf(CLOTHS[3]), x, y, z, r, r * 0.6, r);
    }
  } else if (hat === 3) {
    put(hatAt, CROWN, main, 0, 0.02, 0);
    around(6, (x, z) => {
      put(hatAt, SPIKE, main, x * 0.3, 0.23, z * 0.3);
      put(hatAt, ball, trim, x * 0.3, 0.45, z * 0.3, 0.05);
    });
  } else if (hat === 4) {
    put(hatAt, KETTLE, main, 0, 0, 0);
    put(hatAt, ball, trim, 0, 0.44, 0, 0.08);
    around(8, (x, z) => { put(hatAt, ball, trim, x * 0.44, 0.03, z * 0.44, 0.04); });
  }

  if (cloak === 1) {
    put(body, CAPE, main, 0, 0.05, -0.2, 1, 1, 0.72);
    put(body, ball, trim, 0, 0.82, 0.2, 0.06);
  } else if (cloak === 2) {
    put(body, COLLAR, main, 0, 0, -0.14, 1, 1, 0.7);
  } else if (cloak === 3) {
    around(13, (x, z, angle) => { put(body, ball, Math.round(angle * 13 / Math.PI / 2) % 2 ? trim : main, x * 0.3, 0.72, z * 0.27, 0.12, 0.17, 0.12); });
  }

  const shining: Mesh3D[] = [];
  tip.traverse((node) => { if (node instanceof Mesh3D) { shining.push(node); } });
  if (staff === 0) { return shining; }
  shining[0].scale.set(0.45, 0.45, 0.45);
  const shine = (...at: Parameters<typeof put> extends [any, any, any, ...infer Rest] ? [Geometry3D, ...Rest] : never) => {
    const [geometry, ...rest] = at;
    const mesh = put(tip, geometry, SPARK, ...rest);
    shining.push(mesh);
    return mesh;
  };
  if (staff === 1) {
    shine(gem, 0, 0.1, 0, 0.12, 0.25, 0.12);
    shine(gem, 0.11, 0.02, 0, 0.06, 0.13, 0.06);
    shine(gem, -0.11, 0.02, 0, 0.06, 0.13, 0.06);
  } else if (staff === 2) {
    for (let i = -4; i <= 4; i++) {
      const angle = i * 0.36;
      shine(ball, 0.05 - Math.cos(angle) * 0.17, 0.14 + Math.sin(angle) * 0.17, 0, 0.075 * (1 - Math.abs(i) * 0.17));
    }
  } else {
    around(3, (x, z) => { shine(ball, x * 0.17, 0.08 + z * 0.08, z * 0.17, 0.075); });
    put(tip, HANDLE, main, 0, -0.16, 0);
  }
  return shining;
}

/** The second color of a robe: the hat's, unless that's the same. */
export const trimOf = (hatColor: number, cloakColor: number) => CLOTHS[hatColor !== cloakColor ? hatColor === 9 ? 1 : 3 : cloakColor === 1 ? 0 : 1];
export const robeColors = ({ hatColor, cloakColor }: Look) => ({ robe: CLOTHS[cloakColor], trim: hatColor === cloakColor ? trimOf(hatColor, cloakColor) : CLOTHS[hatColor] });
