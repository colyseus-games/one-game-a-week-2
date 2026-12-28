import { Room, Client, CloseCode, type StepContext } from "colyseus";
import { Award, Monster, MoveInput, MyRoomState, Player, Zone } from "./schema/MyRoomState.js";
import { giveAwards, newStats } from "./awards.js";
import { discordName, playerOf } from "../accounts.js";
import { moveBody, onLand, shove, stepWizard, type Body } from "../shared/movement.js";
import {
  COOLDOWN, ICE_RADIUS, ICE_SECONDS, OOPS_DISTANCE, SHIELD_SECONDS, STEAM_RADIUS, STEAM_SECONDS, fromCaster, isMix, place, solve, touches, type Placed,
} from "../shared/spells.js";
import {
  BREAK_SECONDS, CAULDRON_HP, CAULDRON_R, CHASE_RANGE, DECOY_RANGE, DOCK_END, MONSTERS, RESPAWN, SLAM_RADIUS, TICK_RATE, WAVES, WIZARD_HP, WIZARD_R,
  type MonsterKind,
} from "../shared/constants.js";

/** What a spell did to one body: `[id, change in health, meters pushed, damage its shield took]`. */
export type Hit = [id: string, health: number, push: number, soaked: number];
export interface CastEvent extends Placed { by: string; mix: string; hits: Hit[]; }
export interface ShotEvent { id: number; x: number; y: number; tx: number; ty: number; }
export interface StrikeEvent { by: string; target: string; damage: number; soaked: number; }

/** Meters per second of the ball. */
const SHOT_SPEED = 20;
const FAR = 1e9;

/** What the room knows about a wizard and the players don't need to. */
interface Wizard {
  player: Player; stats: ReturnType<typeof newStats>; ready: number; back: number; lastInput: number;
  shieldEnds: number;
  /** The zone that's their illusion. A new one replaces it. */
  decoy: string | null;
}
interface Beast {
  id: string; state: Monster; kind: MonsterKind; body: Body;
  /** Room times: when the attack that's shown lands, and when the next can start. */
  lands: number; rests: number;
  shieldEnds: number;
  /** Who touched it last gets the credit. */
  by: string | null;
  wander: number;
}
interface Shot { id: number; by: string; mix: string; x: number; y: number; angle: number; left: number; }

export class MyRoom extends Room<{ state: MyRoomState, input: MoveInput }> {
  maxClients = 4;
  /** Seconds to connect after getting a seat. A slow computer needs 10 or more. */
  seatReservationTimeout = 30;
  state = new MyRoomState();

  /** The buffer holds ~2s of inputs at this tick rate, so a burst after a stall still replays in order. */
  inputs = this.defineInput(MoveInput, {
    bufferMaxSize: 64,
    sanitize: { moveX: [-1, 1], moveY: [-1, 1], aim: [-Math.PI, Math.PI] },
  });

  wizards = new Map<string, Wizard>();
  beasts = new Map<string, Beast>();
  private shots: Shot[] = [];
  private zoneEnds = new Map<string, number>();
  private ids = 0;
  private joinCount = 0;
  /** Seconds of simulation. */
  time = 0;
  private waveStarts = 0;
  private arrivals: MonsterKind[] = [];
  private packSize = 1;
  private packGap = 1;
  private nextPack = 0;

  messages = {
    /** What a wizard is holding, only for show: `cast` carries the mix it uses. */
    mix: (client: Client, mix: unknown) => {
      if (mix === "" || isMix(mix)) { this.wizards.get(client.sessionId).player.mix = mix; }
    },
    cast: (client: Client, message: any) => {
      const { mix, self, x, y } = message ?? {};
      if (isMix(mix) && Number.isFinite(x) && Number.isFinite(y)) { this.cast(client.sessionId, mix, self === true, x, y); }
    },
    again: () => {
      if (this.state.phase === "won" || this.state.phase === "lost") { this.restart(); }
    },
  };

  onCreate(options: any) {
    this.restart();
    this.setFixedTimestep((ctx) => this.step(ctx), TICK_RATE);
  }

  onJoin(client: Client, options: any) {
    this.joinCount++;
    const robes = [...this.wizards.values()].map(({ player }) => player.robe);
    const player = new Player({
      name: discordName(playerOf(options?.key)) ?? `Guest ${this.joinCount}`,
      robe: [0, 1, 2, 3].find((robe) => !robes.includes(robe)),
      mix: "", aim: Math.PI / 2, hp: WIZARD_HP, respawn: 0, alive: true,
      x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, slow: 0, frozen: 0, dizzy: 0, ice: false, shield: 0,
    });
    this.putBesideCauldron(player);
    this.wizards.set(client.sessionId, { player, stats: newStats(), ready: 0, back: 0, lastInput: this.time, shieldEnds: 0, decoy: null });
    this.state.players.set(client.sessionId, player);
  }

  /** Holding the seat lets the SDK retry into the same session, so the player keeps their wizard. */
  onDrop(client: Client, code: CloseCode) {
    // not awaited: the outcome goes to onReconnect() or onLeave(). It also rejects when the room is disposing.
    this.allowReconnection(client, 30).catch(() => {});
  }

  onLeave(client: Client, code: CloseCode) {
    this.state.players.delete(client.sessionId);
    this.wizards.delete(client.sessionId);
  }

  private restart() {
    const { state } = this;
    state.monsters.clear();
    state.zones.clear();
    state.awards.clear();
    this.beasts.clear();
    this.zoneEnds.clear();
    this.shots = [];
    this.arrivals = [];
    state.cauldron = CAULDRON_HP;
    for (const wizard of this.wizards.values()) {
      wizard.stats = newStats();
      this.revive(wizard.player);
    }
    this.rest(1);
  }

  private rest(nextWave: number) {
    this.state.phase = "break";
    this.state.wave = nextWave;
    this.state.countdown = BREAK_SECONDS;
    this.state.left = 0;
    this.waveStarts = this.time + BREAK_SECONDS;
  }

  private putBesideCauldron(player: Player) {
    const angle = Math.PI / 4 + (player.robe * Math.PI) / 2;
    player.x = Math.cos(angle) * 2.6;
    player.y = Math.sin(angle) * 2.6;
    player.vx = player.vy = player.kx = player.ky = player.slow = player.frozen = player.dizzy = player.shield = 0;
    player.ice = false;
  }

  private revive(player: Player) {
    this.putBesideCauldron(player);
    player.hp = WIZARD_HP;
    player.respawn = 0;
    player.alive = true;
  }

  // ---- time

  step(ctx: StepContext) {
    this.time += ctx.dt;
    this.stepWizards(ctx.dt);
    if (this.state.phase === "won" || this.state.phase === "lost") { return; }
    this.stepShots(ctx.dt);
    this.stepZones();
    this.stepBeasts(ctx.dt);
    this.stepWave();
  }

  private stepWizards(dt: number) {
    for (const [id, wizard] of this.wizards) {
      const { player } = wizard;
      let stepped = false;
      for (const input of this.inputs.get(id) ?? []) {
        player.aim = input.aim;
        stepWizard(player, input, dt);
        this.checkFall(id, wizard);
        stepped = true;
      }
      if (stepped) { wizard.lastInput = this.time; }
      // a hidden tab stops sending, and can still be pushed around
      else if (this.time - wizard.lastInput > 0.5) {
        stepWizard(player, { moveX: 0, moveY: 0 }, dt);
        this.checkFall(id, wizard);
      }
      if (this.time >= wizard.shieldEnds) { player.shield = 0; }
      player.ice = player.alive && this.inZone("ice", player.x, player.y);
      if (!player.alive) {
        const left = Math.max(0, Math.ceil(wizard.back - this.time));
        player.respawn = left;
        if (left === 0) { this.revive(player); }
      }
    }
  }

  private checkFall(id: string, wizard: Wizard) {
    if (!wizard.player.alive || onLand(wizard.player.x, wizard.player.y)) { return; }
    wizard.stats.swims++;
    this.knockOut(wizard);
  }

  private knockOut(wizard: Wizard) {
    wizard.stats.knockouts++;
    wizard.player.hp = 0;
    wizard.player.shield = 0;
    wizard.player.alive = false;
    wizard.player.mix = "";
    wizard.player.respawn = RESPAWN;
    wizard.back = this.time + RESPAWN;
  }

  /** The shield takes what it can. Returns how much that was. */
  private soak(state: Player | Monster, damage: number): number {
    const soaked = Math.max(0, Math.min(state.shield, damage));
    state.shield -= soaked;
    return soaked;
  }

  private hurtWizard(wizard: Wizard, damage: number): number {
    const soaked = this.soak(wizard.player, damage);
    const hp = Math.min(WIZARD_HP, Math.max(0, wizard.player.hp - damage + soaked));
    wizard.player.hp = hp;
    if (hp === 0) { this.knockOut(wizard); }
    return soaked;
  }

  // ---- spells

  cast(id: string, mix: string, self: boolean, aimX: number, aimY: number) {
    const wizard = this.wizards.get(id);
    const { player } = wizard;
    // a little early is fine: messages don't arrive evenly
    if (!player.alive || player.frozen > 0 || this.time < wizard.ready - 0.1) { return; }
    if (this.state.phase === "won" || this.state.phase === "lost") { return; }
    wizard.ready = Math.max(this.time, wizard.ready) + COOLDOWN;
    wizard.stats.casts++;
    player.mix = "";
    const spell = solve(mix);
    if (spell.oops) { wizard.stats.oops++; }
    const placed = place(spell.shape, self, player.x, player.y, aimX, aimY, player.aim);
    if (spell.shape === "ball" && !self) {
      const shot = { id: ++this.ids, by: id, mix, x: player.x, y: player.y, angle: placed.angle, left: Math.hypot(placed.cx - player.x, placed.cy - player.y) };
      this.shots.push(shot);
      this.broadcast("shot", { id: shot.id, x: shot.x, y: shot.y, tx: placed.cx, ty: placed.cy } satisfies ShotEvent);
      return;
    }
    this.apply(id, mix, placed);
  }

  private stepShots(dt: number) {
    this.shots = this.shots.filter((shot) => {
      const step = Math.min(shot.left, SHOT_SPEED * dt);
      shot.x += Math.cos(shot.angle) * step;
      shot.y += Math.sin(shot.angle) * step;
      shot.left -= step;
      const blocked = Math.hypot(shot.x, shot.y) < CAULDRON_R
        || [...this.beasts.values()].some(({ body, kind }) => Math.hypot(body.x - shot.x, body.y - shot.y) < MONSTERS[kind].radius + 0.3)
        || [...this.wizards].some(([id, { player }]) => id !== shot.by && player.alive && Math.hypot(player.x - shot.x, player.y - shot.y) < WIZARD_R + 0.3);
      if (shot.left > 1e-6 && !blocked) { return true; }
      this.broadcast("burst", shot.id);
      this.apply(shot.by, shot.mix, { shape: "ball", self: false, x: shot.x, y: shot.y, angle: shot.angle, cx: shot.x, cy: shot.y });
      return false;
    });
  }

  /** The core rule: a spell does the same to everyone it touches. Only the cauldron is immune. */
  private apply(by: string, mix: string, placed: Placed) {
    const spell = solve(mix);
    const caster = this.wizards.get(by); // may have left while the ball was flying
    const hits: Hit[] = [];

    const push = (id: string, body: Body, share: number) => {
      const distance = (spell.oops ? OOPS_DISTANCE : spell.push) * share;
      // a dome pushes others away from its caster, who stays put
      if (distance === 0 || (id === by && !placed.self && placed.shape === "dome")) { return 0; }
      let angle = placed.angle;
      if (spell.oops) {
        angle = Math.random() * Math.PI * 2;
      } else if (placed.self ? id !== by : !fromCaster(placed.shape)) {
        const dx = body.x - placed.cx;
        const dy = body.y - placed.cy;
        if (Math.hypot(dx, dy) > 0.05) { angle = Math.atan2(dy, dx); }
      }
      shove(body, Math.cos(angle), Math.sin(angle), distance);
      return distance;
    };
    const chill = (body: Body) => {
      body.slow = Math.max(body.slow, spell.slow);
      body.frozen = Math.max(body.frozen, spell.freeze);
      body.dizzy = Math.max(body.dizzy, spell.dizzy);
    };
    /** Comes after the damage, so a spell doesn't block itself. */
    const guard = (owner: Wizard | Beast, state: Player | Monster) => {
      if (spell.shield === 0) { return; }
      state.shield = Math.max(state.shield, spell.shield);
      owner.shieldEnds = this.time + SHIELD_SECONDS;
    };
    let stolen = 0;
    const change = (body: Body) => spell.heal - spell.damage * (spell.shatter && (body.slow > 0 || body.frozen > 0) ? 2 : 1);
    const steal = (lost: number) => { stolen += Math.max(0, Math.min(spell.drain, lost)); };

    for (const [id, wizard] of this.wizards) {
      const { player } = wizard;
      if (!player.alive || !touches(placed, player.x, player.y, WIZARD_R)) { continue; }
      if (id === by && !placed.self && fromCaster(placed.shape)) { continue; }
      const health = change(player);
      const before = player.hp;
      chill(player);
      const pushed = push(id, player, 1);
      const soaked = this.hurtWizard(wizard, -health);
      hits.push([id, health + soaked, pushed, soaked]);
      if (id !== by) { steal(before - player.hp); }
      if (player.alive) { guard(wizard, player); }
      if (!caster) { continue; }
      const { stats } = caster;
      if (id === by) {
        stats.selfHarm += Math.max(0, before - player.hp);
        if (pushed) { stats.dashes++; }
      } else {
        stats.burned += Math.max(0, before - player.hp);
        stats.healed += Math.max(0, player.hp - before);
        if (pushed) { stats.launched++; }
        if (spell.freeze) { stats.frozen++; }
        if (spell.shield) { stats.shielded++; }
        if (spell.dizzy) { stats.confused++; }
      }
    }

    for (const beast of [...this.beasts.values()]) {
      const { body, state, kind } = beast;
      if (!touches(placed, body.x, body.y, MONSTERS[kind].radius)) { continue; }
      const health = change(body);
      const before = state.hp;
      beast.by = by;
      chill(body);
      const pushed = push(beast.id, body, MONSTERS[kind].push);
      const soaked = this.soak(state, -health);
      hits.push([beast.id, health + soaked, pushed, soaked]);
      state.hp = Math.min(MONSTERS[kind].hp, Math.max(0, before + health + soaked));
      steal(before - state.hp);
      guard(beast, state);
      if (caster) { caster.stats.monstersHealed += Math.max(0, state.hp - before); }
      if (state.hp <= 0) { this.removeBeast(beast); }
    }

    if (caster?.player.alive && stolen > 0) {
      const gained = Math.min(stolen, WIZARD_HP - caster.player.hp);
      caster.player.hp += gained;
      caster.stats.stolen += gained;
      if (gained > 0) { hits.push([by, gained, 0, 0]); }
    }
    if (caster && spell.decoy) {
      this.removeZone(caster.decoy);
      caster.decoy = this.addZone("decoy", placed.cx, placed.cy, spell.decoy, caster.player.robe);
    }
    if (spell.steam) { this.addZone("steam", placed.cx, placed.cy, STEAM_SECONDS); }
    if (spell.ice) { this.addZone("ice", placed.cx, placed.cy, ICE_SECONDS); }
    this.broadcast("cast", { ...placed, by, mix, hits } satisfies CastEvent);
  }

  private addZone(kind: Zone["kind"], x: number, y: number, seconds: number, robe = 0): string {
    const id = `z${++this.ids}`;
    this.state.zones.set(id, new Zone({ kind, x, y, robe }));
    this.zoneEnds.set(id, this.time + seconds);
    return id;
  }

  private removeZone(id: string) {
    this.zoneEnds.delete(id);
    this.state.zones.delete(id);
  }

  private stepZones() {
    for (const [id, end] of this.zoneEnds) {
      if (this.time >= end) { this.removeZone(id); }
    }
  }

  private inZone(kind: "steam" | "ice", x: number, y: number): boolean {
    const radius = kind === "ice" ? ICE_RADIUS : STEAM_RADIUS;
    for (const zone of this.state.zones.values()) {
      if (zone.kind === kind && Math.hypot(zone.x - x, zone.y - y) <= radius) { return true; }
    }
    return false;
  }

  // ---- monsters

  addBeast(kind: MonsterKind, x: number, y: number): Beast {
    const id = `m${++this.ids}`;
    const state = new Monster({ kind, hp: MONSTERS[kind].hp, shield: 0, x, y, slowed: false, frozen: false, windup: false, lost: false });
    const beast: Beast = {
      id, state, kind, body: { x, y, vx: 0, vy: 0, kx: 0, ky: 0, slow: 0, frozen: 0, dizzy: 0, ice: false },
      lands: FAR, rests: 0, shieldEnds: 0, by: null, wander: Math.random() * Math.PI * 2,
    };
    this.beasts.set(id, beast);
    this.state.monsters.set(id, state);
    return beast;
  }

  private removeBeast(beast: Beast) {
    if (!this.beasts.delete(beast.id)) { return; }
    this.state.monsters.delete(beast.id);
    this.state.left = Math.max(0, this.state.left - 1);
    const killer = this.wizards.get(beast.by);
    if (killer) { killer.stats.kills++; }
  }

  /** The nearest illusion, or the nearest wizard if there's none around. */
  private prey(x: number, y: number, extra: number): { id: string; x: number; y: number } | null {
    let best: { id: string; x: number; y: number } | null = null;
    let range = DECOY_RANGE + extra;
    const consider = (id: string, at: { x: number; y: number }) => {
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance <= range) { best = { id, x: at.x, y: at.y }; range = distance; }
    };
    for (const [id, zone] of this.state.zones) { if (zone.kind === "decoy") { consider(id, zone); } }
    if (best) { return best; }
    range = CHASE_RANGE + extra;
    for (const [id, { player }] of this.wizards) { if (player.alive) { consider(id, player); } }
    return best;
  }

  private stepBeasts(dt: number) {
    for (const beast of [...this.beasts.values()]) {
      const { body, state, kind } = beast;
      const { speed, radius, reach, windup } = MONSTERS[kind];
      body.ice = this.inZone("ice", body.x, body.y);
      if (this.time >= beast.shieldEnds) { state.shield = 0; }
      const lost = body.dizzy > 0 || this.inZone("steam", body.x, body.y);

      const chased = lost ? null : this.prey(body.x, body.y, kind === "boss" ? radius : 0);
      const targetX = chased ? chased.x : 0;
      const targetY = chased ? chased.y : 0;
      const gap = Math.hypot(targetX - body.x, targetY - body.y) - radius - (chased ? WIZARD_R : CAULDRON_R);

      let dirX = 0;
      let dirY = 0;
      if (lost || body.frozen > 0) {
        beast.lands = FAR;
        if (lost) {
          beast.wander += (Math.random() - 0.5) * 0.8;
          dirX = Math.cos(beast.wander) * 0.5;
          dirY = Math.sin(beast.wander) * 0.5;
        }
      } else if (beast.lands < FAR) {
        if (this.time >= beast.lands) {
          beast.lands = FAR;
          beast.rests = this.time + MONSTERS[kind].rest;
          this.strike(beast, chased?.id ?? null, gap);
          if (this.state.phase === "lost") { return; }
        }
      } else if (gap > reach) {
        const distance = Math.hypot(targetX - body.x, targetY - body.y);
        dirX = (targetX - body.x) / distance;
        dirY = (targetY - body.y) / distance;
      } else if (this.time >= beast.rests) {
        beast.lands = this.time + windup;
      }

      // keep a little room between monsters, so a crowd reads as one
      let shoveX = 0;
      let shoveY = 0;
      for (const other of this.beasts.values()) {
        if (other === beast) { continue; }
        const dx = body.x - other.body.x;
        const dy = body.y - other.body.y;
        const distance = Math.hypot(dx, dy);
        const room = radius + MONSTERS[other.kind].radius;
        if (distance < room && distance > 1e-4) {
          shoveX += (dx / distance) * (1 - distance / room);
          shoveY += (dy / distance) * (1 - distance / room);
        }
      }
      if (body.frozen === 0) { dirX += shoveX; dirY += shoveY; }
      const length = Math.max(1, Math.hypot(dirX, dirY));
      moveBody(body, dirX / length, dirY / length, speed, radius, dt);

      state.x = body.x;
      state.y = body.y;
      state.slowed = body.slow > 0;
      state.frozen = body.frozen > 0;
      state.windup = beast.lands < FAR;
      state.lost = lost;
      if (!onLand(body.x, body.y)) { this.removeBeast(beast); }
    }
  }

  /** An attack lands: on whoever is around a boss, or on the one target if it's still close. */
  private strike(beast: Beast, target: string | null, gap: number) {
    const { damage, reach } = MONSTERS[beast.kind];
    const { x, y } = beast.body;
    if (beast.kind === "boss") {
      for (const [id, wizard] of this.wizards) {
        if (!wizard.player.alive || Math.hypot(wizard.player.x - x, wizard.player.y - y) > SLAM_RADIUS + WIZARD_R) { continue; }
        const soaked = this.hurtWizard(wizard, damage);
        this.broadcast("strike", { by: beast.id, target: id, damage: damage - soaked, soaked } satisfies StrikeEvent);
      }
      for (const [id, zone] of [...this.state.zones]) {
        if (zone.kind === "decoy" && Math.hypot(zone.x - x, zone.y - y) <= SLAM_RADIUS + WIZARD_R) { this.removeZone(id); }
      }
      this.broadcast("slam", { x, y });
      if (Math.hypot(x, y) <= SLAM_RADIUS + CAULDRON_R) { this.hurtCauldron(beast.id, damage); }
    } else if (gap <= reach + 0.4) {
      if (target === null) { this.hurtCauldron(beast.id, damage); return; }
      const wizard = this.wizards.get(target);
      const soaked = wizard ? this.hurtWizard(wizard, damage) : 0;
      this.broadcast("strike", { by: beast.id, target, damage: wizard ? damage - soaked : 0, soaked } satisfies StrikeEvent);
      if (!wizard) { this.removeZone(target); } // it was an illusion
    }
  }

  private hurtCauldron(by: string, damage: number) {
    this.state.cauldron = Math.max(0, this.state.cauldron - damage);
    this.broadcast("strike", { by, target: "cauldron", damage, soaked: 0 } satisfies StrikeEvent);
    if (this.state.cauldron === 0) { this.finish("lost"); }
  }

  // ---- waves

  private stepWave() {
    const { state } = this;
    if (state.phase === "break") {
      state.countdown = Math.max(0, Math.ceil(this.waveStarts - this.time));
      if (this.time >= this.waveStarts) { this.startWave(); }
      return;
    }
    if (state.phase !== "wave") { return; }
    // with nobody left to fight, the next pack hurries up
    if (this.beasts.size === 0) { this.nextPack = Math.min(this.nextPack, this.time + 8); }
    if (this.arrivals.length > 0 && this.time >= this.nextPack) {
      this.nextPack = this.time + this.packGap;
      const dock = Math.floor(Math.random() * 4);
      for (const [i, kind] of this.arrivals.splice(0, this.packSize).entries()) {
        const angle = ((dock + i) % 4) * (Math.PI / 2);
        const aside = kind === "boss" ? 0 : (Math.random() - 0.5) * 1.6;
        this.addBeast(kind, Math.cos(angle) * (DOCK_END - 0.8) - Math.sin(angle) * aside, Math.sin(angle) * (DOCK_END - 0.8) + Math.cos(angle) * aside);
      }
    }
    if (this.arrivals.length === 0 && this.beasts.size === 0) {
      if (state.wave === WAVES) { this.finish("won"); } else { this.rest(state.wave + 1); }
    }
  }

  startWave() {
    const { wave } = this.state;
    const players = Math.max(1, this.wizards.size);
    if (wave === WAVES) {
      this.arrivals = ["boss", ...Array<MonsterKind>(3 * players).fill("bogling")];
    } else {
      this.arrivals = Array.from({ length: (2 + 2 * wave) * players }, (_, i) => (wave > 1 && i % 4 === 3 ? "shellback" : "bogling"));
    }
    this.packSize = players + 1;
    // spread over 75 to 105 seconds, for a run of 6 to 8 minutes
    this.packGap = wave === WAVES ? 14 : (65 + 10 * wave) / Math.ceil(this.arrivals.length / this.packSize);
    this.nextPack = this.time;
    this.state.left = this.arrivals.length;
    this.state.countdown = 0;
    this.state.phase = "wave";
  }

  finish(phase: "won" | "lost") {
    this.state.phase = phase;
    this.shots = [];
    for (const { title, detail, wizard } of giveAwards([...this.wizards.values()])) {
      this.state.awards.push(new Award({ title, detail, name: wizard.player.name, robe: wizard.player.robe }));
    }
  }
}
