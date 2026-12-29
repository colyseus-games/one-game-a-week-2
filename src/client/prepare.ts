import { FANS, JET_HALF, JET_LENGTH, RADIUS, SELF_RADIUS, fromCaster, type Placed } from "../shared/spells.js";
import { BEAM_HALF, GRANDS, grandOf, type GrandKind } from "../shared/grands.js";
import type { Effects } from "./effects.js";
import type { Aim } from "./grands.js";
import { ELEMENT_COLORS } from "./models.js";
import { lookOf, plainLook, type Piece, type Pieces } from "./shaders.js";

const GOLD = 0xffc933;
/** Seconds without an answer until it fizzles out: the server refused the cast, or the connection is gone. */
const PATIENCE = 1.5;
/** From the caster's middle to the lump of magic in their hands. */
const REACH = 0.85;

interface Preparation {
  key: string; placed: Placed; colors: number[]; age: number; next: number;
  /** In the wizard's hands, and what moves along with them on the ground. */
  orb: Piece; carried: Piece[]; ahead: Piece[];
}
/** The same for every order of a grand spell's elements. */
const keyOf = (mix: string) => grandOf(mix) ?? mix;

/**
 * What our own wizard does between the click and the server's answer. It's only for show: it promises a spell there,
 * never a hit, and what the server says replaces it.
 */
export function createPreparations({ add, ease }: Pieces, { puff, burst }: Pick<Effects, "puff" | "burst">) {
  let waiting: Preparation[] = [];

  function finish(spell: Preparation, seconds: number) {
    for (const piece of [spell.orb, ...spell.carried, ...spell.ahead]) { piece.end(seconds); }
  }
  const hands = ({ placed }: Preparation, x: number, z: number) => placed.self
    ? { x, y: 2.5, z }
    : { x: x + Math.cos(placed.angle) * REACH, y: 1.15, z: z + Math.sin(placed.angle) * REACH };

  return {
    start(mix: string, placed: Placed, grand: GrandKind | null) {
      const look = lookOf(mix);
      const { x, y: z, self, shape, angle } = placed;
      const size = self ? 1 : placed.size;
      const colors = [...mix].map((element) => ELEMENT_COLORS[element]);
      if (grand) { colors.push(GOLD); }
      const spread = (piece: Piece, seconds: number) => ease(Math.min(1, piece.age / seconds));

      // a ring of magic under the feet, quick enough to be seen however fast the answer is
      add("disc", grand ? plainLook(GOLD, "v") : look, { x, y: 0.07, z, w: 1.25 * size, life: 0.4, swirl: 5, rough: 0.35, order: 2, play: (t, piece) => piece.set({ grow: ease(t), hollow: 0.35 + 0.65 * t * t }) });
      const orb = add("blob", look, { x, y: 1.15, z, w: 0.05, wobble: 0.09, glow: 0.2, order: 4, play: (_t, piece) => {
        piece.size(0.32 * size * spread(piece, 0.16) * (1 + Math.sin(piece.age * 30) * 0.08));
      } });

      const carried: Piece[] = [];
      const ahead: Piece[] = [];
      const beam = grand === "beam";
      const fades = { fade: 0.5, rough: 0.5, order: 1 };
      if (!self && (beam || (!grand && fromCaster(shape)))) {
        // it creeps out of the hands, and stops short until the spell is real
        const play = (_t: number, piece: Piece) => piece.set({ grow: 0.45 * spread(piece, 0.3) + 0.4 * Math.min(1, piece.age / PATIENCE) });
        if (beam || shape === "jet") {
          carried.push(add("strip", look, { ...fades, x, y: 0.055, z, angle, w: beam ? GRANDS.beam.radius : JET_LENGTH * size, d: beam ? BEAM_HALF : JET_HALF * size, flow: 5, play }));
        } else {
          const { length, half } = FANS[shape as keyof typeof FANS];
          carried.push(add("fan", look, { ...fades, x, y: 0.055, z, angle, w: length * size, span: half, flow: 3, play }));
        }
      } else {
        // a rune as big as the spell, drawing itself inward
        const radius = grand ? GRANDS[grand].radius : self ? SELF_RADIUS : RADIUS[shape as keyof typeof RADIUS] * size;
        const rune = add("disc", look, { ...fades, x: placed.cx, y: 0.055, z: placed.cy, w: radius, swirl: 4, flow: 0, fade: 0.7, play: (_t, piece) => piece.set({ hollow: 0.97 - 0.2 * spread(piece, 0.2) }) });
        const heart = add("disc", look, { ...fades, x: placed.cx, y: 0.056, z: placed.cy, w: radius, swirl: 6, flow: 0, play: (_t, piece) => piece.set({ grow: 0.12 + 0.33 * spread(piece, 0.35) }) });
        (self || (!grand && shape === "dome") ? carried : ahead).push(rune, heart);
      }
      waiting.push({ key: keyOf(mix), placed, colors, age: 0, next: 0, orb, carried, ahead });
    },
    /** The server cast it, so the real thing takes over. Returns whether we were preparing it. */
    answer(mix: string, self: boolean): boolean {
      const key = keyOf(mix);
      const index = waiting.findIndex((spell) => spell.key === key && spell.placed.self === self);
      if (index < 0) { return false; }
      // answers come in order, so the ones before it were refused
      for (const spell of waiting.splice(0, index + 1)) { finish(spell, 0.1); }
      return true;
    },
    /** Nothing will come of them: their wizard is out, or the run is over. */
    drop() {
      for (const spell of waiting) { finish(spell, 0.2); }
      waiting = [];
    },
    busy: () => waiting.length > 0,
    /** `at` is where our wizard is drawn. */
    update(dt: number, at: ReturnType<Aim>) {
      waiting = waiting.filter((spell) => {
        const { placed, colors, orb, carried } = spell;
        spell.age += dt;
        const { x, z } = at ?? { x: placed.x, z: placed.y };
        const hand = hands(spell, x, z);
        orb.mesh.position.set(hand.x, hand.y, hand.z);
        for (const piece of carried) { piece.mesh.position.set(x, piece.mesh.position.y, z); }
        if (spell.age > PATIENCE) {
          finish(spell, 0.25);
          burst(0xf4f1e8, hand.x, hand.z, 6, 2, 0.14, hand.y);
          return false;
        }
        // sparks of every element, drawn into the hands
        spell.next -= dt;
        for (; spell.next <= 0; spell.next += 0.022) {
          const angle = Math.random() * Math.PI * 2;
          const far = 0.8 + Math.random() * 0.7;
          const [ox, oy, oz] = [Math.cos(angle) * far, (Math.random() - 0.4) * 1.3, Math.sin(angle) * far];
          const life = 0.22;
          puff(colors[Math.floor(Math.random() * colors.length)], hand.x + ox, hand.y + oy, hand.z + oz, 0.07 + Math.random() * 0.08, life, -ox / life, -oy / life, -oz / life);
        }
        return true;
      });
    },
  };
}
