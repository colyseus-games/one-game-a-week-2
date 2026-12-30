/** Pixels at each side of the screen that something else covers. */
export interface Insets { top: number; right: number; bottom: number; left: number; }
export const SIDES = ["top", "right", "bottom", "left"] as const;

/** Narrower than this in the HUD's units, the thumb controls leave no room between them. */
const SIDEWAYS_W = 755;

/**
 * The insets from the first source that has any: each is four CSS lengths in the order of SIDES, empty when unknown.
 * Discord's phone app can stay silent until the phone turns, so `guess` stands in for what it usually covers.
 */
export function pickInsets(sources: string[][], guess: { sideways: boolean } | null): Insets {
  const known = sources.find((source) => source.some((length) => length.trim() !== ""));
  const [top, right, bottom, left] = known ? known.map((length) => Math.max(0, parseFloat(length) || 0))
    : guess ? (guess.sideways ? [0, 64, 0, 0] : [48, 0, 0, 0])
    : [0, 0, 0, 0];
  return { top, right, bottom, left };
}

/** How the HUD is scaled, where it starts on the screen, its size in its own units, and where the middle of the mix goes. */
export function edgeLayout(width: number, height: number, touch: boolean, safe: Insets) {
  let ui = touch
    ? Math.max(0.75, Math.min(1.4, Math.min(width, height) / 430))
    : Math.max(0.6, Math.min(1.25, Math.min(width / 1280, height / 720)));
  const safeW = width - safe.left - safe.right;
  const safeH = height - safe.top - safe.bottom;
  // held upright, the queue goes above the thumb controls
  const lift = touch && width / ui < SIDEWAYS_W ? 262 : 0;
  if (touch && !lift) { ui = Math.min(ui, safeW / SIDEWAYS_W); }
  const h = safeH / ui;
  return { ui, left: safe.left, top: safe.top, w: safeW / ui, h, mixY: h - 63 - lift };
}
