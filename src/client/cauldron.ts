import type { Container3D } from "@pixi/3d";
import type { Effects } from "./effects.js";
import { makeModel, part, shadeless } from "./models.js";

const BREW = [0x5dff8f, 0xc4ffd6, 0xffd23f, 0xff8ae2];
interface Spot { x: number; z: number; }

/** The one everybody's here for. It bubbles, and it's worried. */
export function createCauldron(root: Container3D) {
  const model = makeModel("cauldron", root);
  const [body, brew, eyes, pupils, mouth] = ["Body", "Brew", "Eyes", "Pupils", "Mouth"].map((name) => part(model, name));
  const bubbles = [0, 1, 2, 3, 4, 5].map((i) => ({ node: part(model, `Bubble${i}`), age: i * 0.4, life: 1.6 + i * 0.21 }));
  for (const { node } of bubbles) { shadeless(node); }
  const flames = [0, 1, 2, 3, 4].map((i) => part(model, `Flame${i}`));
  const rest = { eyes: eyes.position.y, pupils: { x: pupils.position.x, y: pupils.position.y }, brew: brew.position.y };
  let time = 0;
  let hurt = 0;
  let fear = 0;
  let blink = 2;
  let steam = 0;
  const look = { x: 0, y: 0 };

  return {
    model,
    hit() { hurt = 1; },
    /** It keeps an eye on the nearest `monster`, or else on the nearest `wizard`. */
    update(dt: number, effects: Effects | null, monster: Spot | null = null, wizard: Spot | null = null) {
      time += dt;
      hurt = Math.max(0, hurt - dt * 1.6);
      const near = monster ? Math.max(0, Math.min(1, (13 - Math.hypot(monster.x, monster.z)) / 8)) : 0;
      fear += (Math.max(near, hurt) - fear) * (1 - Math.exp(-4 * dt));
      const wobble = Math.sin(hurt * 30) * hurt * 0.12;
      const breath = Math.sin(time * 1.9) * 0.012;
      model.scale.set(1 + wobble - breath, 1 - wobble + breath, 1 + wobble - breath);
      // it dances on its three legs, and its knees shake when they're coming
      body.rotation.set(Math.sin(time * 1.3) * 0.022, 0, Math.sin(time * 1.9) * 0.028 + Math.sin(time * 34) * 0.012 * fear);

      const seen = monster ?? wizard;
      const far = seen ? Math.max(1, Math.hypot(seen.x, seen.z)) : 1;
      const follow = 1 - Math.exp(-7 * dt);
      look.x += ((seen ? seen.x / far : Math.sin(time * 0.7)) * 0.075 - look.x) * follow;
      look.y += ((seen ? -seen.z / far : 0) * 0.05 - look.y) * follow;
      pupils.position.set(rest.pupils.x + look.x, rest.pupils.y + look.y, pupils.position.z);
      blink -= dt;
      if (blink < -0.13) { blink = 1.5 + Math.random() * 3.5; }
      const open = hurt > 0.6 || blink < 0 ? 0.12 : 1 + fear * 0.3;
      eyes.scale.set(1 + fear * 0.1, open, 1);
      mouth.scale.set(1 + Math.sin(time * 2.3) * 0.08 - fear * 0.25, 1 + fear * 1.8 + Math.sin(time * 21) * fear * 0.4, 1);

      brew.rotation.y = time * 0.6;
      brew.position.y = rest.brew + Math.sin(time * 3) * 0.03;
      for (const bubble of bubbles) {
        bubble.age += dt * (1 + fear);
        if (bubble.age >= bubble.life) {
          bubble.age = 0;
          bubble.life = 1 + Math.random() * 1.6;
          const angle = Math.random() * Math.PI * 2;
          const out = Math.sqrt(Math.random()) * 0.62;
          const { x, z } = bubble.node.position;
          const [sin, cos] = [Math.sin(brew.rotation.y), Math.cos(brew.rotation.y)];
          // pop
          for (let i = 0; i < 3; i++) { effects?.puff(BREW[Math.floor(Math.random() * 2)], x * cos + z * sin, 1.95, z * cos - x * sin, 0.07, 0.55, (Math.random() - 0.5) * 1.6, 2.4, (Math.random() - 0.5) * 1.6, 7); }
          bubble.node.position.set(Math.cos(angle) * out, bubble.node.position.y, Math.sin(angle) * out);
        }
        const t = bubble.age / bubble.life;
        const size = 0.15 + 1.1 * t ** 0.7;
        bubble.node.scale.set(size, size * (0.8 + t * 0.5), size);
      }
      flames.forEach((flame, i) => {
        const lick = 0.95 + Math.sin(time * (9 + i) + i * 2) * 0.2 + Math.sin(time * 17 + i * 5) * 0.12;
        flame.scale.set(1.08 - lick * 0.08, lick, 1.08 - lick * 0.08);
        flame.rotation.set(Math.sin(time * 7 + i) * 0.12, 0, Math.cos(time * 6 + i * 3) * 0.12);
      });
      steam -= dt;
      if (steam <= 0) {
        steam = 0.3;
        const angle = Math.random() * Math.PI * 2;
        effects?.puff(BREW[Math.random() < 0.8 ? 1 : 2 + Math.floor(Math.random() * 2)], Math.cos(angle) * 0.5, 1.9, Math.sin(angle) * 0.5, 0.1 + Math.random() * 0.12, 1.5, 0.25, 1.1, 0);
      }
    },
  };
}
