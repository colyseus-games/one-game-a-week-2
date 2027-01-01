/** Pixels at each side of the screen that something else covers. */
export interface Insets { top: number; right: number; bottom: number; left: number; }
export const SIDES = ["top", "right", "bottom", "left"] as const;

/** Narrower than this in the HUD's units, the thumb controls leave no room between them. */
const SIDEWAYS_W = 755;

/** How wide the bar with Discord's own buttons is, at the right of a phone held sideways. Its insets can leave it out. */
const DISCORD_BAR = 64;

/**
 * The insets from the first source that has any: each is four CSS lengths in the order of SIDES, empty when unknown.
 * `phone` is how a phone is held, or null on anything else. Discord's phone app can stay silent until the phone turns,
 * and can keep the insets from before it turned, so then what it usually covers stands in.
 */
export function pickInsets(sources: string[][], phone: { sideways: boolean } | null): Insets {
  const [top, right, bottom, left] = sources
    .filter((source) => source.some((length) => length.trim() !== ""))
    .map((source) => source.map((length) => Math.max(0, parseFloat(length) || 0)))
    // the notch is at the top of a phone held upright, and at a side of one held sideways
    .find(([top, right, , left]) => !phone || (phone.sideways ? top <= Math.max(left, right) : top >= Math.max(left, right)))
    ?? (phone && !phone.sideways ? [48, 0, 0, 0] : [0, 0, 0, 0]);
  return { top, right: phone?.sideways ? Math.max(right, DISCORD_BAR) : right, bottom, left };
}

/** How the HUD is scaled, where it starts on the screen, its size in its own units, and where the middle of the mix goes. */
export function edgeLayout(width: number, height: number, touch: boolean, safe: Insets) {
  let ui = touch
    ? Math.max(0.75, Math.min(1.4, Math.min(width, height) / 430))
    : Math.max(0.6, Math.min(1.25, Math.min(width / 1280, height / 720)));
  const safeW = width - safe.left - safe.right;
  const safeH = height - safe.top - safe.bottom;
  // held upright, the queue goes above the thumb controls
  const lift = touch && width / ui < SIDEWAYS_W ? 300 : 0;
  if (touch && !lift) { ui = Math.min(ui, safeW / SIDEWAYS_W); }
  const h = safeH / ui;
  return { ui, left: safe.left, top: safe.top, w: safeW / ui, h, mixY: h - 63 - lift };
}
