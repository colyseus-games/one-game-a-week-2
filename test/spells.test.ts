import assert from "assert";
import { GRANDS, GRAND_KINDS, grandOf } from "../src/shared/grands.js";
import { ELEMENTS, describe as describeMix, isMix, isUnlocked, nameOf, place, solve, touches } from "../src/shared/spells.js";

const mixes = ELEMENTS.flatMap((a, i) => [a, ...ELEMENTS.slice(i).flatMap((b, j) => [a + b, ...ELEMENTS.slice(i + j).map((c) => a + b + c)])]);

describe("mixing", () => {
  it("makes a spell with its own name for all 285 mixes, and the order never matters", () => {
    assert.strictEqual(new Set(mixes).size, 285);
    assert.strictEqual(new Set(mixes.map(nameOf)).size, 285);
    for (const mix of mixes) {
      assert.deepStrictEqual(solve(mix), solve([...mix].reverse().join("")));
      assert.strictEqual(nameOf(mix), nameOf([...mix].reverse().join("")));
      assert.ok(isMix(mix) && describeMix(mix));
    }
  });

  it("takes its shape from the most common element, and its effects from every copy", () => {
    assert.deepStrictEqual(["f", "ffw", "wwi", "iil", "ll", "fw", "wil"].map((mix) => solve(mix).shape), ["ball", "ball", "jet", "cone", "ring", "blast", "blast"]);
    const spell = solve("ffl");
    assert.deepStrictEqual([spell.damage, spell.heal, spell.push], [30, 15, 0]);
    assert.deepStrictEqual([solve("ii").slow, solve("iii").slow, solve("iii").freeze], [2, 0, 2]);
  });

  it("does the same with shield, death and illusion", () => {
    assert.deepStrictEqual(["s", "ssw", "dd", "vvf", "sdv"].map((mix) => solve(mix).shape), ["dome", "dome", "scythe", "mirage", "blast"]);
    const spell = solve("sdv");
    assert.deepStrictEqual([spell.shield, spell.damage, spell.drain, spell.dizzy, spell.decoy], [15, 10, 10, 1, 2]);
    assert.strictEqual(nameOf("ffw"), "Big Soggy Fireball");
    assert.strictEqual(nameOf("sd"), "Armored Deadly Blast");
  });

  it("gets bigger with every copy of the main element, and leaves something behind", () => {
    assert.deepStrictEqual(["f", "ffw", "fff", "fw"].map((mix) => solve(mix).size), [1, 1.2, 1.4, 1]);
    assert.deepStrictEqual(["f", "ff", "fff", "ll", "wwf"].map((mix) => [solve(mix).flames, solve(mix).garden]), [[0, 0], [2, 0], [3, 0], [0, 2], [0, 0]]);
    const jet = place("jet", false, 0, 0, 5, 0, 0, 1.4);
    assert.ok(touches(jet, 11, 1, 0) && !touches(jet, 11.3, 0, 0));
  });

  it("does the same with storm, earth and void, once they're unlocked", () => {
    assert.deepStrictEqual(["tt", "eef", "o"].map((mix) => solve(mix).shape), ["bolt", "slide", "well"]);
    assert.deepStrictEqual([solve("tt").zaps, solve("tw").zaps, solve("eee").rocks, solve("oo").pull, solve("oo").hole, solve("ef").flames], [2, 2, 3, 5, 4, 3]);
    assert.deepStrictEqual([0, 2, 6, 12].map((waves) => ELEMENTS.filter((element) => isUnlocked(element, waves)).length), [7, 8, 9, 10]);
    assert.ok(!isUnlocked("ffo", 11) && isUnlocked("ffo", 12) && isUnlocked("ffw", 0));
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

  it("has a mix of its own for every grand spell, in any order", () => {
    for (const kind of GRAND_KINDS) {
      assert.ok(isMix(GRANDS[kind].mix));
      assert.strictEqual(grandOf([...GRANDS[kind].mix].reverse().join("")), kind);
    }
    assert.strictEqual(mixes.filter(grandOf).length, GRAND_KINDS.length);
  });

  it("reaches as far as the design says", () => {
    const jet = place("jet", false, 0, 0, 5, 0, 0);
    assert.ok(touches(jet, 7.9, 0.7, 0) && !touches(jet, 8.1, 0, 0) && !touches(jet, 4, 0.8, 0) && !touches(jet, -1, 0, 0));
    const cone = place("cone", false, 0, 0, 0, 3, 0);
    assert.ok(touches(cone, 0, 4.9, 0) && touches(cone, 2, 3.9, 0) && !touches(cone, 3, 3, 0) && !touches(cone, 0, 5.1, 0));
    const scythe = place("scythe", false, 0, 0, 3, 0, 0);
    assert.ok(touches(scythe, 3.9, 0, 0) && touches(scythe, 1, 3, 0) && !touches(scythe, 0, 3, 0) && !touches(scythe, 4.1, 0, 0));
    const dome = place("dome", false, 1, 1, 9, 9, 0);
    assert.deepStrictEqual([dome.cx, dome.cy], [1, 1]);
    const far = place("blast", false, 0, 0, 40, 0, 0);
    assert.strictEqual(far.cx, 10);
    assert.ok(touches(far, 12.9, 0, 0) && !touches(far, 13.1, 0, 0));
    const self = place("jet", true, 2, 2, 9, 2, 0);
    assert.ok(touches(self, 3.4, 2, 0) && !touches(self, 3.6, 2, 0));
  });
});
