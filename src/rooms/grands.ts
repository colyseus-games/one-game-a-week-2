import { BURSTS, ISLAND_R, MONSTERS, WIZARD_R } from "../shared/constants.js";
import { BEAM_HALF, GRANDS, type GrandKind } from "../shared/grands.js";
import { shove, type Body } from "../shared/movement.js";
import { SHIELD_SECONDS, type Placed } from "../shared/spells.js";
import type { Hit, MyRoom } from "./MyRoom.js";

/** A grand spell was cast. `caught` are those it lifts or brings back. */
export interface GrandEvent { kind: GrandKind; by: string; x: number; y: number; caught: string[]; }
/** Lightning jumps from point to point. */
export interface ZapEvent { points: [number, number][]; hits: Hit[]; }

const METEOR_SECONDS = 0.8;
const ZAP = { monster: 18, wizard: 5, jump: 3.5, jumps: 3 };
const RAY = { monster: 11, wizard: 4, push: 0.5 };
const REVIVED_WILD = 3;

interface Running { kind: GrandKind; by: string; x: number; y: number; ends: number; next: number; angle: number; caught: string[]; }

/** The spells made by hand. Those that last are zones, which move and hit from here. */
export function createGrands(room: MyRoom) {
  const running = new Map<string, Running>();
  const wizards = () => [...room.wizards].filter(([, { player }]) => player.alive);
  const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  /** Everyone within `r`, with how much a push moves them. */
  function bodies(at: { x: number; y: number }, r: number): { id: string; body: Body; share: number }[] {
    return [
      ...wizards().filter(([, { player }]) => far(player, at) < r + WIZARD_R).map(([id, { player }]) => ({ id, body: player as Body, share: 1 })),
      ...[...room.beasts.values()].filter(({ body, kind }) => far(body, at) < r + MONSTERS[kind].radius).map(({ id, body, kind }) => ({ id, body, share: MONSTERS[kind].push })),
    ];
  }
  const nearestBeast = (at: { x: number; y: number }) => [...room.beasts.values()].sort((a, b) => far(a.body, at) - far(b.body, at))[0];
  /** Goes after the nearest monster, and never off the island. */
  function hunt(spell: Running, speed: number, dt: number) {
    const prey = nearestBeast(spell);
    if (prey) {
      if (far(prey.body, spell) < 0.3) { return; }
      spell.angle = Math.atan2(prey.body.y - spell.y, prey.body.x - spell.x);
    }
    const x = spell.x + Math.cos(spell.angle) * speed * dt;
    const y = spell.y + Math.sin(spell.angle) * speed * dt;
    if (Math.hypot(x, y) > ISLAND_R) { spell.angle += Math.PI; return; }
    spell.x = x;
    spell.y = y;
  }

  function zap(spell: Running) {
    const { radius } = GRANDS.cloud;
    const from: [number, number] = [spell.x, spell.y];
    const targets = [
      ...wizards().map(([id, wizard]) => ({ id, x: wizard.player.x, y: wizard.player.y, hurt: (): Hit => {
        const soaked = room.hurtWizard(wizard, ZAP.wizard);
        return [id, soaked - ZAP.wizard, 0, soaked];
      } })),
      ...[...room.beasts.values()].map((beast) => ({ id: beast.id, x: beast.body.x, y: beast.body.y, hurt: (): Hit => {
        const [health, soaked] = room.hurtBeast(beast, ZAP.monster, spell.by);
        return [beast.id, health, 0, soaked];
      } })),
    ];
    const chosen: typeof targets = [];
    let at = { x: spell.x, y: spell.y };
    for (let i = 0; i <= ZAP.jumps; i++) {
      const near = targets.filter((target) => !chosen.includes(target) && far(target, at) < (i === 0 ? radius : ZAP.jump)).sort((a, b) => far(a, at) - far(b, at));
      // it's after monsters, but from there it jumps to anyone
      const next = (i === 0 && near.find(({ id }) => room.beasts.has(id))) || near[0];
      if (!next) { break; }
      chosen.push(next);
      at = next;
    }
    if (chosen.length === 0) { return; }
    const event: ZapEvent = { points: [from, ...chosen.map(({ x, y }): [number, number] => [x, y])], hits: chosen.map(({ hurt }) => hurt()) };
    room.broadcast("zap", event);
  }

  function shine(spell: Running) {
    const cos = Math.cos(spell.angle);
    const sin = Math.sin(spell.angle);
    const hits: Hit[] = [];
    const lit = ({ x, y }: { x: number; y: number }, radius: number) => {
      const along = (x - spell.x) * cos + (y - spell.y) * sin;
      const across = Math.abs((y - spell.y) * cos - (x - spell.x) * sin);
      return along > -radius && along < GRANDS.beam.radius + radius && across < BEAM_HALF + radius;
    };
    for (const [id, wizard] of wizards()) {
      if (id === spell.by || !lit(wizard.player, WIZARD_R)) { continue; }
      shove(wizard.player, cos, sin, RAY.push);
      const soaked = room.hurtWizard(wizard, RAY.wizard);
      hits.push([id, soaked - RAY.wizard, 0, soaked]);
    }
    for (const beast of [...room.beasts.values()]) {
      const { push, radius } = MONSTERS[beast.kind];
      if (!room.beasts.has(beast.id) || !lit(beast.body, radius)) { continue; }
      shove(beast.body, cos, sin, RAY.push * push);
      const [health, soaked] = room.hurtBeast(beast, RAY.monster, spell.by);
      hits.push([beast.id, health, 0, soaked]);
    }
    if (hits.length > 0) { room.broadcast("ray", hits); }
  }

  /** The end of those that go out with a bang. */
  function finish({ kind, by, x, y, caught }: Running) {
    if (kind === "abyss") { room.burst("crush", x, y, by); }
    if (kind === "blizzard") {
      for (const { body } of bodies({ x, y }, GRANDS.blizzard.radius)) { body.frozen = Math.max(body.frozen, 2); }
      room.burst("deepfreeze", x, y, by);
    }
    if (kind === "float") {
      // whoever was lifted comes down, wherever they drifted
      const rule = BURSTS.drop;
      const hits: Hit[] = [];
      for (const id of caught) {
        const wizard = room.wizards.get(id);
        const beast = room.beasts.get(id);
        if (wizard?.player.alive) {
          const soaked = room.hurtWizard(wizard, rule.wizard);
          hits.push([id, soaked - rule.wizard, 0, soaked]);
        } else if (beast) {
          const [health, soaked] = room.hurtBeast(beast, rule.monster, by);
          hits.push([id, health, 0, soaked]);
        }
      }
      room.broadcast("boom", { kind: "drop", x, y, r: GRANDS.float.radius, hits });
    }
  }

  const STEPS: Partial<Record<GrandKind, (spell: Running, dt: number, tick: boolean) => void>> = {
    hail(spell, _dt, tick) {
      if (!tick || room.time > spell.ends - METEOR_SECONDS) { return; }
      const { radius } = GRANDS.hail;
      const below = [...room.beasts.values()].filter(({ body }) => far(body, spell) < radius);
      const angle = Math.random() * Math.PI * 2;
      const out = Math.sqrt(Math.random()) * radius * 0.85;
      // every other rock goes for somebody
      const target = below.length > 0 && Math.random() < 0.5 ? below[Math.floor(Math.random() * below.length)].body : null;
      const [x, y] = target ? [target.x, target.y] : [spell.x + Math.cos(angle) * out, spell.y + Math.sin(angle) * out];
      room.blasts.push({ kind: "meteor", x, y, by: spell.by, at: room.time + METEOR_SECONDS });
      room.broadcast("threat", { kind: "meteor", by: "", x, y, r: BURSTS.meteor.radius, seconds: METEOR_SECONDS });
    },
    twister(spell, dt, tick) {
      hunt(spell, 3.6, dt);
      for (const { body, share } of bodies(spell, GRANDS.twister.radius)) {
        const angle = Math.atan2(spell.y - body.y, spell.x - body.x) - 0.9; // in and around
        shove(body, Math.cos(angle), Math.sin(angle), 4 * share * dt);
      }
      if (tick) { room.burst("whirl", spell.x, spell.y, spell.by); }
    },
    blizzard(spell, _dt, tick) {
      for (const { body } of bodies(spell, GRANDS.blizzard.radius)) { body.slow = Math.max(body.slow, 0.4); }
      if (tick) { room.burst("frostbite", spell.x, spell.y, spell.by); }
    },
    cloud(spell, dt, tick) {
      hunt(spell, 2.6, dt);
      if (tick) { zap(spell); }
    },
    abyss(spell, dt, tick) {
      for (const { body, share } of bodies(spell, GRANDS.abyss.radius)) {
        const distance = far(body, spell);
        if (distance > 0.2) { shove(body, (spell.x - body.x) / distance, (spell.y - body.y) / distance, Math.min(5.5, distance * 5) * share * dt); }
      }
      if (tick) { room.burst("gnaw", spell.x, spell.y, spell.by); }
    },
    beam(spell, _dt, tick) {
      const player = room.wizards.get(spell.by)?.player;
      if (!player?.alive) { spell.ends = 0; return; }
      Object.assign(spell, { x: player.x, y: player.y, angle: player.aim });
      if (tick) { shine(spell); }
    },
  };
  const EVERY: Partial<Record<GrandKind, number>> = { hail: 0.24, twister: 0.6, blizzard: 0.8, cloud: 0.45, abyss: 0.5, beam: 0.25 };

  return {
    cast(kind: GrandKind, by: string, placed: Placed) {
      const { seconds, radius } = GRANDS[kind];
      const spell: Running = { kind, by, x: placed.cx, y: placed.cy, angle: placed.angle, ends: room.time + seconds, next: room.time + 0.2, caught: [] };
      if (kind === "dawn") {
        const inland = Math.min(1, (ISLAND_R - 1) / Math.max(1, Math.hypot(spell.x, spell.y)));
        for (const [id, wizard] of room.wizards) {
          const { player } = wizard;
          if (player.alive) { continue; }
          room.revive(player);
          const angle = (player.robe * Math.PI) / 2;
          Object.assign(player, { x: spell.x * inland + Math.cos(angle), y: spell.y * inland + Math.sin(angle), shield: 30 });
          wizard.shieldEnds = room.time + SHIELD_SECONDS;
          wizard.wildEnds = room.time + REVIVED_WILD;
          spell.caught.push(id);
        }
      }
      if (kind === "float") {
        for (const { id, body } of bodies(spell, radius)) {
          body.dizzy = Math.max(body.dizzy, seconds);
          spell.caught.push(id);
        }
      }
      room.broadcast("grand", { kind, by, x: spell.x, y: spell.y, caught: spell.caught } satisfies GrandEvent);
      if (kind === "dawn") { room.burst("dawn", spell.x, spell.y, by); return; }
      // this decides when it's over, not the room
      running.set(room.addZone(kind, spell.x, spell.y, seconds + 1, radius, by), spell);
    },
    step(dt: number) {
      for (const [id, spell] of [...running]) {
        const zone = room.state.zones.get(id);
        if (!zone) { running.delete(id); continue; } // a new run has started
        const tick = room.time >= spell.next;
        if (tick) { spell.next += EVERY[spell.kind] ?? Infinity; }
        STEPS[spell.kind]?.(spell, dt, tick);
        zone.x = spell.x;
        zone.y = spell.y;
        if (room.time < spell.ends) { continue; }
        running.delete(id);
        room.removeZone(id);
        finish(spell);
      }
    },
  };
}
