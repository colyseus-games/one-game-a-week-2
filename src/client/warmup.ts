import { Container3D } from "@pixi/3d";
import { ELEMENTS, SELF_RADIUS, place } from "../shared/spells.js";
import { createWizard } from "./actors.js";
import { createEffects } from "./effects.js";
import type { GameScene } from "./scene.js";
import { createScenery } from "./scenery.js";

/**
 * A shader compiles the first time something is drawn with it, and the game stands still meanwhile. So one of each kind
 * is drawn here while the page loads, and gone before anyone sees it. Shaders differ by material, by whether the
 * geometry has UVs, and by `doubleSided`, outline and shadow. The smoke test finds some that are missing.
 */
export function warmUp({ app, view }: GameScene) {
  const root = new Container3D({ parent: view.root });
  const effects = createEffects(root);
  // flat and double-sided pieces, and a lump of the spell shader. The bits that fly are plain
  for (const self of [true, false]) { effects.cast({ ...place("blast", self, 0, 4, 0, 4, 0), by: "", mix: "f", hits: [] }); }
  effects.ripple(0, 4, 1);
  effects.docks(15);
  effects.threat({ kind: "goo", by: "", x: 0, y: 4, r: SELF_RADIUS, seconds: 1 }, { x: 0, z: 4 }); // casts a shadow
  const wizard = createWizard(root, 0);
  wizard.updateWizard(0.1, 0, 4, 0, true, true, false, true, effects); // in ice, and in a bubble
  // scenery that stands, a hole, lumps of what broke
  const scenery = createScenery(root);
  scenery.add("barrel", "barrel", 2, 4, 0.6, 0, 1, true);
  scenery.add("hole", "hole", -2, 4, 1, 0, 1, true);
  scenery.add("rock", "rockA", 0, 6, 1, 0, 1, true);
  scenery.broken({ id: "rock", kind: "rockA", x: 0, y: 6, turn: 0, angle: 0 }, effects);
  // what only the campaign has
  for (const [i, element] of ELEMENTS.entries()) {
    scenery.enter(element);
    scenery.add(element, "landmark", i - 5, 7, 0.8, 0, 1, true);
  }
  scenery.add("chest", "chest", 3, 6, 0.6, 0, 1, true);
  scenery.enter("");
  scenery.update(0.01, effects);
  effects.update(0.1, () => null);
  app.render();
  scenery.clear();
  root.destroy({ children: true });
  app.render();
}
