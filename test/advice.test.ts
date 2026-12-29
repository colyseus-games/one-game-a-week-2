import assert from "assert";
import { advise, missing, type Situation } from "../src/client/advice.js";
import { GRANDS, grandOf } from "../src/shared/grands.js";
import { ELEMENTS, ELEMENT_RULES, solve } from "../src/shared/spells.js";

const me = { x: 0, y: 4, hp: 100, shield: 0 };
const bogling = (x: number, y: number) => ({ kind: "bogling" as const, x, y, hp: 30, shield: 0, slowed: false });
const quiet: Situation = { me, friends: [], monsters: [] };
const crowd: Situation = { me, friends: [], monsters: [bogling(0, 9), bogling(1, 9), bogling(-1, 9)] };
const hurt: Situation = { me: { ...me, hp: 30 }, friends: [], monsters: [] };

describe("combo helper", () => {
  it("always has three different kinds of spell to start with, that fit what's going on", () => {
    for (const now of [quiet, crowd, hurt]) {
      const cards = advise("", [null, null, null], now);
      assert.strictEqual(new Set(cards.map((mix) => solve(mix).shape)).size, 3);
    }
    assert.ok(solve(advise("", [null, null, null], crowd)[0]).damage > 0);
    assert.ok(solve(advise("", [null, null, null], hurt)[0]).heal > 0);
  });

  it("keeps a card in its place while the queue can still become it, and offers branches in the others", () => {
    const cards = ["ffw", "lll", "wwi"];
    const one = advise("w", cards, crowd);
    assert.deepStrictEqual([one[0], one[2]], ["ffw", "wwi"]);
    const two = advise("wf", one, crowd);
    assert.strictEqual(two[0], "ffw");
    for (const mix of [...one, ...two]) { assert.ok(mix); }
    for (const mix of two) { assert.notStrictEqual(missing(mix, "wf"), null); }
    assert.deepStrictEqual(advise("wff", two, crowd), ["ffw", null, null]);
  });

  it("has three branches for every start, whatever the cards were", () => {
    for (const a of ELEMENTS) {
      for (const held of [a, ...ELEMENTS.map((b) => a + b)]) {
        const cards = advise(held, [null, null, null], crowd);
        assert.strictEqual(new Set(cards).size, 3);
        for (const mix of cards) { assert.ok(mix.length > held.length && missing(mix, held) !== null); }
      }
    }
  });

  it("shows one grand spell while there's one to cast, and those the queue can become", () => {
    const grands = (cards: (string | null)[]) => cards.filter((mix) => mix && grandOf(mix));
    const start = advise("", [null, null, null], crowd, "cloud");
    assert.deepStrictEqual(grands(start), [GRANDS.cloud.mix]);
    assert.strictEqual(new Set(start).size, 3);
    assert.deepStrictEqual(advise("i", start, crowd, "hail").filter((mix) => mix === GRANDS.cloud.mix).length, 1);
    assert.ok(grands(advise("dd", [null, null, null], crowd, "hail")).includes(GRANDS.abyss.mix));
    assert.deepStrictEqual(grands(advise("ss", [null, null, null], crowd, "hail")), []);
  });

  it("gives every element a key of its own, away from the walking keys", () => {
    const keys = ELEMENTS.map((element) => ELEMENT_RULES[element].key);
    assert.strictEqual(new Set(keys).size, ELEMENTS.length);
    assert.ok(!keys.some((key) => "WASD".includes(key)));
  });
});
