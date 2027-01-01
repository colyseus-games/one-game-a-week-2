import { Container, Graphics, type Application } from "pixi.js";
import { AIM_RANGE, COOLDOWN, ELEMENTS, ELEMENT_RULES, MAX_MIX } from "../shared/spells.js";
import { device } from "./device.js";
import { CLEAR_X, CREAM, label, sign } from "./hud.js";
import { edgeLayout } from "./layout.js";
import { INK } from "./models.js";
import { safeArea } from "./safearea.js";

const STICK_R = 58;
const CAST_R = 48;
const BUTTON_R = 28;
/** Dragging the cast button this far aims as far as spells go. */
const DRAG = 80;
/** Anything shorter is a tap. */
const DEAD = 14;

export interface Offset { x: number; z: number; }
interface Actions {
  element(element: string): void;
  clear(): void;
  /** Where to, from the wizard, or null to let the game aim. */
  cast(offset: Offset | null): void;
  castOnSelf(): void;
  /** Whether that opened or closed the book of grand spells. */
  book(x: number, y: number): boolean;
}

/** One finger that went down on the walking stick or the cast button, in the HUD's units. */
interface Finger { id: number; fromX: number; fromY: number; x: number; y: number; dragged: boolean; }

/** Thumb controls: a stick on the left, and a cast button to tap or drag among the elements on the right. */
export function createTouch(app: Application, actions: Actions) {
  const root = new Container();
  const g = new Graphics();
  const castLabel = label(22, 0xffffff, "Cast");
  const selfLabel = label(17, 0xffffff, "Self");
  root.addChild(g, castLabel, selfLabel);
  app.stage.addChild(root);

  let walk: Finger | null = null;
  let aim: Finger | null = null;
  let playing = false;
  let able = false;
  /** What this player can mix: for good, and what's in their pouch. */
  let known = "";
  let pouch = "";
  const counts = new Map(ELEMENTS.map((element) => [element as string, label(16, 0xffc933)]));
  root.addChild(...counts.values());

  function layout() {
    const edge = edgeLayout(app.screen.width, app.screen.height, device.touch, safeArea);
    const cast = { x: edge.w - 70, y: edge.h - 78 };
    // the first elements, then self, in two arcs a thumb can follow: five outside, and three inside
    const first = ELEMENTS.filter((element) => !ELEMENT_RULES[element].waves);
    const arc = [...first, "self", ...ELEMENTS.filter((element) => ELEMENT_RULES[element].waves)].map((what, i) => {
      // and what's unlocked later around those
      const [angle, far] = i < 5 ? [174 + i * 25.5, 157] : i < 8 ? [180 + (i - 5) * 45, 93] : [222 + (i - 8) * 21, 221];
      const turn = (angle * Math.PI) / 180;
      return { what, x: cast.x + Math.cos(turn) * far, y: cast.y + Math.sin(turn) * far };
    }).filter(({ what }) => what === "self" || known.includes(what) || pouch.includes(what));
    return { ...edge, cast, arc, stick: { x: 96, y: edge.h - 96 }, clear: { x: edge.w / 2 + CLEAR_X, y: edge.mixY } };
  }

  const offsetOf = (finger: Finger): Offset | null => {
    const dx = finger.x - finger.fromX;
    const dy = finger.y - finger.fromY;
    const length = Math.hypot(dx, dy);
    if (length < DEAD) { return null; }
    const reach = (Math.min(1, length / DRAG) * AIM_RANGE) / length;
    return { x: dx * reach, z: dy * reach };
  };

  app.canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType !== "touch" || actions.book(e.clientX, e.clientY) || !playing) { return; }
    const spots = layout();
    const x = (e.clientX - spots.left) / spots.ui;
    const y = (e.clientY - spots.top) / spots.ui;
    const finger = { id: e.pointerId, fromX: x, fromY: y, x, y, dragged: false };
    const near = (spot: { x: number; y: number }, r: number) => Math.hypot(x - spot.x, y - spot.y) <= r;
    if (near(spots.clear, 26)) { if (able) { actions.clear(); } return; }
    if (near(spots.cast, CAST_R + 12)) { if (able && !aim) { aim = finger; } return; }
    const button = spots.arc.find((spot) => near(spot, BUTTON_R + 3));
    if (button) {
      if (!able) { return; }
      if (button.what === "self") { actions.castOnSelf(); } else { actions.element(button.what); }
      return;
    }
    if (x < spots.w * 0.45 && !walk) { walk = finger; }
  });
  addEventListener("pointermove", (e) => {
    const { ui, left, top } = layout();
    for (const finger of [walk, aim]) {
      if (finger?.id !== e.pointerId) { continue; }
      finger.x = (e.clientX - left) / ui;
      finger.y = (e.clientY - top) / ui;
      finger.dragged ||= offsetOf(finger) !== null;
    }
  });
  addEventListener("pointerup", (e) => {
    if (walk?.id === e.pointerId) { walk = null; }
    if (aim?.id !== e.pointerId) { return; }
    const finger = aim;
    aim = null;
    const offset = offsetOf(finger);
    // dragging back to the middle calls it off
    if (able && (offset || !finger.dragged)) { actions.cast(offset); }
  });
  addEventListener("pointercancel", (e) => {
    if (walk?.id === e.pointerId) { walk = null; }
    if (aim?.id === e.pointerId) { aim = null; }
  });
  const letGo = () => { walk = null; aim = null; };
  addEventListener("blur", letGo);
  addEventListener("resize", letGo);

  return {
    /** The way the stick points, in the same eight directions as the keys. */
    move(): { x: -1 | 0 | 1; y: -1 | 0 | 1 } {
      const offset = walk && offsetOf(walk);
      if (!offset) { return { x: 0, y: 0 }; }
      const length = Math.hypot(offset.x, offset.z);
      const toAxis = (n: number) => (Math.abs(n) < Math.sin(Math.PI / 8) ? 0 : n < 0 ? -1 : 1);
      return { x: toAxis(offset.x / length), y: toAxis(offset.z / length) };
    },
    /** Where the cast button is being dragged, or null if it isn't. */
    aim: () => aim && offsetOf(aim),
    update(isPlaying: boolean, canAct: boolean, mix: string, cooldown: number, knows: string, loose: string) {
      known = knows;
      pouch = loose;
      playing = isPlaying;
      able = canAct;
      if (!playing) { letGo(); }
      if (!able) { aim = null; }
      root.visible = playing && device.touch;
      if (!root.visible) { return; }
      const { ui, left, top, cast, arc, stick, clear } = layout();
      root.scale.set(ui);
      root.position.set(left, top);
      g.clear();

      const base = walk ? { x: walk.fromX, y: walk.fromY } : stick;
      g.circle(base.x, base.y, STICK_R).fill({ color: INK, alpha: 0.35 }).stroke({ color: CREAM, width: 3, alpha: 0.7 });
      const knob = (finger: Finger | null, x: number, y: number, limit: number) => {
        const dx = finger ? finger.x - finger.fromX : 0;
        const dy = finger ? finger.y - finger.fromY : 0;
        const share = Math.min(1, limit / Math.max(1, Math.hypot(dx, dy)));
        return [x + dx * share, y + dy * share] as const;
      };
      const [wx, wy] = knob(walk, base.x, base.y, STICK_R - 10);
      g.circle(wx, wy, 26).fill(CREAM).stroke({ color: INK, width: 4 });

      const dim = able ? 1 : 0.45;
      if (aim?.dragged) { g.circle(cast.x, cast.y, CAST_R + 14).fill({ color: INK, alpha: 0.35 }).stroke({ color: CREAM, width: 3, alpha: 0.7 }); }
      const [cx, cy] = knob(aim, cast.x, cast.y, 14);
      g.circle(cx, cy, CAST_R).fill({ color: mix && able ? 0x8e44ec : 0x4d3d70, alpha: mix && able ? 1 : 0.85 }).stroke({ color: INK, width: 5 });
      if (cooldown > 0) {
        const from = -Math.PI / 2;
        const to = from + Math.max(0, 1 - cooldown / COOLDOWN) * Math.PI * 2;
        g.moveTo(cx + Math.cos(from) * (CAST_R - 6), cy + Math.sin(from) * (CAST_R - 6)).arc(cx, cy, CAST_R - 6, from, to).stroke({ color: CREAM, width: 5 });
      }
      castLabel.position.set(cx, cy);
      castLabel.alpha = mix ? dim : 0.6;

      for (const count of counts.values()) { count.visible = false; }
      for (const { what, x, y } of arc) {
        if (what === "self") {
          g.circle(x, y, BUTTON_R).fill({ color: mix && able ? 0xff5fa2 : 0x4d3d70, alpha: mix && able ? 1 : 0.85 }).stroke({ color: INK, width: 4 });
          selfLabel.position.set(x, y);
          selfLabel.alpha = mix ? dim : 0.6;
          continue;
        }
        g.circle(x, y, BUTTON_R).fill({ color: INK, alpha: 0.75 }).stroke({ color: able && mix.length < MAX_MIX ? CREAM : 0x6a5694, width: 3 });
        sign(g, what, x, y, 1.6);
        if (known.includes(what)) { continue; }
        const count = counts.get(what);
        count.visible = true;
        count.text = `${pouch.split(what).length - 1}`;
        count.position.set(x + 19, y + 19);
      }
      if (mix) {
        g.circle(clear.x, clear.y, 15).fill({ color: INK, alpha: 0.85 }).stroke({ color: CREAM, width: 2.5 });
        g.moveTo(clear.x - 5, clear.y - 5).lineTo(clear.x + 5, clear.y + 5).moveTo(clear.x + 5, clear.y - 5).lineTo(clear.x - 5, clear.y + 5)
          .stroke({ color: CREAM, width: 3.5, cap: "round" });
      }
    },
  };
}
