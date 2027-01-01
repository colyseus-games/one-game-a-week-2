import assert from "node:assert";
import { edgeLayout, pickInsets } from "../src/client/layout.js";

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };
const UNKNOWN = ["", "", "", ""];

describe("HUD layout", () => {
  it("keeps clear of what Discord covers, on both ways of holding a phone", () => {
    for (const [width, height, safe] of [
      [859, 397, { top: 0, right: 59, bottom: 21, left: 59 }],
      [859, 397, { ...NONE, right: 59 }],
      [397, 859, { ...NONE, top: 59, bottom: 34 }],
    ] as const) {
      const { ui, left, top, w, h } = edgeLayout(width, height, true, safe);
      assert.deepStrictEqual([left, top], [safe.left, safe.top]);
      assert.ok(Math.abs(left + w * ui - (width - safe.right)) < 0.001);
      assert.ok(Math.abs(top + h * ui - (height - safe.bottom)) < 0.001);
    }
  });

  it("keeps the queue at the bottom on small phones held sideways", () => {
    const { w, h, mixY } = edgeLayout(640, 360, true, { ...NONE, right: 64 });
    assert.strictEqual(mixY, h - 63);
    assert.ok(w > 754);
  });

  it("takes the first insets that are known, zeros included", () => {
    assert.deepStrictEqual(pickInsets([UNKNOWN, ["0px", " 59px", "21px", "59px"]], { sideways: true }), { top: 0, right: 64, bottom: 21, left: 59 });
    assert.deepStrictEqual(pickInsets([["0px", "0px", "0px", "0px"], ["59px", "0px", "34px", "0px"]], { sideways: false }), NONE);
  });

  it("ignores insets from before the phone turned", () => {
    const upright = ["47px", "0px", "34px", "0px"];
    const sideways = ["0px", "47px", "21px", "47px"];
    assert.deepStrictEqual(pickInsets([upright], { sideways: true }), { ...NONE, right: 64 });
    assert.deepStrictEqual(pickInsets([upright, sideways], { sideways: true }), { top: 0, right: 64, bottom: 21, left: 47 });
    assert.deepStrictEqual(pickInsets([sideways], { sideways: false }), { ...NONE, top: 48 });
    assert.deepStrictEqual(pickInsets([upright], { sideways: false }), { top: 47, right: 0, bottom: 34, left: 0 });
  });

  it("always leaves room for Discord's own buttons on phones held sideways", () => {
    for (const source of [["0px", "0px", "0px", "0px"], ["0px", "0px", "0px", "47px"]]) {
      assert.strictEqual(pickInsets([source], { sideways: true }).right, 64);
    }
  });

  it("guesses on phones in Discord until it says, and nowhere else", () => {
    assert.strictEqual(pickInsets([UNKNOWN], { sideways: true }).right, 64);
    assert.strictEqual(pickInsets([UNKNOWN], { sideways: false }).top, 48);
    assert.deepStrictEqual(pickInsets([UNKNOWN], null), NONE);
  });
});
