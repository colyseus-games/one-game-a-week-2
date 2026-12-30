import { ALLIES, type AllyKind } from "./allies.js";
import { ELEMENTS, canMix, place, type Placed } from "./spells.js";

/**
 * Grand spells are made by hand, one for each of these mixes. They replace what the mix does by the rules, while the
 * wizard's grand magic is ready. Until then, and on yourself, the mix is the ordinary spell from `spells.ts`.
 * Those that summon friends are also in `allies.ts`. What each does is in `src/rooms/grands.ts`, and how it looks in `src/client/grands.ts`.
 */
interface Grand {
  mix: string; name: string; does: string;
  /** Seconds it lasts, and how far it reaches from its center. For the beam, its length. */
  seconds: number; radius: number;
}
const TABLE = {
  hail: { mix: "ffs", name: "Hot Hail", does: "burning rocks rain down", seconds: 3, radius: 4.5 },
  twister: { mix: "wwv", name: "Loopy Twister", does: "hunts monsters and flings them", seconds: 5, radius: 3.4 },
  blizzard: { mix: "wii", name: "Brain Freeze", does: "a blizzard that ends in solid ice", seconds: 4, radius: 4.5 },
  cloud: { mix: "fwi", name: "Grumpy Cloud", does: "chases monsters with lightning", seconds: 5, radius: 5 },
  abyss: { mix: "ddv", name: "Pocket Abyss", does: "sucks everyone in, then implodes", seconds: 2.6, radius: 5.5 },
  dawn: { mix: "fll", name: "Rise and Shine", does: "50 healing, knocked-out friends return", seconds: 1.6, radius: 5 },
  beam: { mix: "fls", name: "Sunny Side Beam", does: "a huge ray that follows your aim", seconds: 2.4, radius: 14 },
  float: { mix: "llv", name: "Gravity's Day Off", does: "everyone floats up, then drops", seconds: 2.4, radius: 4.2 },
  bones: { mix: "ldd", name: "Bone Buddies", does: "three skeletons fight for you", seconds: ALLIES.bones.seconds, radius: 2 },
  toad: { mix: "wwl", name: "Big Hungry Toad", does: "swallows small monsters whole", seconds: ALLIES.toad.seconds, radius: 1.6 },
  chicken: { mix: "ffl", name: "Flaming Chicken", does: "flies around, laying burning eggs", seconds: ALLIES.chicken.seconds, radius: 1.6 },
  snowmen: { mix: "iis", name: "Snowman Squad", does: "three snowmen throw snowballs", seconds: ALLIES.snowmen.seconds, radius: 2 },
  clones: { mix: "svv", name: "Me, Myself and I", does: "three more of you, all good shots", seconds: ALLIES.clones.seconds, radius: 2 },
  strikes: { mix: "stt", name: "Everybody Gets One", does: "lightning visits everyone around", seconds: 4, radius: 9 },
  golem: { mix: "lee", name: "Pet Rock", does: "monsters can't resist hitting it", seconds: ALLIES.golem.seconds, radius: 1.6 },
  volcano: { mix: "fee", name: "Tiny Volcano", does: "a small mountain with a big temper", seconds: 5, radius: 6 },
  portal: { mix: "voo", name: "Return to Sender", does: "sends everyone back to the docks", seconds: 0.9, radius: 3.4 },
  nothing: { mix: "ooo", name: "Absolutely Nothing", does: "rolls along and eats the island", seconds: 5, radius: 3.4 },
} satisfies Record<string, Grand>;

export type GrandKind = keyof typeof TABLE;
export const GRANDS: Record<GrandKind, Grand> = TABLE;
export const GRAND_KINDS = Object.keys(TABLE) as GrandKind[];
/** Seconds until a wizard can cast another one. */
export const GRAND_COOLDOWN = 12;
/** The ones someone has the elements for. */
export const grandsFor = (known: string, pouch = "") => GRAND_KINDS.filter((kind) => canMix(GRANDS[kind].mix, known, pouch));
export const BEAM_HALF = 0.9;

const sorted = (mix: string) => [...mix].sort((a, b) => ELEMENTS.indexOf(a as any) - ELEMENTS.indexOf(b as any)).join("");
const BY_MIX = new Map(GRAND_KINDS.map((kind) => [sorted(TABLE[kind].mix), kind]));
export const grandOf = (mix: string): GrandKind | null => BY_MIX.get(sorted(mix)) ?? null;

/** Where a grand spell goes: it starts at the aim point, but the beam starts at its caster. */
export function placeGrand(kind: GrandKind, x: number, y: number, aimX: number, aimY: number, fallback: number): Placed {
  const placed = place("blast", false, x, y, aimX, aimY, fallback);
  return kind === "beam" ? { ...placed, cx: x, cy: y } : placed;
}
