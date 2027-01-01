import { CAULDRON_R, DOCK_END, DOCK_HALF, ICE_PUSH_DECAY, ISLAND_R, PUSH_DECAY, WIZARD_R, WIZARD_SPEED } from "./constants.js";
import type { Solid } from "./scenery.js";

/** Structural types on purpose: the same step runs on a server Schema instance and on the client's predicted copy. */
export interface Body {
  x: number; y: number;
  /** Its own movement. */
  vx: number; vy: number;
  /** What spells pushed it with. It fades by itself. */
  kx: number; ky: number;
  /** Seconds left. */
  slow: number; frozen: number; dizzy: number;
  /** Standing on an ice rink, which the server decides. */
  ice: boolean;
}
/** `speed` is how much faster they walk than an ordinary wizard, which is 1. */
export interface WizardBody extends Body { alive: boolean; speed: number; }
export interface MoveInputLike { moveX: number; moveY: number; }

const clamp = (value: number, min: number, max: number) => (value < min ? min : value > max ? max : value);

/** `solids` are for their holes. */
export function onLand(x: number, y: number, solids: readonly Solid[] = []): boolean {
  for (const solid of solids) { if (solid.hole && Math.hypot(solid.x - x, solid.y - y) < solid.r) { return false; } }
  if (x * x + y * y <= ISLAND_R * ISLAND_R) { return true; }
  return (Math.abs(x) <= DOCK_HALF && Math.abs(y) <= DOCK_END) || (Math.abs(y) <= DOCK_HALF && Math.abs(x) <= DOCK_END);
}

/** Below this speed a push can't carry a body over the edge. */
const TUMBLE = 2;

/** Whether nothing holds a body back at the edge: spells and ice send it over, walking doesn't. */
const tumbling = (body: Body) => body.ice || Math.hypot(body.kx, body.ky) > TUMBLE;

function stayOnLand(body: Body) {
  if (onLand(body.x, body.y)) { return; }
  const alongX = Math.abs(body.x) > Math.abs(body.y);
  const across = alongX ? body.y : body.x;
  const along = alongX ? body.x : body.y;
  const side = clamp(across, -DOCK_HALF, DOCK_HALF);
  // still beside or at the end of a dock: slide along its edge. Otherwise slide along the shore.
  if (Math.abs(across) < DOCK_HALF + 0.5 && Math.hypot(side, along) > ISLAND_R) {
    const end = clamp(along, -DOCK_END, DOCK_END);
    body.x = alongX ? end : side;
    body.y = alongX ? side : end;
    return;
  }
  const scale = (ISLAND_R - 1e-6) / Math.hypot(body.x, body.y);
  body.x *= scale;
  body.y *= scale;
}

function pushOut(body: Body, x: number, y: number, distance: number) {
  const dx = body.x - x;
  const dy = body.y - y;
  const d = Math.hypot(dx, dy);
  if (d >= distance) { return; }
  if (d < 1e-6) { body.y = y + distance; return; }
  body.x = x + (dx / d) * distance;
  body.y = y + (dy / d) * distance;
}

/** One step of anything that walks. `dirX` and `dirY` are at most a unit long. */
export function moveBody(body: Body, dirX: number, dirY: number, speed: number, radius: number, dt: number, solids: readonly Solid[]) {
  const top = body.frozen > 0 ? 0 : body.slow > 0 ? speed / 2 : speed;
  const grip = Math.min(1, (body.ice ? 1.6 : 16) * dt);
  body.vx += (dirX * top - body.vx) * grip;
  body.vy += (dirY * top - body.vy) * grip;

  const free = tumbling(body);
  body.x += (body.vx + body.kx) * dt;
  body.y += (body.vy + body.ky) * dt;
  const fade = 1 - (body.ice ? ICE_PUSH_DECAY : PUSH_DECAY) * dt;
  body.kx = Math.abs(body.kx) < 0.05 ? 0 : body.kx * fade;
  body.ky = Math.abs(body.ky) < 0.05 ? 0 : body.ky * fade;

  pushOut(body, 0, 0, CAULDRON_R + radius);
  for (const solid of solids) { if (!solid.hole || !free) { pushOut(body, solid.x, solid.y, solid.r + radius); } }
  if (!free) { stayOnLand(body); }

  body.slow = Math.max(0, body.slow - dt);
  body.frozen = Math.max(0, body.frozen - dt);
  body.dizzy = Math.max(0, body.dizzy - dt);
}

/** Pushes a body `distance` meters along a unit direction, if nothing stops it. */
export function shove(body: Body, dirX: number, dirY: number, distance: number) {
  body.kx += dirX * distance * PUSH_DECAY;
  body.ky += dirY * distance * PUSH_DECAY;
}

/**
 * The movement step of a wizard, run identically by the server (once per received input) and by the client
 * reconciler (predict, then replay on rollback). Pure function of (state, input, dt, solids), or prediction drifts.
 */
export function stepWizard(wizard: WizardBody, input: MoveInputLike, dt: number, solids: readonly Solid[]): void {
  if (!wizard.alive) { return; }
  // confused wizards walk backwards
  const scale = (input.moveX !== 0 && input.moveY !== 0 ? Math.SQRT1_2 : 1) * (wizard.dizzy > 0 ? -1 : 1);
  moveBody(wizard, input.moveX * scale, input.moveY * scale, WIZARD_SPEED * wizard.speed, WIZARD_R, dt, solids);
}
