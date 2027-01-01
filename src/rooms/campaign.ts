import { BIOMES, CAMPS, layoutOf } from "../shared/biomes.js";
import { ARCHMAGE_HP_EACH, BURSTS, CAULDRON_HP, CAULDRON_R, ISLAND_R, STAR_RADIUS, STAR_SECONDS, WIZARD_R, type BurstKind } from "../shared/constants.js";
import { onLand } from "../shared/movement.js";
import { PROPS } from "../shared/scenery.js";
import { ELEMENTS, ICE_RADIUS, POUCH, RADIUS, SELF_RADIUS, STEAM_RADIUS, fromCaster, place, solve, type Element, type Placed } from "../shared/spells.js";
import { loadPlayer, savePlayer } from "../storage.js";
import type { Beast, MyRoom, Saved, ThreatEvent } from "./MyRoom.js";
import { Orb } from "./schema/MyRoomState.js";

/** Somebody picked up a loose element. */
export interface FoundEvent { by: string; element: Element; x: number; y: number; }

/** Seconds from the last guard to the wizard, and from the wizard to the next land. */
const ENTRANCE = 2.5;
const TRAVEL = 10;
const ORB_SECONDS = 45;
const ORB_RADIUS = 0.9;
/** How often a beaten monster lets go of an element, and how often that's the land's own. */
const DROPS = 0.55;
const LOCAL = 0.6;
/** Guards notice wizards from here. Once they have, they don't let go so easily. */
const NOTICE = 7.5;
const CHASE = 20;
/** The cauldron warms whoever is within this distance: health, twice a second. */
const WARMTH = 4;
const WARMS = 5;
/** Experience for a land. */
const WON = 120;
/** Seconds between two jumps of a wizard through nowhere. */
const BLINKS = 8;

/** Ten lands, one after the other: beat the guards, then the wizard, and everyone has the land's element for good. */
export function createCampaign(room: MyRoom) {
  const { state } = room;
  /** The lands of this journey that are behind us. */
  let done = "";
  /** Everyone here has beaten everything before, so they go through all of it again. */
  let veterans = false;
  let boss: Beast | null = null;
  let bossAt = Infinity;
  let turn = 0;
  let aimed: Placed | null = null;
  let leaves = 0;
  let nextWeather = 0;
  let nextWarmth = 0;
  let ids = 0;
  const orbEnds = new Map<string, number>();

  const wizards = () => [...room.wizards.values()];
  const standing = () => wizards().filter(({ player }) => player.alive);
  const any = <T>(from: readonly T[]) => from[Math.floor(Math.random() * from.length)];
  const lack = (element: Element) => wizards().some(({ player }) => !player.known.includes(element));
  const ahead = () => ELEMENTS.filter((element) => !done.includes(element) && (veterans || wizards().some(({ mastered }) => !mastered.includes(element))));
  /** First the lands whose element somebody can't cast yet. */
  const upcoming = (): Element | "" => {
    const left = ahead();
    return left.find(lack) ?? left[0] ?? "";
  };

  function drop(element: Element, x: number, y: number) {
    const inland = onLand(x, y) ? 1 : (ISLAND_R - 1) / Math.hypot(x, y);
    const id = `o${++ids}`;
    state.orbs.set(id, new Orb({ element, x: x * inland, y: y * inland }));
    orbEnds.set(id, room.time + ORB_SECONDS);
  }
  /** Loose elements are only of use to those who can't cast them already. */
  function loot(count: number, x: number, y: number, spread: number) {
    const wanted = ELEMENTS.filter(lack);
    if (wanted.length === 0) { return false; }
    const around = Math.random() * 6;
    for (let i = 0; i < count; i++) {
      const angle = around + (i / count) * Math.PI * 2;
      const [ox, oy] = [x + Math.cos(angle) * spread, y + Math.sin(angle) * spread];
      const own = state.biome as Element;
      drop(wanted.includes(own) && Math.random() < LOCAL ? own : any(wanted), onLand(ox, oy) ? ox : x, onLand(ox, oy) ? oy : y);
    }
    return true;
  }

  function guard(kind: Beast["kind"], x: number, y: number) {
    const beast = room.addBeast(kind, x, y);
    beast.home = { x, y };
    return beast;
  }

  function enter(element: Element) {
    room.clearWorld();
    state.orbs.clear();
    orbEnds.clear();
    boss = aimed = null;
    bossAt = Infinity;
    turn = 0;
    state.biome = element;
    state.next = "";
    state.wave = veterans ? done.length + 1 : ELEMENTS.length - ahead().length + 1;
    state.cauldron = CAULDRON_HP;
    state.countdown = 0;
    for (const [kind, x, y, angle] of layoutOf(element)) { room.addProp(kind, x, y, angle); }
    const { guards } = BIOMES[element];
    // later lands are guarded better
    const each = 3 + Math.floor(state.wave / 4);
    const count = Math.round(each * (0.4 + 0.6 * Math.max(1, room.wizards.size)));
    for (const camp of CAMPS) {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        guard(guards[i % guards.length], camp.x + Math.cos(angle) * 2, camp.y + Math.sin(angle) * 2);
      }
    }
    for (const { player } of wizards()) { room.revive(player); }
    state.left = room.beasts.size;
    nextWeather = room.time + 6;
    state.phase = "wave";
  }

  function summonBoss() {
    boss = guard("archmage", 0, -8);
    const extra = ARCHMAGE_HP_EACH * Math.max(0, room.wizards.size - 1) + 40 * state.wave;
    boss.state.full += extra;
    boss.state.hp += extra;
    boss.rests = room.time + 1.5;
    boss.nextLeap = room.time + BLINKS;
  }

  /** What the land does by itself, near somebody. */
  function weather() {
    const near = any(standing());
    if (!near) { return; }
    const angle = Math.random() * Math.PI * 2;
    const far = Math.random() * 5;
    const [x, y] = [near.player.x + Math.cos(angle) * far, near.player.y + Math.sin(angle) * far];
    if (!onLand(x, y, room.solids) || Math.hypot(x, y) < CAULDRON_R + 3) { return; }
    const strike = (kind: BurstKind, look: ThreatEvent["kind"], seconds: number, from?: { x: number; y: number }) => {
      room.blasts.push({ kind, x, y, by: null, at: room.time + seconds });
      room.broadcast("threat", { kind: look, by: "", from, x, y, r: BURSTS[kind].radius, seconds } satisfies ThreatEvent);
    };
    const does = BIOMES[state.biome as Element].weather;
    if (does === "meteors") { strike("meteor", "meteor", 1.1); }
    if (does === "geysers") { strike("whirl", "circle", 1.2); }
    if (does === "thunder") { strike("thunder", "circle", 1.1); }
    if (does === "souls") { strike("souls", "circle", 1.2); }
    if (does === "catapults") {
      const side = Math.random() * Math.PI * 2;
      strike("rubble", "lava", 1.4, { x: Math.cos(side) * ISLAND_R, y: Math.sin(side) * ISLAND_R });
    }
    if (does === "ice") { room.addZone("ice", x, y, 10, ICE_RADIUS); }
    if (does === "gardens") { room.addZone("garden", x, y, 5, BURSTS.garden.radius); }
    if (does === "fog") { room.addZone("steam", x, y, 6, STEAM_RADIUS); }
    if (does === "holes") { room.addHole(x, y, 8, null); }
    if (does === "boulders" && !crowded(x, y, PROPS.boulder.r + WIZARD_R)) { room.addProp("boulder", x, y, angle, 20); }
  }
  const crowded = (x: number, y: number, r: number) =>
    room.solids.some((solid) => Math.hypot(solid.x - x, solid.y - y) < solid.r + r) || wizards().some(({ player }) => Math.hypot(player.x - x, player.y - y) < r + WIZARD_R);

  /** He's somewhere else all of a sudden, close to one of us. */
  function blink(beast: Beast) {
    const near = any(standing());
    if (!near) { return; }
    for (let tries = 0; tries < 12; tries++) {
      const angle = Math.random() * Math.PI * 2;
      const [x, y] = [near.player.x + Math.cos(angle) * 5.5, near.player.y + Math.sin(angle) * 5.5];
      if (!onLand(x, y, room.solids) || Math.hypot(x, y) > ISLAND_R - 2 || Math.hypot(x, y) < CAULDRON_R + 1.5 || crowded(x, y, 0.9)) { continue; }
      Object.assign(beast.body, { x, y, vx: 0, vy: 0, kx: 0, ky: 0 });
      return;
    }
  }

  /** The land is won: everyone here has its element from now on. */
  function win() {
    const element = state.biome as Element;
    done += element;
    for (const wizard of wizards()) {
      // from the database, because they may be playing somewhere else too
      const saved = loadPlayer<Saved>(wizard.account);
      const mastered = saved?.mastered ?? "";
      wizard.mastered = mastered.includes(element) ? mastered : mastered + element;
      savePlayer(wizard.account, { ...saved, mastered: wizard.mastered } satisfies Saved);
      if (!wizard.player.known.includes(element)) { wizard.player.known += element; }
      wizard.player.pouch = [...wizard.player.pouch].filter((each) => each !== element).join("");
    }
    room.reward(WON);
    state.phase = "break";
    state.next = upcoming();
    leaves = room.time + TRAVEL;
    state.countdown = TRAVEL;
  }

  return {
    /** A new journey, or another try at the land that beat us. */
    start() {
      if (state.phase !== "lost") { done = ""; }
      veterans = room.wizards.size > 0 && wizards().every(({ mastered }) => ELEMENTS.every((element) => mastered.includes(element)));
      for (const { player } of wizards()) { player.pouch = ""; }
      const first = upcoming();
      if (first) { enter(first); }
    },
    step() {
      const { time } = room;
      for (const [id, orb] of [...state.orbs]) {
        const finder = [...room.wizards].find(([, { player }]) => player.alive && !player.known.includes(orb.element) && player.pouch.length < POUCH && Math.hypot(player.x - orb.x, player.y - orb.y) < ORB_RADIUS);
        if (finder) {
          finder[1].player.pouch += orb.element;
          room.broadcast("found", { by: finder[0], element: orb.element, x: orb.x, y: orb.y } satisfies FoundEvent);
        }
        if (finder || time >= orbEnds.get(id)) {
          state.orbs.delete(id);
          orbEnds.delete(id);
        }
      }
      for (const { id, x, y, r } of [...room.solids]) {
        if (state.props.get(id)?.kind !== "chest") { continue; }
        const [opener] = [...room.wizards].find(([, { player }]) => player.alive && Math.hypot(player.x - x, player.y - y) < r + WIZARD_R + 0.15) ?? [];
        if (opener) { room.hurtProp(id, 999, 0, opener); }
      }
      if (time >= nextWarmth) {
        nextWarmth = time + 0.5;
        if (!boss) { for (const { player } of standing()) { if (Math.hypot(player.x, player.y) < WARMTH) { player.hp = Math.min(player.maxHp, player.hp + WARMS); } } }
      }
      if (state.phase === "break") {
        state.countdown = Math.max(0, Math.ceil(leaves - time));
        if (time < leaves) { return; }
        const next = upcoming(); // somebody may have come or gone
        if (next) { enter(next); } else { room.finish("won"); }
        return;
      }
      state.left = room.beasts.size;
      if (time >= nextWeather) {
        nextWeather = time + (boss ? 7 : 4);
        weather();
      }
      if (boss || room.beasts.size > 0) { return; }
      if (bossAt === Infinity) { bossAt = time + ENTRANCE; }
      if (time >= bossAt) { summonBoss(); }
    },
    opened(x: number, y: number) {
      room.dropLoot(x, y);
      if (!loot(4 + room.wizards.size, x, y, 1.5)) { room.addZone("star", x, y, STAR_SECONDS, STAR_RADIUS); }
    },
    /** Every time somebody is knocked out, some of the brew goes to bring them back. */
    spill() {
      if (state.phase === "wave") { room.hurtCauldron(null, Math.round(120 / (1 + room.wizards.size))); }
    },
    beaten(beast: Beast) {
      if (state.phase !== "wave") { return; }
      if (beast !== boss) {
        if (Math.random() < DROPS) { loot(1, beast.body.x, beast.body.y, 0); }
        return;
      }
      boss = aimed = null;
      win();
      loot(6, beast.body.x, beast.body.y, 1.6);
    },
    /** How far a guard sees, and how close a wizard wants to be for the spell that's next. */
    sight: (beast: Beast) => (beast === boss ? 60 : beast.angry || beast.state.hp < beast.state.full ? CHASE : NOTICE),
    reach() {
      const { shape } = solve(spell().mix);
      return shape === "scythe" ? 2.4 : shape === "cone" ? 3.2 : 6.5;
    },
    /** Blinks and calls for help. Nothing holds him for long. */
    stepBoss(beast: Beast) {
      const { body } = beast;
      if (body.frozen > 0 || body.dizzy > 0) {
        if (room.time > beast.stunned + 6) { beast.stunned = room.time; }
        if (room.time > beast.stunned + 1.5) { body.frozen = body.dizzy = 0; }
      }
      if (beast.calls < 2 && beast.state.hp < (beast.state.full * (2 - beast.calls)) / 3) {
        beast.calls++;
        room.broadcast("roar", beast.id);
        const { guards } = BIOMES[state.biome as Element];
        const count = 2 + room.wizards.size;
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2;
          const [x, y] = [body.x + Math.cos(angle) * 2.5, body.y + Math.sin(angle) * 2.5];
          if (onLand(x, y, room.solids)) { guard(guards[i % guards.length], x, y).angry = true; }
        }
        beast.nextLeap = room.time;
      }
      if (room.time >= beast.nextLeap && !aimed && body.frozen === 0) {
        beast.nextLeap = room.time + BLINKS;
        blink(beast);
      }
    },
    /** He raises his staff: everyone sees where it's going to be. */
    aim(beast: Beast, at: { x: number; y: number }, seconds: number) {
      const { mix, self = false } = spell();
      const { shape, size } = solve(mix);
      aimed = place(shape, self, beast.body.x, beast.body.y, at.x, at.y, 0, size);
      const outward = !self && fromCaster(shape);
      const r = self ? SELF_RADIUS : outward ? 0 : RADIUS[shape as keyof typeof RADIUS] * size;
      room.broadcast("threat", { kind: "spell", by: beast.id, x: aimed.cx, y: aimed.cy, r, seconds, placed: aimed } satisfies ThreatEvent);
    },
    interrupted() { aimed = null; },
    strike(beast: Beast) {
      const { mix } = spell();
      turn++;
      const placed = aimed;
      aimed = null;
      if (placed) { room.apply(beast.id, mix, placed); }
    },
    /** Nobody gets rid of him by pushing: he comes back, wet and angry. */
    fell(beast: Beast) {
      Object.assign(beast.body, { x: 0, y: -8, vx: 0, vy: 0, kx: 0, ky: 0 });
      room.hurtBeast(beast, 60, beast.by);
    },
  };
  function spell() {
    const { spells } = BIOMES[state.biome as Element].boss;
    return spells[turn % spells.length];
  }
}
export type Campaign = ReturnType<typeof createCampaign>;
