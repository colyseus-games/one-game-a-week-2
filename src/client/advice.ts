import { DECOY_RANGE, ISLAND_R, MONSTERS, WIZARD_HP, type MonsterKind } from "../shared/constants.js";
import { GRANDS, GRAND_KINDS, grandsFor, type GrandKind } from "../shared/grands.js";
import { AIM_RANGE, ELEMENTS, MAX_MIX, ZAP_DAMAGE, canMix, fromCaster, place, solve, touches, type Spell } from "../shared/spells.js";

interface Wizard { x: number; y: number; hp: number; shield: number; }
interface Foe { kind: MonsterKind; x: number; y: number; hp: number; shield: number; slowed: boolean; }
/** `down` is how many wizards are knocked out, `grand` whether our grand magic is ready. `known` are the elements we have, all by default, and `pouch` the loose ones. */
export interface Situation { me: Wizard; friends: Wizard[]; monsters: Foe[]; down?: number; grand?: boolean; known?: string; pouch?: string; }

/** The mix each card shows, or null for a card with nothing to say. */
export type Cards = (string | null)[];
export const CARDS = 3;
const ALL = ELEMENTS.join("");
const NONE: Cards = Array(CARDS).fill(null);

const extend = (from: string, first: number): string[] =>
  ELEMENTS.slice(first).flatMap((element, i) => [from + element, ...(from.length + 1 < MAX_MIX ? extend(from + element, first + i) : [])]);
const MIXES = extend("", 0).map((mix) => ({ mix, spell: solve(mix) }));

/** What `mix` still needs once `held` is in the queue, or null if it can't be reached from there. */
export function missing(mix: string, held: string): string | null {
  let rest = mix;
  for (const element of held) {
    if (!rest.includes(element)) { return null; }
    rest = rest.replace(element, "");
  }
  return rest;
}

/** With nobody in reach, plan for the monsters on their way: they arrive as they stand, a few meters off. */
function expected({ me, monsters }: Situation): { foes: Foe[]; weight: number } {
  const away = (foe: Foe) => Math.hypot(foe.x - me.x, foe.y - me.y);
  const near = [...monsters].sort((a, b) => away(a) - away(b)).slice(0, 12);
  if (near.length && away(near[0]) <= AIM_RANGE) { return { foes: near, weight: 1 }; }
  const pack: Foe[] = near.length ? near : [-1.2, 0, 1.2].map((x) => ({ kind: "bogling", x, y: 0, hp: MONSTERS.bogling.hp, shield: 0, slowed: false }));
  const [first] = pack;
  return { foes: pack.map((foe) => ({ ...foe, x: foe.x - first.x + me.x, y: foe.y - first.y + me.y + 5 })), weight: 0.3 };
}

/** Roughly how much good a spell does in points of health, aimed at `to`. */
function worth(spell: Spell, to: { x: number; y: number }, { me, friends }: Situation, foes: Foe[], weight: number) {
  const at = place(spell.shape, false, me.x, me.y, to.x, to.y, 0, spell.size);
  let good = 0;
  let drained = 0;
  let fooled = 0;
  let touched = 0;
  for (const foe of foes) {
    const stats = MONSTERS[foe.kind];
    if (spell.decoy && Math.hypot(foe.x - at.cx, foe.y - at.cy) < DECOY_RANGE) { fooled++; }
    if (!touches(at, foe.x, foe.y, stats.radius)) { continue; }
    touched++;
    const dealt = Math.min(foe.hp, Math.max(0, spell.damage * (spell.shatter && foe.slowed ? 2 : 1) - foe.shield));
    drained += Math.min(spell.drain, dealt);
    good += dealt;
    if (dealt >= foe.hp) { good += 15; continue; }
    good -= Math.min(stats.hp - foe.hp, spell.heal) + spell.shield * 0.8;
    good += spell.flames * 5 - spell.garden * 4;
    good += (foe.slowed ? 0 : spell.slow * 4 + spell.freeze * 10) + spell.dizzy * 6 + (spell.steam ? 5 : 0) + (spell.oops ? 6 : 0);
    if (spell.oops || !spell.push) { continue; }
    const outX = foe.x - at.cx;
    const outY = foe.y - at.cy;
    const way = fromCaster(spell.shape) ? at.angle : Math.atan2(outY, outX);
    if (!fromCaster(spell.shape) && Math.hypot(outX, outY) < 0.3) { continue; }
    const push = spell.push * stats.push;
    const before = Math.hypot(foe.x, foe.y);
    const after = Math.hypot(foe.x + Math.cos(way) * push, foe.y + Math.sin(way) * push);
    // off the edge is as good as beaten, and away from the cauldron buys time
    good += before < ISLAND_R && after > ISLAND_R + 0.5 ? foe.hp - dealt + 15 : (after - before) * 2;
  }
  good += Math.min(fooled, 4) * spell.decoy;
  // the others are never far
  good += Math.min(spell.zaps, foes.length - touched) * ZAP_DAMAGE + (touched > 0 ? spell.rocks * 3 + spell.pull * 2 + spell.hole : 0);
  good *= weight;
  good += Math.min(WIZARD_HP - me.hp, drained * weight) * 1.2;
  for (const wizard of [me, ...friends]) {
    if ((wizard === me && fromCaster(spell.shape)) || !touches(at, wizard.x, wizard.y, 0.4)) { continue; }
    const danger = weight === 1 && foes.some((foe) => Math.hypot(foe.x - wizard.x, foe.y - wizard.y) < 5);
    good += Math.min(WIZARD_HP - wizard.hp, spell.heal) * (wizard.hp <= 50 ? 3 : 1.5);
    good += Math.max(0, spell.shield - wizard.shield) * (danger ? 0.9 : 0.3);
    good -= spell.damage * 1.3 + spell.slow * 5 + spell.freeze * 15 + spell.dizzy * 8 + (spell.oops ? 15 : 0);
    if (!(wizard === me && spell.shape === "dome")) { good -= spell.push * 2; }
  }
  return good;
}

/**
 * The cards for what's in the queue. A card never moves: it keeps its place, and its mix for as long as the queue can
 * still become it. The others turn into the best mixes that can, or with an empty queue, the best there are.
 * One card is for the grand spell in `grand`, or any other the queue can become.
 */
export function advise(held: string, before: Cards, now: Situation, grand: GrandKind | null = null): Cards {
  const cards = held ? before.map((mix) => (mix && missing(mix, held) !== null ? mix : null)) : [...NONE];
  if (grand && held.length < MAX_MIX) {
    const mixes = [grand, ...grandsFor(now.known ?? ALL, now.pouch)].map((kind) => GRANDS[kind].mix).filter((mix) => missing(mix, held) !== null);
    const free = cards.lastIndexOf(null);
    if (mixes.length > 0 && free >= 0 && !mixes.some((mix) => cards.includes(mix))) { cards[free] = mixes[0]; }
  }
  if (held.length === MAX_MIX) { return cards.some(Boolean) ? cards : [held, ...cards.slice(1)]; }

  const { foes, weight } = expected(now);
  const aims = [now.me, ...now.friends.filter((friend) => Math.hypot(friend.x - now.me.x, friend.y - now.me.y) < AIM_RANGE), ...foes.slice(0, 6)];
  // three of a kind is no choice: different shapes and elements to start with, then different elements to add
  const kinds = (mix: string) => [[...new Set(missing(mix, held))].join(""), ...(held ? [] : [solve(mix).shape])];
  const grands = GRAND_KINDS.map((kind) => GRANDS[kind].mix);
  const taken = new Set(cards.filter((mix) => mix !== null && !(grand && grands.includes(mix))).flatMap(kinds));
  const ranked = MIXES.filter(({ mix }) => mix.length > held.length && canMix(mix, now.known ?? ALL, now.pouch) && missing(mix, held) !== null).map(({ mix, spell }) => {
    let good = Math.max(...aims.map((to) => worth(spell, to, now, foes, weight)));
    if (good > 0) { good *= 0.95 ** (mix.length + new Set(mix).size) * (before.includes(mix) ? 1.3 : 1); }
    return { mix, good };
  }).sort((a, b) => b.good - a.good);
  const fresh: string[] = [];
  for (const { mix } of ranked) {
    if (fresh.length + cards.filter(Boolean).length === CARDS) { break; }
    if (cards.includes(mix) || kinds(mix).some((kind) => taken.has(kind))) { continue; }
    for (const kind of kinds(mix)) { taken.add(kind); }
    fresh.push(mix);
  }
  if (!held) { before.forEach((mix, i) => { if (mix && fresh.includes(mix) && cards[i] === null) { cards[i] = mix; } }); }
  const left = fresh.filter((mix) => !cards.includes(mix));
  return cards.map((mix) => mix ?? left.shift() ?? null);
}

/** Keeps the cards up to date without them changing under someone's nose. */
export function createAdviser() {
  let cards = NONE;
  let last = "";
  let wait = 0;
  let turns = 0;
  /** The grand spell to show: the one that brings people back when it's needed, or the next every few seconds. */
  const feature = ({ grand, down, me, known = ALL, pouch }: Situation): GrandKind | null => {
    if (!grand) { return null; }
    const mine = grandsFor(known, pouch);
    const others = mine.filter((kind) => kind !== "dawn");
    return mine.includes("dawn") && (down > 0 || me.hp <= 40) ? "dawn" : others[Math.floor(turns / 4) % others.length] ?? null;
  };
  const refresh = (held: string, now: Situation) => { cards = advise(held, cards, now, feature(now)); };
  return (dt: number, held: string, look: () => Situation): Cards => {
    wait -= dt;
    if (held !== last) {
      last = held;
      if (held) { refresh(held, look()); } else { wait = 0.4; } // until the spell has landed
    } else if (!held && wait <= 0) {
      wait = 2;
      turns++;
      refresh("", look());
    }
    return cards;
  };
}
