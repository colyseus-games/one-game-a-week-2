import assert from "assert";
import { ELEMENTS, nameOf, place, solve, touches } from "../src/shared/spells.js";

const mixes = ELEMENTS.flatMap((a, i) => [a, ...ELEMENTS.slice(i).flatMap((b, j) => [a + b, ...ELEMENTS.slice(i + j).map((c) => a + b + c)])]);

describe("mixing", () => {
  it("has 34 mixes, and the order never matters", () => {
    assert.strictEqual(new Set(mixes).size, 34);
    for (const mix of mixes) {
      assert.deepStrictEqual(solve(mix), solve([...mix].reverse().join("")));
      assert.ok(nameOf(mix));
    }
  });

  it("takes its shape from the most common element, and its effects from every copy", () => {
    assert.deepStrictEqual(["f", "ffw", "wwi", "iil", "ll", "fw", "wil"].map((mix) => solve(mix).shape), ["ball", "ball", "jet", "cone", "ring", "blast", "blast"]);
    const spell = solve("ffl");
    assert.deepStrictEqual([spell.damage, spell.heal, spell.push], [30, 15, 0]);
    assert.deepStrictEqual([solve("ii").slow, solve("iii").slow, solve("iii").freeze], [2, 0, 2]);
  });

  it("knows the four specials", () => {
    const specials = (mix: string) => (["steam", "shatter", "ice", "oops"] as const).filter((special) => solve(mix)[special]);
    assert.deepStrictEqual(specials("fw"), ["steam"]);
    assert.deepStrictEqual(specials("ffi"), ["shatter"]);
    assert.deepStrictEqual(specials("wi"), ["ice"]);
    assert.deepStrictEqual(specials("lwf"), ["oops"]);
    assert.deepStrictEqual(specials("fwi"), ["steam", "shatter", "ice"]);
    assert.deepStrictEqual(specials("ffl"), []);
  });

  it("reaches as far as the design says", () => {
    const jet = place("jet", false, 0, 0, 5, 0, 0);
    assert.ok(touches(jet, 7.9, 0.7, 0) && !touches(jet, 8.1, 0, 0) && !touches(jet, 4, 0.8, 0) && !touches(jet, -1, 0, 0));
    const cone = place("cone", false, 0, 0, 0, 3, 0);
    assert.ok(touches(cone, 0, 4.9, 0) && touches(cone, 2, 3.9, 0) && !touches(cone, 3, 3, 0) && !touches(cone, 0, 5.1, 0));
    const far = place("blast", false, 0, 0, 40, 0, 0);
    assert.strictEqual(far.cx, 10);
    assert.ok(touches(far, 12.9, 0, 0) && !touches(far, 13.1, 0, 0));
    const self = place("jet", true, 2, 2, 9, 2, 0);
    assert.ok(touches(self, 3.4, 2, 0) && !touches(self, 3.6, 2, 0));
  });
});
