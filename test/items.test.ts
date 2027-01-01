import assert from "assert";
import {
  BAG, BASES, ITEM_KINDS, LEGENDS, MAX_LEVEL, MODS, RARITIES, carried, cooldownOf, healthOf, itemLines, itemName, learn, lookOf, makeItem, melt, readLook, sizeOf, stash, takeOff, totalsOf, wear, xpFor,
  type Hero, type Item,
} from "../src/shared/items.js";
import { COOLDOWN, solve } from "../src/shared/spells.js";

const hero = (): Hero => ({ id: 1, name: "Fizzle Turnip", look: { hat: 0, hatColor: 1, cloak: 1, cloakColor: 2, staff: 3 }, level: 1, xp: 0, worn: {}, bag: [], next: 1 });
const item = (kind: Item["kind"], mods: Item["mods"], rarity = 0, base = 0) => ({ kind, base, rarity, level: 1, mods });
/** The same numbers every time. */
function dice(seed: number) {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

describe("items", () => {
  it("makes items of every kind and rarity, which all say what they do", () => {
    const random = dice(5);
    for (const kind of ITEM_KINDS) {
      for (let rarity = 0; rarity < RARITIES.length; rarity++) {
        for (let i = 0; i < 40; i++) {
          const made = { ...makeItem(random, kind, rarity, 1 + (i % MAX_LEVEL)), id: i };
          assert.strictEqual(itemLines(made).length, made.mods.length);
          assert.ok(itemName(made).length > 3 && BASES[kind][made.base]);
          for (const [id, n] of made.mods) { assert.ok(MODS[id] && Number.isInteger(n) && n > 0, `${id} ${n}`); }
          assert.strictEqual(!!made.legend, rarity === 3);
        }
      }
    }
    for (const { mods, kind, base } of Object.values(LEGENDS)) { assert.ok(BASES[kind][base] && mods.every((id) => MODS[id])); }
  });

  it("puts things on and takes them off, with a ring on each hand", () => {
    const own = hero();
    const [a, b, c, hat] = [item("ring", [["life", 10]]), item("ring", [["life", 20]], 2), item("ring", [["life", 30]], 1), item("hat", [["power", 50]], 0, 2)].map((each) => stash(own, each));
    for (const { id } of [a, b, c, hat]) { assert.ok(wear(own, id)); }
    assert.deepStrictEqual([own.worn.ring, own.worn.ring2, own.bag], [c, b, [a]], "the lesser ring made room");
    assert.strictEqual(healthOf(totalsOf(own)), 150);
    assert.strictEqual(totalsOf(own).power, 50);
    assert.strictEqual(readLook(lookOf(own)).hat, 2, "everyone sees the hat");
    assert.ok(takeOff(own, "hat") && !takeOff(own, "hat") && !wear(own, 99));
    assert.strictEqual(readLook(lookOf(own)).hat, 0);
  });

  it("melts the least of a full bag, and never loses the best", () => {
    const own = hero();
    const best = stash(own, item("hat", [["power", 1]], 3));
    for (let i = 0; i < BAG + 5; i++) { stash(own, item("hat", [["power", 1]], i % 3)); }
    assert.strictEqual(own.bag.length, BAG);
    assert.ok(own.bag.includes(best) && (own.xp > 0 || own.level > 1));
    assert.strictEqual(melt(own, 12345), null);
  });

  it("levels up, and stops at the top", () => {
    const own = hero();
    assert.strictEqual(learn(own, xpFor(1) + xpFor(2) + 5), 2);
    assert.deepStrictEqual([own.level, own.xp], [3, 5]);
    assert.ok(totalsOf(own).life > 0 && totalsOf(own).power > 0);
    learn(own, 1e6);
    assert.deepStrictEqual([own.level, own.xp], [MAX_LEVEL, 0]);
  });

  it("changes spells: what's in them, how big and how fast", () => {
    const own = hero();
    own.worn.cloak = { ...item("cloak", [["carry_t", 1], ["size", 50], ["haste", 100]]), id: 1 };
    const gear = totalsOf(own);
    assert.strictEqual(carried(gear, "ww"), "wwt");
    assert.strictEqual(solve(carried(gear, "ww")).zaps, 2);
    assert.strictEqual(sizeOf(gear, "ww"), 1.2 * 1.5);
    assert.strictEqual(cooldownOf(gear, false), COOLDOWN / 2);
    for (const mix of ["fffe", "iiii", "fffff"]) { assert.ok(solve(mix).size > 1.4 || mix === "fffe"); }
  });
});
