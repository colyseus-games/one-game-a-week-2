import { AmbientLight, Box, CylinderGeometry, DirectionalLight, Geometry3D, Mesh3D, Plane, Vector3, View3D, type Container3D } from "@pixi/3d";
import { OutlinePass } from "@pixi/3d/extras";
import { Application, Point } from "pixi.js";
import type { Paint } from "../shared/biomes.js";
import { DOCK_END, DOCK_HALF, ISLAND_R } from "../shared/constants.js";
import { device } from "./device.js";
import { createCauldron } from "./cauldron.js";
import { glow, INK, makeModel, paintModels, toon, type ModelName } from "./models.js";

/** The island floats this far above the swamp. */
export const SWAMP_Y = -2.6;
const ACROSS = 20; // meters the camera shows
const ACROSS_UPRIGHT = 13; // at least, on a phone held upright
const DISTANCE = 26;
/** With a mouse there's room to see more: how many times as far away the camera is, and how far the wheel goes. */
const OVERVIEW = 2;
const ZOOM = { from: 0.8, to: 2.8 };
const ZOOM_KEY = "zoom";
const savedZoom = () => { try { return Number(localStorage.getItem(ZOOM_KEY)) || OVERVIEW; } catch { return OVERVIEW; } };
/** The part of the island around the camera that has shadows. */
const SHADOWED = 44;
const shadowBox = (x: number, z: number, zoom: number) => {
  const size = SHADOWED * Math.max(1, Math.min(1.5, zoom));
  return Box.fromCenterSize({ x, y: 0, z }, { x: size, y: 12, z: size });
};
const TILT = (55 * Math.PI) / 180;

/** Rings of points turned into a closed skin with shared normals, so outlines have no gaps. */
export function lathe(profile: [radius: number, y: number][], segments: number, wobble: (angle: number) => number): Geometry3D {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  profile.forEach(([radius, y], row) => {
    const [r0, y0] = profile[Math.max(0, row - 1)];
    const [r1, y1] = profile[Math.min(profile.length - 1, row + 1)];
    const length = Math.hypot(r1 - r0, y1 - y0);
    for (let i = 0; i < segments; i++) {
      const angle = (i / segments) * Math.PI * 2;
      const r = radius * wobble(angle);
      positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
      const out = (y0 - y1) / length;
      normals.push(Math.cos(angle) * out, (r1 - r0) / length, Math.sin(angle) * out);
      if (row === profile.length - 1) { continue; }
      const a = row * segments + i;
      const b = row * segments + ((i + 1) % segments);
      indices.push(a, b, a + segments, b, b + segments, a + segments);
    }
  });
  return new Geometry3D({ positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) });
}

/** A box whose outline is closed at the corners: it needs `flatShading` to look like one. */
export function box(w: number, h: number, d: number): Geometry3D {
  const corners = Array.from({ length: 8 }, (_, i) => [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
  return new Geometry3D({
    positions: new Float32Array(corners.flatMap(([x, y, z]) => [(x * w) / 2, (y * h) / 2, (z * d) / 2])),
    normals: new Float32Array(corners.flatMap((corner) => corner.map((n) => n / Math.sqrt(3)))),
    indices: new Uint16Array([4, 5, 7, 4, 7, 6, 1, 0, 2, 1, 2, 3, 5, 1, 3, 5, 3, 7, 0, 4, 6, 0, 6, 2, 6, 7, 3, 6, 3, 2, 0, 1, 5, 0, 5, 4]),
  });
}

/** Flat on the ground, around its middle. */
export function fan(segments: number, radius: (angle: number) => number): Geometry3D {
  const rim = Array.from({ length: segments }, (_, i) => (i / segments) * Math.PI * 2);
  return new Geometry3D({
    positions: new Float32Array([0, 0, 0, ...rim.flatMap((angle) => [Math.cos(angle) * radius(angle), 0, Math.sin(angle) * radius(angle)])]),
    normals: new Float32Array([0, 1, 0, ...rim.flatMap(() => [0, 1, 0])]),
    indices: new Uint16Array(rim.flatMap((_, i) => [0, ((i + 1) % segments) + 1, i + 1])),
  });
}

/** The same scatter for everyone. */
function random(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Parts of the island that never quite stand still. */
export interface Loose { node: Container3D; x: number; z: number; turn: number; }

function buildIsland(root: Container3D) {
  /** Grass and bushes, which give way to whoever walks through. */
  const plants: Loose[] = [];
  /** What drifts on the swamp. */
  const floaters: Loose[] = [];
  const add = (geometry: Geometry3D, material: any, x: number, y: number, z: number, castShadow = false) =>
    new Mesh3D({ geometry, material, position: { x, y, z }, castShadow, parent: root });
  /** What a land of the campaign paints over. */
  const ground: Partial<Record<keyof Paint, any[]>> = {};
  const land = <T,>(what: keyof Paint, material: T): T => {
    (ground[what] ??= []).push(material);
    return material;
  };
  const wobble = (angle: number) => 1 + 0.012 * Math.sin(angle * 9) + 0.01 * Math.sin(angle * 5 + 1);

  // wide enough that nobody stands on air
  const grassEdge = ISLAND_R + 0.35;
  add(lathe([[0, 0], [grassEdge - 0.4, 0], [grassEdge - 0.08, -0.08], [grassEdge, -0.3], [grassEdge - 0.05, -0.62], [grassEdge - 0.5, -0.7]], 96, wobble), land("grass", toon(0x7bc950)), 0, 0, 0);
  add(lathe([[grassEdge - 0.4, -0.55], [grassEdge - 0.7, -1.3], [grassEdge - 2.4, -2], [grassEdge - 5, -3.6]], 48, (a) => 1 + 0.03 * Math.sin(a * 11)), land("cliff", toon(0x9a6240)), 0, 0, 0);

  const disc = fan(28, () => 1);
  const flat = (color: number) => toon(color, { outline: false });
  const blob = (material: any, x: number, y: number, z: number, w: number, d: number, turn = 0) => {
    const mesh = add(disc, material, x, y, z);
    mesh.scale.set(w, 1, d);
    mesh.rotation.y = turn;
    return mesh;
  };
  const roll = random(77);
  const darkGrass = land("spots", flat(0x6dba46));
  // a clearing around the cauldron, with an arm to each dock
  add(fan(240, (angle) => {
    const off = Math.abs(((angle + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
    const clearing = 2.9 + Math.sin(angle * 7) * 0.12;
    const arm = Math.min(ISLAND_R + 0.1, (0.95 + Math.sin(angle * 40) * 0.08) / Math.max(1e-6, Math.sin(off)));
    return Math.max(clearing, arm);
  }), land("path", flat(0xcfa069)), 0, 0.02, 0);
  for (let i = 0; i < 52; i++) {
    const angle = roll() * Math.PI * 2;
    const r = 4.5 + Math.sqrt(roll()) * (ISLAND_R - 6);
    blob(darkGrass, Math.cos(angle) * r, 0.002, Math.sin(angle) * r, 0.5 + roll() * 1.1, 0.3 + roll() * 0.6, roll() * 3);
  }

  // docks
  const plank = box(DOCK_HALF * 2 + 0.2, 0.18, 0.62);
  const post = new CylinderGeometry({ radiusTop: 0.16, radiusBottom: 0.18, height: 3.4, radialSegments: 10 });
  const woods = [toon(0xb9804f, { flatShading: true }), toon(0xa8713f, { flatShading: true })];
  const postWood = toon(0x7c4d33);
  for (let dock = 0; dock < 4; dock++) {
    const angle = (dock * Math.PI) / 2;
    const at = (along: number, aside: number) => [Math.sin(angle) * along + Math.cos(angle) * aside, Math.cos(angle) * along - Math.sin(angle) * aside];
    for (let i = 0; i < 8; i++) {
      const [x, z] = at(ISLAND_R + 0.05 + i * 0.67, 0);
      add(plank, woods[i % 2], x, -0.09, z).rotation.set(0, angle + (roll() - 0.5) * 0.05, 0);
    }
    for (const along of [ISLAND_R + 1.6, DOCK_END - 0.1]) {
      for (const side of [-1, 1]) {
        const [x, z] = at(along, side * (DOCK_HALF + 0.22));
        add(post, postWood, x, -1.25, z, true);
      }
    }
  }

  // the swamp
  const swamp = add(new CylinderGeometry({ radiusTop: 100, radiusBottom: 100, height: 0.1, radialSegments: 24 }), land("swamp", toon(0x2f6f73, { outline: false })), 0, SWAMP_Y - 0.05, 0);
  swamp.receiveShadow = false;
  const murk = land("murk", glow(0x27606a, { passes: {} }));
  const shine = land("shine", glow(0x3f8a86, { passes: {} }));
  for (let i = 0; i < 80; i++) {
    const angle = roll() * Math.PI * 2;
    const r = ISLAND_R + roll() * 20;
    const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
    floaters.push({ node: blob(i % 3 ? murk : shine, x, SWAMP_Y + 0.05 + (i % 3 ? 0 : 0.02), z, 1 + roll() * 2.6, 0.25 + roll() * 0.7), x, z, turn: 0 });
  }

  const prop = (name: ModelName, x: number, y: number, z: number, turn: number, scale = 1) => {
    const model = makeModel(name, root);
    model.position.set(x, y, z);
    model.rotation.y = turn;
    model.scale.set(scale, scale, scale);
    return { node: model, x, z, turn };
  };
  // small things nobody bumps into, off the paths
  for (let i = 0; i < 80; i++) {
    const angle = roll() * Math.PI * 2;
    const r = i % 4 === 0 ? ISLAND_R - 1.4 + roll() : 5 + Math.sqrt(roll()) * (ISLAND_R - 6);
    const [x, z] = [Math.cos(angle) * r, Math.sin(angle) * r];
    if (Math.min(Math.abs(x), Math.abs(z)) < 2.2) { continue; }
    plants.push(prop(i % 4 === 0 ? "bush" : "grass", x, 0, z, roll() * 6, 0.8 + roll() * 0.5));
  }
  for (let i = 0; i < 28; i++) {
    const angle = roll() * Math.PI * 2;
    const r = ISLAND_R + 3 + roll() * 11;
    floaters.push(prop(i % 5 === 0 ? "log" : "lily", Math.cos(angle) * r, SWAMP_Y, Math.sin(angle) * r, roll() * 6, 1 + roll() * 1.2));
  }
  // islets far enough out that they never cover the game
  const mound = lathe([[0, 0.9], [1.6, 0.75], [2.4, 0.3], [2.7, -0.4]], 28, (a) => 1 + 0.05 * Math.sin(a * 4));
  const moss = land("grass", toon(0x5fae4a));
  [[-27, -17], [26, -19], [-29, 12], [29, 10], [-10, -32], [11, -33]].forEach(([x, z], i) => {
    add(mound, moss, x, SWAMP_Y, z);
    prop(i % 2 ? "treeB" : "treeA", x + 0.2, SWAMP_Y + 0.8, z, i, 1.1);
    prop("mushroom", x + 1.4, SWAMP_Y + 0.6, z + 1, i * 2, 0.7);
  });
  return { plants, floaters, ground };
}

export async function createScene() {
  const app = new Application();
  await app.init({
    resizeTo: window,
    antialias: true,
    background: 0x2f6f73,
    resolution: Math.min(devicePixelRatio, 2),
    autoDensity: true,
  });
  document.getElementById("game")!.appendChild(app.canvas);

  const view = new View3D({
    autoResize: true,
    shadowQuality: device.touch ? "medium" : "high",
    passes: [new OutlinePass({ width: 0.045, color: INK })],
  });
  app.stage.addChild(view);
  return { app, ...furnish(view) };
}

/** Everything in the view that isn't a player, a monster or a spell. The cover uses it too. */
export function furnish(view: View3D) {
  const sun = new DirectionalLight({
    color: 0xffe2b0, intensity: 1.25, castShadow: true, position: { x: -7, y: 10, z: 2.5 },
    shadow: { bounds: shadowBox(0, 0, 1) },
  });
  sun.lookAt({ x: 0, y: 0, z: 0 });
  const sky = new AmbientLight({ color: 0xb9a8ff, intensity: 0.95 });
  view.root.addChild(sun, sky);
  const { ground: land, ...loose } = buildIsland(view.root);
  const cauldron = createCauldron(view.root);

  const { camera } = view;
  camera.near = 4;
  camera.far = 150;
  const focus = new Vector3(0, 0, 0);
  const ground = new Plane(new Vector3(0, 1, 0), 0);
  let shake = 0;
  let shaded = { x: 0, z: 0, zoom: 1 };
  let zoom = savedZoom();
  /** Looking at one thing from close up, for choosing what a wizard wears. */
  let close = false;
  let [away, tilt] = [1, TILT];
  let time = 0;

  return {
    view,
    ...loose,
    cauldron,
    /** The island becomes another land. */
    paint(paint: Paint) {
      for (const [what, materials] of Object.entries(land)) { for (const material of materials) { material.baseColor = paint[what as keyof Paint]; } }
      sun.color = paint.sun;
      sky.color = paint.sky;
      paintModels(paint);
    },
    /** Looks at another place at once. */
    jump(x: number, z: number) { focus.set(x, 0, z); },
    shake(amount: number) { shake = Math.max(shake, amount); },
    /** Closer or further away, by turns of the mouse's wheel. Remembered. */
    zoomBy(turns: number) {
      zoom = Math.max(ZOOM.from, Math.min(ZOOM.to, zoom * 1.12 ** turns));
      try { localStorage.setItem(ZOOM_KEY, String(zoom)); } catch { /* only for this visit */ }
    },
    closeUp(on: boolean) { close = on; },
    /** Moves the camera toward a place on the ground. */
    update(dt: number, x: number, z: number, speed = 10) {
      time += dt;
      // in steps, or the edges of shadows crawl
      const [shadeX, shadeZ] = [Math.round(focus.x / 2) * 2, Math.round(focus.z / 2) * 2];
      const far = close ? 0.36 : device.touch ? 1 : zoom;
      if (shadeX !== shaded.x || shadeZ !== shaded.z || far !== shaded.zoom) {
        shaded = { x: shadeX, z: shadeZ, zoom: far };
        sun.shadow.bounds = shadowBox(shadeX, shadeZ, far);
      }
      const follow = 1 - Math.exp(-speed * dt);
      focus.x += (x - focus.x) * follow;
      focus.z += (z - focus.z) * follow;
      const glide = dt === 0 ? 1 : 1 - Math.exp(-7 * dt);
      away += (far - away) * glide;
      tilt += ((close ? 0.3 : TILT) - tilt) * glide;
      shake = Math.max(0, shake - dt * 1.5);
      const [sx, sz] = [Math.sin(time * 71) * shake * 0.4, Math.cos(time * 83) * shake * 0.4];
      const aspect = view.width / view.height;
      camera.fov = (2 * Math.atan(Math.max(ACROSS / Math.max(1, aspect), ACROSS_UPRIGHT / aspect) / 2 / DISTANCE) * 180) / Math.PI;
      // held upright, the thumb controls cover the lower part
      const middle = focus.z + sz + (aspect < 0.8 && !close ? 3.5 : 0);
      // close up, the thing stands to the left of the panel, or over it
      const aside = close && aspect >= 0.8 ? 1.9 : 0;
      const height = close ? (aspect < 0.8 ? -1 : 0.95) : 0;
      const from = DISTANCE * away;
      camera.position.set(focus.x + sx + aside, height + Math.sin(tilt) * from, middle + Math.cos(tilt) * from);
      camera.lookAt({ x: focus.x + sx + aside, y: height, z: middle });
    },
    /** The place on the ground under a point on the screen. */
    pick(x: number, y: number): { x: number; z: number } | null {
      return view.screenToWorld(new Point(x, y), ground);
    },
    toScreen: (x: number, y: number, z: number) => view.worldToScreen({ x, y, z } as Vector3),
  };
}
export type GameScene = Awaited<ReturnType<typeof createScene>>;
