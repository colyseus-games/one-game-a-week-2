import { COOLDOWN, ELEMENTS, ELEMENT_RULES, WILD_COOLDOWN, solve } from "./spells.js";
import { GRAND_COOLDOWN } from "./grands.js";
import { WIZARD_HP } from "./constants.js";

/** What an item is, and so where it's worn. Two rings fit. */
export type ItemKind = "hat" | "cloak" | "staff" | "amulet" | "ring" | "brooch";
export const SLOTS = ["hat", "cloak", "staff", "amulet", "ring", "ring2", "brooch"] as const;
export type Slot = (typeof SLOTS)[number];
export const kindOf = (slot: Slot): ItemKind => (slot === "ring2" ? "ring" : slot);
export const ITEM_KINDS: ItemKind[] = ["hat", "cloak", "staff", "amulet", "ring", "brooch"];

/** When something happens by itself. */
export type Moment = "kill" | "crit" | "hurt" | "dash" | "cast" | "grand";
export type Deed = "bang" | "shards" | "souls" | "thunder" | "heal" | "shield" | "star" | "wild" | "bones" | "decoy";

interface Mod {
  /** What it says, with its number. */
  text: (n: number) => string;
  /** Its number, rolled between these two. `grows` is for numbers that get bigger with the item's level. */
  low: number; high: number; grows?: boolean;
  /** What it turns up on. Without it, only on legendary items. */
  on?: ItemKind[];
  /** In the name of an item. */
  word: string;
  /** What it does when, with its number as the chance in percent. */
  when?: Moment; does?: Deed;
}

const WHEN: Record<Moment, string> = {
  kill: "when you beat a monster", crit: "on a critical hit", hurt: "when you get hurt", dash: "when you cast on yourself",
  cast: "when you cast", grand: "on a grand spell",
};
/** The numbers in these are in `trigger()` in src/rooms/MyRoom.ts. */
const DOES: Record<Deed, string> = {
  bang: "a bang", shards: "ice shards", souls: "angry souls", thunder: "a lightning bolt", heal: "10 healing", shield: "a 20 shield",
  star: "2 s off your star", wild: "3 s of wild magic", bones: "three skeletons", decoy: "a decoy",
};
const WORDS: Record<Deed, string> = {
  bang: "Explosions", shards: "Splinters", souls: "Lost Souls", thunder: "Thunder", heal: "Second Helpings", shield: "Bubbles",
  star: "Stargazing", wild: "Bad Ideas", bones: "Old Friends", decoy: "Alibis",
};
const on = (when: Moment, does: Deed, low: number, high: number, kinds?: ItemKind[]): Record<string, Mod> => ({
  [`${when}_${does}`]: { text: (n) => `${n}% chance of ${DOES[does]} ${WHEN[when]}`, low, high, on: kinds, word: WORDS[does], when, does },
});

/** Everything an item can do. A new one is a row here; only a new kind of rule needs code, in src/rooms/MyRoom.ts. */
export const MODS: Record<string, Mod> = {
  life: { text: (n) => `+${n} health`, low: 8, high: 15, grows: true, on: ["hat", "cloak", "amulet", "ring", "brooch"], word: "Well-Fed" },
  power: { text: (n) => `+${n}% damage`, low: 5, high: 10, grows: true, on: ["hat", "staff", "amulet", "ring"], word: "Mighty" },
  ...Object.fromEntries(ELEMENTS.map((element): [string, Mod] => [`p_${element}`, {
    text: (n) => `+${n}% damage with ${ELEMENT_RULES[element].name}`, low: 10, high: 18, grows: true, on: ["staff", "amulet", "ring", "brooch"], word: ELEMENT_RULES[element].adjective,
  }])),
  haste: { text: (n) => `${n}% faster casting`, low: 5, high: 10, on: ["hat", "staff", "ring"], word: "Hasty" },
  size: { text: (n) => `${n}% bigger spells`, low: 5, high: 10, on: ["hat", "staff", "amulet"], word: "Oversized" },
  crit: { text: (n) => `+${n}% critical chance`, low: 5, high: 10, on: ["hat", "staff", "amulet", "ring"], word: "Pointed" },
  critPower: { text: (n) => `+${n}% critical damage`, low: 20, high: 40, on: ["staff", "ring", "brooch"], word: "Nasty" },
  speed: { text: (n) => `${n}% faster walking`, low: 4, high: 9, on: ["cloak", "brooch"], word: "Nimble" },
  armor: { text: (n) => `${n}% less damage taken`, low: 4, high: 8, on: ["hat", "cloak", "brooch"], word: "Padded" },
  regen: { text: (n) => `${n} health a second`, low: 1, high: 2, grows: true, on: ["cloak", "amulet", "brooch"], word: "Cozy" },
  leech: { text: (n) => `${n}% of your spells' damage heals you`, low: 2, high: 4, on: ["staff", "amulet", "ring"], word: "Thirsty" },
  heal: { text: (n) => `${n}% stronger healing`, low: 12, high: 25, grows: true, on: ["hat", "cloak", "staff", "amulet"], word: "Caring" },
  ward: { text: (n) => `${n}% stronger shields`, low: 12, high: 25, grows: true, on: ["hat", "cloak", "amulet", "brooch"], word: "Sturdy" },
  star: { text: (n) => `your star is ready ${n}% sooner`, low: 6, high: 12, on: ["hat", "staff", "amulet"], word: "Starry" },
  soft: { text: (n) => `your spells hurt wizards ${n}% less`, low: 20, high: 35, on: ["hat", "staff", "ring", "brooch"], word: "Polite" },
  luck: { text: (n) => `${n}% more luck with items`, low: 10, high: 20, on: ["amulet", "ring", "brooch"], word: "Lucky" },
  learn: { text: (n) => `${n}% more experience`, low: 5, high: 10, on: ["hat", "amulet", "brooch"], word: "Curious" },
  echo: { text: (n) => (n >= 100 ? "every spell is cast twice" : `${n}% chance to cast a spell twice`), low: 6, high: 12, on: ["hat", "staff"], word: "Echoing" },

  ...on("kill", "bang", 15, 30, ["staff", "ring", "brooch"]),
  ...on("kill", "shards", 15, 30, ["staff", "ring", "amulet"]),
  ...on("kill", "souls", 15, 30, ["cloak", "ring", "amulet"]),
  ...on("kill", "thunder", 12, 25, ["hat", "staff", "ring"]),
  ...on("kill", "heal", 20, 40, ["cloak", "amulet", "ring"]),
  ...on("kill", "star", 15, 30, ["hat", "amulet"]),
  ...on("kill", "wild", 4, 8, ["hat", "staff", "brooch"]),
  ...on("crit", "thunder", 20, 40, ["staff", "ring"]),
  ...on("crit", "shards", 20, 40, ["staff", "ring", "brooch"]),
  ...on("crit", "heal", 20, 40, ["cloak", "ring"]),
  ...on("crit", "star", 15, 30, ["hat", "amulet"]),
  ...on("hurt", "bang", 30, 60, ["cloak", "brooch"]),
  ...on("hurt", "shards", 40, 80, ["hat", "cloak", "amulet"]),
  ...on("hurt", "shield", 20, 40, ["hat", "cloak", "brooch"]),
  ...on("dash", "shield", 40, 80, ["cloak", "amulet", "brooch"]),
  ...on("dash", "thunder", 40, 80, ["cloak", "staff", "ring"]),
  ...on("dash", "bang", 40, 80, ["cloak", "brooch"]),
  ...on("cast", "thunder", 8, 16, ["hat", "staff", "amulet"]),
  ...on("grand", "wild", 40, 80, ["hat", "amulet"]),
  ...on("grand", "shield", 60, 100, ["cloak", "brooch"]),

  // only on legendary items
  ...on("kill", "bones", 8, 14),
  ...on("hurt", "decoy", 60, 100),
  ...Object.fromEntries(ELEMENTS.map((element): [string, Mod] => [`carry_${element}`, {
    text: () => `every spell has one more ${ELEMENT_RULES[element].name} in it`, low: 1, high: 1, word: "",
  }])),
  fragile: { text: (n) => `${n}% less health`, low: 50, high: 40, word: "" },
  sluggish: { text: (n) => `${n}% slower casting`, low: 70, high: 50, word: "" },
  heavy: { text: (n) => `${n}% slower walking`, low: 20, high: 12, word: "" },
  toll: { text: (n) => `every spell costs you ${n} health`, low: 4, high: 3, word: "" },
  bulk: { text: (n) => `+${n}% damage for every 10 health you have at most`, low: 2, high: 4, word: "" },
  candle: { text: (n) => `+${n}% damage while you're below 40% health`, low: 80, high: 120, word: "" },
  grudge: { text: (n) => `+${n}% damage for 3 s after you get hurt`, low: 50, high: 80, word: "" },
  umbrella: { text: (n) => `+${n}% damage while you have a shield`, low: 45, high: 70, word: "" },
  turncoat: { text: () => "your healing hurts monsters instead of helping them", low: 1, high: 1, word: "" },
  shiver: { text: (n) => `critical hits freeze for ${n} s`, low: 1, high: 2, word: "" },
};

/** Cream, blue, gold and pink. */
export const RARITIES = [
  { name: "Common", color: 0xf4f1e8 }, { name: "Magic", color: 0x6fc0ff }, { name: "Rare", color: 0xffc933 }, { name: "Legendary", color: 0xff5fa2 },
];
export const LEGENDARY = 3;

/** What each kind of item comes as, with the mod it always has. For hats, cloaks and staffs, the order is also how they look: see src/client/wardrobe.ts. */
export const BASES: Record<ItemKind, [name: string, mod: string][]> = {
  hat: [["Pointy Hat", "power"], ["Top Hat", "crit"], ["Mushroom Cap", "heal"], ["Paper Crown", "star"], ["Kettle Helmet", "armor"]],
  cloak: [["Bathrobe", "regen"], ["Dramatic Cape", "speed"], ["Suspicious Collar", "ward"], ["Feather Mantle", "life"]],
  staff: [["Crooked Twig", "power"], ["Crystal Stick", "crit"], ["Moon Rod", "size"], ["Juggling Staff", "haste"]],
  amulet: [["Button Necklace", "life"], ["Tooth Amulet", "leech"], ["Bottled Eye", "critPower"]],
  ring: [["Onion Ring", "life"], ["Curtain Ring", "haste"], ["Mood Ring", "power"]],
  brooch: [["Beetle Brooch", "armor"], ["Shiny Spoon", "critPower"], ["Lucky Sock", "luck"]],
};

interface Legend { kind: ItemKind; base: number; name: string; quip: string; mods: string[]; }
/** One of a kind: made by hand, and meant to build a wizard around. */
export const LEGENDS: Record<string, Legend> = {
  decisions: { kind: "hat", base: 0, name: "Hat of Poor Decisions", quip: "It seemed like a good idea.", mods: ["candle", "power", "power", "fragile"] },
  chamber: { kind: "hat", base: 1, name: "The Echo Chamber", quip: "The Echo Chamber.", mods: ["echo", "sluggish", "size"] },
  hive: { kind: "hat", base: 2, name: "Cap of the Undergrowth", quip: "Something down there likes you.", mods: ["kill_bones", "kill_souls", "p_d"] },
  important: { kind: "hat", base: 3, name: "Crown of Someone Important", quip: "Not you, but still.", mods: ["luck", "luck", "learn", "crit"] },
  pyro: { kind: "cloak", base: 0, name: "Pyromaniac's Bathrobe", quip: "Slightly singed. So are your friends.", mods: ["carry_f", "p_f", "kill_bang"] },
  unit: { kind: "cloak", base: 3, name: "Absolute Unit", quip: "In awe at the size of this coat.", mods: ["life", "life", "life", "bulk", "heavy"] },
  alibi: { kind: "cloak", base: 1, name: "Cloak of Visibility", quip: "Everyone is looking. Just not at you.", mods: ["hurt_decoy", "speed", "speed", "armor"] },
  boom: { kind: "staff", base: 3, name: "Boomstick", quip: "It does one thing.", mods: ["kill_bang", "kill_bang", "p_f", "size"] },
  baton: { kind: "staff", base: 0, name: "Conductor's Baton", quip: "Mind the puddles.", mods: ["carry_t", "crit_thunder", "crit", "p_t"] },
  crook: { kind: "staff", base: 2, name: "Turncoat's Crook", quip: "Get well soon. Or else.", mods: ["turncoat", "heal", "heal", "p_l"] },
  candle: { kind: "amulet", base: 0, name: "The Last Candle", quip: "Burns best at the very end.", mods: ["candle", "leech", "regen"] },
  winter: { kind: "amulet", base: 2, name: "Bottled Winter", quip: "Do not open indoors.", mods: ["carry_i", "shiver", "crit", "crit"] },
  gazer: { kind: "amulet", base: 1, name: "Stargazer's Tooth", quip: "It fell out while looking up.", mods: ["star", "star", "star", "grand_wild"] },
  pact: { kind: "ring", base: 2, name: "Blood Pact", quip: "The small print is very small.", mods: ["toll", "power", "power", "power", "leech"] },
  regret: { kind: "ring", base: 1, name: "Ring of Mild Regret", quip: "You'll be sorry. So will they.", mods: ["grudge", "hurt_shards", "life"] },
  hands: { kind: "ring", base: 0, name: "Two Left Hands", quip: "Always pointing at yourself.", mods: ["dash_thunder", "dash_shield", "haste"] },
  brolly: { kind: "brooch", base: 1, name: "Pocket Umbrella", quip: "Never leave the hut without it.", mods: ["umbrella", "ward", "grand_shield"] },
  leak: { kind: "brooch", base: 0, name: "Leaking Nothing", quip: "Keep away from socks.", mods: ["carry_o", "size", "p_o"] },
};

export interface Item {
  id: number; kind: ItemKind; base: number; rarity: number; level: number;
  /** The first one comes with the base. */
  mods: [mod: string, n: number][];
  legend?: string;
}

const pick = <T>(random: () => number, from: readonly T[]) => from[Math.floor(random() * from.length)];
function roll(random: () => number, id: string, level: number, share = 1): [string, number] {
  const { low, high, grows } = MODS[id];
  const n = (low + (high - low) * random()) * (grows ? 1 + (level - 1) * 0.06 : 1) * share;
  return [id, Math.max(1, Math.round(n))];
}

/** How rare something is. `luck` is in percent. */
export function rollRarity(random: () => number, luck: number, least = 0): number {
  const n = random() / (1 + luck / 100);
  return Math.max(least, n < 0.03 ? 3 : n < 0.17 ? 2 : n < 0.5 ? 1 : 0);
}

export function makeItem(random: () => number, kind: ItemKind, rarity: number, level: number): Omit<Item, "id"> {
  if (rarity === LEGENDARY) {
    const [legend, { base, mods }] = pick(random, Object.entries(LEGENDS).filter(([, each]) => each.kind === kind));
    const rolled = new Map<string, number>([roll(random, BASES[kind][base][1], level, 0.7)]);
    // one that's there twice is twice as strong
    for (const id of mods) { rolled.set(id, (rolled.get(id) ?? 0) + roll(random, id, level)[1]); }
    if (legend === "chamber") { rolled.set("echo", 100); }
    return { kind, base, rarity, level, legend, mods: [...rolled] };
  }
  const base = Math.floor(random() * BASES[kind].length);
  const mods = [roll(random, BASES[kind][base][1], level, 0.7)];
  const fits = (triggers: boolean) => Object.keys(MODS).filter((id) => MODS[id].on?.includes(kind) && !!MODS[id].when === triggers && !mods.some(([had]) => had === id));
  for (let i = 0; i < [1, 2, 3][rarity]; i++) { mods.push(roll(random, pick(random, fits(false)), level)); }
  if (rarity === 2 || (rarity === 1 && random() < 0.3)) { mods.push(roll(random, pick(random, fits(true)), level)); }
  return { kind, base, rarity, level, mods };
}

export function itemName({ kind, base, legend, mods }: Item): string {
  if (legend) { return LEGENDS[legend]?.name ?? "Something Old"; }
  const own = mods.slice(1).map(([id]) => MODS[id]).filter(Boolean);
  const first = own.find(({ when }) => !when);
  const last = own.find(({ when }) => when);
  return [first?.word, BASES[kind][base][0], last && `of ${last.word}`].filter(Boolean).join(" ");
}
/** One line for everything it does. */
export const itemLines = ({ mods }: Item) => mods.filter(([id]) => MODS[id]).map(([id, n]) => MODS[id].text(n));
/** Which of two to keep, when there's only room for one. */
export const worthOf = ({ rarity, level }: Item) => rarity * 100 + level;
/** The experience in it. */
export const meltOf = ({ rarity, level }: Item) => [4, 9, 20, 50][rarity] + level * 2;

// ---- the wizard who wears it

/** How a wizard looks: what they wear goes before what they were made with. Colors are in `CLOTHS`. */
export interface Look { hat: number; hatColor: number; cloak: number; cloakColor: number; staff: number; }
export const CLOTHS = [0x8e44ec, 0xffc933, 0xff5fa2, 0xf4f1e8, 0xff6b2c, 0x2e9bff, 0x23b5a0, 0x4fa653, 0xd93a4a, 0x46327a];
/** How many there are to choose from, for each part of a look. */
export const CHOICES: Look = { hat: BASES.hat.length, hatColor: CLOTHS.length, cloak: BASES.cloak.length, cloakColor: CLOTHS.length, staff: BASES.staff.length };
export const LOOK_PARTS = Object.keys(CHOICES) as (keyof Look)[];
/** They're put together from these two, so nobody has to read what somebody else typed. */
export const NAMES = [
  ["Fizzle", "Bramble", "Mumble", "Puddle", "Waffle", "Gizmo", "Noodle", "Twiggy", "Crumb", "Pickle", "Marble", "Wobble", "Tansy", "Dusty", "Bumble", "Sprocket"],
  ["Mossbeard", "Bogfoot", "Hexley", "Kettleby", "Toadwater", "Oopsworth", "Sparkles", "Underhat", "Grumbleton", "Nightsock", "Swampkin", "Wandless", "Boomer", "Fogbottom", "Quickspell", "Turnip"],
];

export interface Hero {
  id: number; name: string; look: Look; level: number;
  /** Experience since the last level. */
  xp: number;
  worn: Partial<Record<Slot, Item>>; bag: Item[];
  /** The id of the next item. */
  next: number;
}
export const MAX_HEROES = 8;
export const BAG = 24;
export const MAX_LEVEL = 30;
/** Experience to the next level. */
export const xpFor = (level: number) => 60 + 40 * level;
/** For every level after the first. */
export const LEVEL_LIFE = 3;
export const LEVEL_POWER = 2;

/** What everyone sees: what's worn, in the order of `Look`. */
export const lookOf = ({ look, worn }: Hero) => LOOK_PARTS.map((part) => worn[part as Slot]?.base ?? look[part]).join();
export function readLook(code: string): Look {
  const numbers = code.split(",").map(Number);
  return Object.fromEntries(LOOK_PARTS.map((part, i) => [part, numbers[i] < CHOICES[part] ? numbers[i] : 0])) as unknown as Look;
}

/** What everything they wear adds up to, by mod. */
export type Totals = Record<string, number>;
const MOST: Totals = { crit: 100, armor: 60, star: 70, soft: 90, speed: 60, size: 100, haste: 150, heavy: 40, fragile: 80, leech: 25 };
export function totalsOf({ level, worn }: Pick<Hero, "level" | "worn">): Totals {
  const sum: Totals = Object.fromEntries(Object.keys(MODS).map((id) => [id, 0]));
  sum.life = (level - 1) * LEVEL_LIFE;
  sum.power = (level - 1) * LEVEL_POWER;
  for (const item of Object.values(worn)) { for (const [id, n] of item.mods) { if (id in sum) { sum[id] += n; } } }
  for (const [id, most] of Object.entries(MOST)) { sum[id] = Math.min(most, sum[id]); }
  return sum;
}
export const healthOf = (gear: Totals) => Math.max(20, Math.round((WIZARD_HP + gear.life) * (1 - gear.fragile / 100)));
export const speedOf = (gear: Totals) => 1 + (gear.speed - gear.heavy) / 100;
export const cooldownOf = (gear: Totals, wild: boolean) => ((wild ? WILD_COOLDOWN : COOLDOWN) * (1 + gear.sluggish / 100)) / (1 + gear.haste / 100);
export const grandCooldownOf = (gear: Totals) => GRAND_COOLDOWN * (1 - gear.star / 100);
/** The mix that's really cast. */
export const carried = (gear: Totals, mix: string) => mix + ELEMENTS.filter((element) => gear[`carry_${element}`] > 0).join("");
export const sizeOf = (gear: Totals, mix: string) => solve(mix).size * (1 + gear.size / 100);

/** Adds experience. Returns how many levels that was. */
export function learn(hero: Hero, xp: number): number {
  const before = hero.level;
  hero.xp += Math.round(xp);
  while (hero.level < MAX_LEVEL && hero.xp >= xpFor(hero.level)) {
    hero.xp -= xpFor(hero.level);
    hero.level++;
  }
  if (hero.level === MAX_LEVEL) { hero.xp = 0; }
  return hero.level - before;
}

/** Puts something in the bag. When it's full, the least of it melts. */
export function stash(hero: Hero, made: Omit<Item, "id">): Item {
  const item = { ...made, id: hero.next++ };
  hero.bag.push(item);
  if (hero.bag.length > BAG) { melt(hero, hero.bag.reduce((least, each) => (worthOf(each) < worthOf(least) ? each : least)).id); }
  return item;
}
/** An item in the bag turns into experience. Returns the levels, or null if it isn't there. */
export function melt(hero: Hero, id: number): number | null {
  const item = hero.bag.find((each) => each.id === id);
  if (!item) { return null; }
  hero.bag = hero.bag.filter((each) => each !== item);
  return learn(hero, meltOf(item));
}
/** Puts on something from the bag. What was there goes into the bag instead. A ring takes the free finger, or the one with the lesser ring. */
export function wear(hero: Hero, id: number): boolean {
  const item = hero.bag.find((each) => each.id === id);
  if (!item) { return false; }
  const { ring, ring2 } = hero.worn;
  const slot: Slot = item.kind === "ring" && ring && (!ring2 || worthOf(ring2) < worthOf(ring)) ? "ring2" : item.kind;
  const old = hero.worn[slot];
  hero.bag = hero.bag.flatMap((each) => (each !== item ? [each] : old ? [old] : []));
  hero.worn[slot] = item;
  return true;
}
export function takeOff(hero: Hero, slot: Slot): boolean {
  const item = hero.worn[slot];
  if (!item || hero.bag.length >= BAG) { return false; }
  delete hero.worn[slot];
  hero.bag.push(item);
  return true;
}

/** What a player can do with their things, in a room or from the menu. */
export type GearAction = { do: "wear" | "melt"; item: number } | { do: "off"; slot: Slot };
export function changeGear(hero: Hero, action: any): boolean {
  if (action?.do === "wear") { return wear(hero, action.item); }
  if (action?.do === "melt") { return melt(hero, action.item) !== null; }
  return action?.do === "off" && SLOTS.includes(action.slot) && takeOff(hero, action.slot);
}
