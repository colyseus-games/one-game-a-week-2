import { Room, Client, CloseCode, type StepContext } from "colyseus";
import { Award, Loot, Monster, MoveInput, MyRoomState, Player, Prop, Zone } from "./schema/MyRoomState.js";
import { createAllies } from "./allies.js";
import { createCampaign, type Campaign } from "./campaign.js";
import { createGrands } from "./grands.js";
import { giveAwards, newStats } from "./awards.js";
import { discordName, playerOf } from "../accounts.js";
import { createHero, hold, letGo, saveRoster, type Roster } from "../heroes.js";
import { loadPlayer, savePlayer } from "../storage.js";
import {
  CHOICES, ITEM_KINDS, LOOK_PARTS, MAX_LEVEL, MODS, NAMES, carried, changeGear, cooldownOf, grandCooldownOf, healthOf, learn, lookOf, makeItem, rollRarity, sizeOf, speedOf, stash, totalsOf, xpFor,
  type Deed, type Hero, type Item, type ItemKind, type Look, type Moment, type Totals,
} from "../shared/items.js";
import { moveBody, onLand, shove, stepWizard, type Body } from "../shared/movement.js";
import {
  ICE_RADIUS, ICE_SECONDS, OOPS_DISTANCE, SHIELD_SECONDS, SELF_RADIUS, RADIUS, STEAM_RADIUS, STEAM_SECONDS, ZAP_DAMAGE, ZAP_JUMP, biteOf, canMix, fromCaster, isMix, place, solve, spend, touches, unlocked,
  type Placed,
} from "../shared/spells.js";
import {
  BONK_DAMAGE, BONK_SPEED, BOSS_HP_EACH, BOUNCE, BREAK_SECONDS, BURSTS, CAULDRON_HP, CAULDRON_MEND, CAULDRON_R, DECOY_RANGE, DOCK_END, GOO_SECONDS, ISLAND_R,
  LEAP_EVERY, LEAP_SECONDS, MONSTERS, RESPAWN, SLAM_RADIUS, STAR_RADIUS, STAR_SECONDS, TICK_RATE, TICKING, WAVES, WILD_SECONDS, WIZARD_HP, WIZARD_R,
  type BurstKind, type MonsterKind,
} from "../shared/constants.js";
import { GRANDS, grandOf, placeGrand } from "../shared/grands.js";
import { BOULDER_SECONDS, FALL_SECONDS, MAX_BOULDERS, PROPS, SCENERY, type PropKind, type Solid } from "../shared/scenery.js";
import { PACK_GAP, THEMES, VARIETY, helpers, packsOf, type Pack, type ThemeName } from "../shared/waves.js";

/** What a spell did to one body: `[id, change in health, meters pushed, damage its shield took, whether it was critical]`. */
export type Hit = [id: string, health: number, push: number, soaked: number, crit?: boolean];
/** `mix` is everything that's in the spell, with what items added to it. */
export interface CastEvent extends Placed { by: string; mix: string; hits: Hit[]; }
/** Something other than a spell hit whoever is in a circle, or things bumped into each other. */
export interface BoomEvent { kind: BurstKind | "bonk" | "bounce"; x: number; y: number; r: number; hits: Hit[]; }
/** A `spell` of an enemy wizard is going to be where `placed` says, and a `circle` is only a warning. The boss, a lump of goo, a burning rock or a lump of lava (from `from`) lands there in `seconds`. */
export interface ThreatEvent { kind: "goo" | "leap" | "meteor" | "lava" | "circle" | "spell"; from?: { x: number; y: number }; by: string; x: number; y: number; r: number; seconds: number; placed?: Placed; }
export interface ShotEvent { by: string; mix: string; id: number; x: number; y: number; tx: number; ty: number; }
/** Scenery broke. `angle` is where what hit it was going. */
export interface BreakEvent { id: string; kind: PropKind; x: number; y: number; turn: number; angle: number; }
/** Something for one player: an item they got, or levels. */
export interface GotEvent { item?: Item; level?: number; }
export interface StrikeEvent { by: string; target: string; damage: number; soaked: number; }

/** Meters per second of the ball. */
const SHOT_SPEED = 20;
const FAR = 1e9;
/** Seconds before a pack lands that its docks turn red. */
const WARNING = 3;
/** Seconds until an echo of a spell. */
const ECHO = 0.28;
/** Seconds from one link of a chain reaction to the next, so it can be seen. */
const CHAIN = 0.18;

/** The mods that wait for each moment. */
const MOMENTS = Object.fromEntries(("kill crit hurt dash cast grand".split(" ") as Moment[]).map((when) => [when, Object.keys(MODS).filter((id) => MODS[id].when === when)])) as Record<Moment, string[]>;

/** What lasts from one visit to the next. */
export interface Saved {
  waves?: number;
  /** The elements whose wizard they have beaten in the campaign. */
  mastered?: string;
  /** Their wizards, which src/heroes.ts looks after. */
  heroes?: Hero[];
  playing?: number;
}

/** Seconds an item lies around, and how close is close enough. */
const LOOT_SECONDS = 60;
const LOOT_RADIUS = 1.3;
/** How often a monster leaves an item, and the experience it's worth. */
const DROPS: Record<MonsterKind, number> = { bogling: 0.07, popper: 0.07, spitter: 0.1, shellback: 0.14, boss: 1, archmage: 1 };
const XP: Record<MonsterKind, number> = { bogling: 4, popper: 4, spitter: 6, shellback: 9, boss: 100, archmage: 60 };
/** Experience for surviving a wave, times its number. */
const WAVE_XP = 12;
/** Monsters get tougher by this share of their health for every level their wizards have on average. */
const TOUGHER = 0.06;
const GRUDGE_SECONDS = 3;
/** What element a burst counts as, for those who are good with it. */
const BURST_ELEMENTS: Partial<Record<BurstKind, string>> = {
  flames: "f", meteor: "f", egg: "f", shards: "i", frostbite: "i", deepfreeze: "i", snowball: "i", souls: "d", gnaw: "d", crush: "d", thunder: "t", whirl: "w", bang: "v", trick: "v", drop: "v", stomp: "e",
};

/** What the room knows about a wizard and the players don't need to. */
interface Wizard {
  mastered: string;
  /** From `playerOf()`: private. */
  account: string;
  /** Room time from which their dash can break something again. */
  smashes: number;
  player: Player; stats: ReturnType<typeof newStats>; ready: number; back: number; lastInput: number;
  shieldEnds: number; wildEnds: number; grandReady: number;
  /** The zone that's their illusion. A new one replaces it. */
  decoy: string | null;
  roster: Roster;
  hero: Hero;
  /** For when they change clothes somewhere else. */
  redress: () => void;
  /** What they wear adds up to this. */
  gear: Totals;
  /** Part of a point of health they're getting back. */
  mending: number;
  /** Room times: until when they bear a grudge, and when getting hurt can set something off again. */
  grudgeEnds: number; nextHurt: number;
  /** There's experience that isn't saved yet. */
  stale: boolean;
}
export interface Beast {
  id: string; state: Monster; kind: MonsterKind; body: Body;
  /** Room times: when the attack that's shown lands, and when the next can start. */
  lands: number; rests: number;
  shieldEnds: number;
  /** Who touched it last gets the credit. */
  by: string | null;
  wander: number;
  /** Room time from which it can bump into something again. */
  bonks: number;
  /** Boss only: the jump it's in, when the next can start, and how often it called for help. */
  leap: { x: number; y: number; toX: number; toY: number; starts: number } | null;
  nextLeap: number; calls: number;
  /** Campaign only: where it goes when nobody's around, whether it's after somebody, and when it was last stunned. */
  home: { x: number; y: number } | null;
  angry: boolean;
  stunned: number;
}
/** `kind` ones, which items set off, leave wizards alone. */
interface Blast { kind: BurstKind; x: number; y: number; by: string | null; at: number; gentle?: boolean; }
interface Shot { id: number; by: string; mix: string; size: number; x: number; y: number; angle: number; left: number; }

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
  private zoneInfo = new Map<string, { ends: number; by: string | null; next: number }>();
  /** Spells that are cast once more. */
  private echoes: { id: string; mix: string; self: boolean; x: number; y: number; at: number }[] = [];
  private lootEnds = new Map<string, number>();
  private nextSave = 0;
  /** Bursts on their way. */
  blasts: Blast[] = [];
  private grands = createGrands(this);
  allies = createAllies(this);
  /** Instead of the waves. */
  private campaign: Campaign | null = null;
  /** What's in the way: the same objects as `state.props`, for the movement step. */
  solids: (Solid & { id: string })[] = [];
  private propInfo = new Map<string, { hp: number; ends: number; by: string | null }>();
  private ids = 0;
  private joinCount = 0;
  /** Seconds of simulation. */
  time = 0;
  private waveStarts = 0;
  private packs: Pack[] = [];
  private nextPack = 0;
  /** The kind of each wave in this run. */
  private themes: ThemeName[] = [];
  /** Monsters to beat until the next wild star. */
  private starIn = 0;
  private nextIce = 0;

  messages = {
    /** What a wizard is holding, only for show: `cast` carries the mix it uses. */
    mix: (client: Client, mix: unknown) => {
      const { player } = this.wizards.get(client.sessionId);
      if (mix === "" || (isMix(mix) && canMix(mix, player.known, player.pouch))) { player.mix = mix; }
    },
    cast: (client: Client, message: any) => {
      const { mix, self, x, y } = message ?? {};
      const { player } = this.wizards.get(client.sessionId);
      if (isMix(mix) && canMix(mix, player.known, player.pouch) && Number.isFinite(x) && Number.isFinite(y)) { this.cast(client.sessionId, mix, self === true, x, y); }
    },
    /** Puts something on, takes it off or melts it. */
    gear: (client: Client, action: unknown) => {
      const wizard = this.wizards.get(client.sessionId);
      if (changeGear(wizard.hero, action)) { this.dress(client.sessionId, wizard); }
    },
    again: () => {
      if (this.state.phase === "won" || this.state.phase === "lost") { this.restart(); }
    },
  };

  onCreate(options: any) {
    if (options.campaign) { this.campaign = createCampaign(this); }
    this.restart();
    this.setFixedTimestep((ctx) => this.step(ctx), TICK_RATE);
  }

  onJoin(client: Client, options: any) {
    this.joinCount++;
    const robes = [...this.wizards.values()].map(({ player }) => player.robe);
    const account = playerOf(options?.key);
    const { waves = 0, mastered = "" } = loadPlayer<Saved>(account) ?? {};
    const all = unlocked(waves, mastered);
    // they choose what they start the campaign with, out of what they have
    const start = !this.campaign ? "" : typeof options?.start === "string" && options.start.length === 1 && all.includes(options.start) ? options.start : "f";
    const player = new Player({
      waves, start, pouch: "",
      known: this.campaign ? start + mastered.replace(start, "") : all,
      name: discordName(account) ?? `Guest ${this.joinCount}`,
      robe: [0, 1, 2, 3].find((robe) => !robes.includes(robe)),
      look: "", level: 1, xp: 0, maxHp: WIZARD_HP, speed: 1,
      mix: "", aim: Math.PI / 2, hp: WIZARD_HP, respawn: 0, alive: true, wild: 0, grand: 0,
      x: 0, y: 0, vx: 0, vy: 0, kx: 0, ky: 0, slow: 0, frozen: 0, dizzy: 0, ice: false, shield: 0,
    });
    this.putBesideCauldron(player);
    const redress = () => {
      const wizard = this.wizards.get(client.sessionId);
      wizard.player.name = discordName(account) ?? wizard.hero.name;
      this.dress(client.sessionId, wizard, false);
    };
    const roster = hold(account, redress);
    let hero = roster.heroes.find(({ id }) => id === roster.playing) ?? roster.heroes[0];
    if (hero) { player.name = discordName(account) ?? hero.name; } else {
      // someone who never made one gets one, and keeps it
      const any = (count: number) => Math.floor(Math.random() * count);
      hero = createHero(roster, NAMES.map((list) => any(list.length)), Object.fromEntries(LOOK_PARTS.map((part) => [part, any(CHOICES[part])])) as unknown as Look);
    }
    const wizard: Wizard = {
      roster, hero, redress, gear: totalsOf(hero), mending: 0, grudgeEnds: 0, nextHurt: 0, stale: false,
      account, mastered, smashes: 0, player, stats: newStats(), ready: 0, back: 0, lastInput: this.time, shieldEnds: 0, wildEnds: 0, grandReady: 0, decoy: null,
    };
    this.wizards.set(client.sessionId, wizard);
    this.state.players.set(client.sessionId, player);
    this.dress(client.sessionId, wizard, false);
    player.hp = player.maxHp;
    // where the journey starts depends on who's there
    if (this.campaign && this.state.biome === "") { this.campaign.start(); }
    // somebody else's results are no way to start, if nobody's there to read them
    else if ((this.state.phase === "won" || this.state.phase === "lost") && !this.clients.some((each) => each !== client)) { this.restart(); }
  }

  /** Holding the seat lets the SDK retry into the same session, so the player keeps their wizard. */
  onDrop(client: Client, code: CloseCode) {
    // not awaited: the outcome goes to onReconnect() or onLeave(). It also rejects when the room is disposing.
    this.allowReconnection(client, 30).catch(() => {});
  }

  onLeave(client: Client, code: CloseCode) {
    const wizard = this.wizards.get(client.sessionId);
    if (wizard.stale) { saveRoster(wizard.account, wizard.roster); }
    letGo(wizard.account, wizard.redress);
    this.state.players.delete(client.sessionId);
    this.wizards.delete(client.sessionId);
  }

  clearWorld() {
    const { state } = this;
    this.collect();
    this.echoes = [];
    state.monsters.clear();
    state.zones.clear();
    state.awards.clear();
    state.props.clear();
    this.propInfo.clear();
    this.solids = [];
    this.allies.clear();
    this.beasts.clear();
    this.zoneInfo.clear();
    this.shots = [];
    this.blasts = [];
    this.packs = [];
  }

  private restart() {
    const { state } = this;
    this.clearWorld();
    if (!this.campaign) { for (const [kind, x, y, turn] of SCENERY) { this.addProp(kind, x, y, turn); } }
    const pool = [...VARIETY];
    const drawn = Array.from({ length: WAVES - 2 }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    this.themes = ["rush", ...drawn, "boss"];
    this.starIn = 8;
    state.cauldron = CAULDRON_HP;
    for (const wizard of this.wizards.values()) {
      wizard.stats = newStats();
      wizard.wildEnds = wizard.grandReady = 0;
      this.revive(wizard.player);
    }
    if (this.campaign) { this.campaign.start(); } else { this.rest(1); }
  }

  private rest(nextWave: number) {
    this.state.phase = "break";
    this.state.wave = nextWave;
    this.state.theme = this.themes[nextWave - 1];
    this.state.docks = 0;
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

  revive(player: Player) {
    this.putBesideCauldron(player);
    player.hp = player.maxHp;
    player.respawn = 0;
    player.alive = true;
  }

  // ---- time

  step(ctx: StepContext) {
    this.time += ctx.dt;
    this.stepWizards(ctx.dt);
    this.stepSaves();
    if (this.state.phase === "won" || this.state.phase === "lost") { return; }
    this.stepShots(ctx.dt);
    this.stepEchoes();
    this.stepLoot();
    this.stepZones();
    this.stepProps();
    this.grands.step(ctx.dt);
    this.allies.step(ctx.dt);
    this.stepBeasts(ctx.dt);
    this.stepBlasts();
    if (this.campaign) { if (this.state.phase === "wave" || this.state.phase === "break") { this.campaign.step(); } } else { this.stepWave(); }
  }

  private stepWizards(dt: number) {
    for (const [id, wizard] of this.wizards) {
      const { player } = wizard;
      let stepped = false;
      for (const input of this.inputs.get(id) ?? []) {
        player.aim = input.aim;
        stepWizard(player, input, dt, this.solids);
        this.checkFall(id, wizard);
        stepped = true;
      }
      if (stepped) { wizard.lastInput = this.time; }
      // a hidden tab stops sending, and can still be pushed around
      else if (this.time - wizard.lastInput > 0.5) {
        stepWizard(player, { moveX: 0, moveY: 0 }, dt, this.solids);
        this.checkFall(id, wizard);
      }
      if (player.alive && this.time >= wizard.smashes && Math.hypot(player.kx, player.ky) > BONK_SPEED && this.smash(player, WIZARD_R, id)) {
        wizard.smashes = this.time + 0.5;
      }
      if (this.time >= wizard.shieldEnds) { player.shield = 0; }
      if (player.alive && wizard.gear.regen > 0) {
        wizard.mending += wizard.gear.regen * dt;
        const whole = Math.floor(wizard.mending);
        wizard.mending -= whole;
        if (player.hp < player.maxHp) { player.hp = Math.min(player.maxHp, player.hp + whole); }
      }
      player.wild = Math.max(0, Math.ceil(wizard.wildEnds - this.time));
      player.grand = Math.max(0, Math.ceil(wizard.grandReady - this.time));
      player.ice = player.alive && this.inZone("ice", player.x, player.y);
      if (!player.alive) {
        const left = Math.max(0, Math.ceil(wizard.back - this.time));
        player.respawn = left;
        if (left === 0) { this.revive(player); }
      }
    }
  }

  private checkFall(id: string, wizard: Wizard) {
    if (!wizard.player.alive || onLand(wizard.player.x, wizard.player.y, this.solids)) { return; }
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
    this.campaign?.spill();
  }

  /** The shield takes what it can. Returns how much that was. */
  private soak(state: Player | Monster, damage: number): number {
    const soaked = Math.max(0, Math.min(state.shield, damage));
    state.shield -= soaked;
    return soaked;
  }

  /** What's left of some damage once their clothes took their share. Healing stays as it is. */
  dull = (wizard: Wizard, damage: number) => (damage > 0 ? Math.round(damage * (1 - wizard.gear.armor / 100)) : damage);

  /** `dulled` is for damage that went through `dull()` before. Returns what their shield took. */
  hurtWizard(wizard: Wizard, damage: number, dulled = false): number {
    const { player, gear } = wizard;
    if (!dulled) { damage = this.dull(wizard, damage); }
    const soaked = this.soak(player, damage);
    const hp = Math.min(player.maxHp, Math.max(0, player.hp - damage + soaked));
    player.hp = hp;
    if (hp === 0) { this.knockOut(wizard); } else if (damage > 0) {
      if (gear.grudge > 0) { wizard.grudgeEnds = this.time + GRUDGE_SECONDS; }
      if (this.time >= wizard.nextHurt) {
        wizard.nextHurt = this.time + 1;
        this.trigger("hurt", wizard, player.x, player.y);
      }
    }
    return soaked;
  }

  // ---- spells

  cast(id: string, mix: string, self: boolean, aimX: number, aimY: number) {
    const wizard = this.wizards.get(id);
    const { player } = wizard;
    // a little early is fine: messages don't arrive evenly
    if (!player.alive || player.frozen > 0 || this.time < wizard.ready - 0.1) { return; }
    if (this.state.phase === "won" || this.state.phase === "lost") { return; }
    const { gear } = wizard;
    wizard.ready = Math.max(this.time, wizard.ready) + cooldownOf(gear, player.wild > 0);
    wizard.stats.casts++;
    if (gear.toll > 0) { player.hp = Math.max(1, player.hp - gear.toll); }
    if (this.campaign) { player.pouch = spend(mix, player.known, player.pouch) ?? player.pouch; }
    if (player.wild === 0 || !canMix(player.mix, player.known, player.pouch)) { player.mix = ""; }
    const grand = self || this.time < wizard.grandReady ? null : grandOf(mix);
    if (grand) {
      wizard.grandReady = this.time + grandCooldownOf(gear);
      wizard.stats.grands++;
      this.grands.cast(grand, id, placeGrand(grand, player.x, player.y, aimX, aimY, player.aim));
      this.trigger("grand", wizard, player.x, player.y);
      return;
    }
    this.release(id, mix, self, aimX, aimY);
    if (Math.random() * 100 < gear.echo) { this.echoes.push({ id, mix, self, x: aimX, y: aimY, at: this.time + ECHO }); }
  }

  private stepEchoes() {
    for (const echo of this.echoes.filter(({ at }) => this.time >= at)) {
      this.echoes.splice(this.echoes.indexOf(echo), 1);
      if (this.wizards.get(echo.id)?.player.alive) { this.release(echo.id, echo.mix, echo.self, echo.x, echo.y); }
    }
  }

  /** An ordinary spell leaves the staff, with what items add to it. */
  private release(id: string, queued: string, self: boolean, aimX: number, aimY: number) {
    const wizard = this.wizards.get(id);
    const { player, gear } = wizard;
    const mix = carried(gear, queued);
    const size = sizeOf(gear, mix);
    const spell = solve(mix);
    if (spell.oops) { wizard.stats.oops++; }
    const placed = place(spell.shape, self, player.x, player.y, aimX, aimY, player.aim, size);
    if (spell.shape === "ball" && !self) {
      const shot = { id: ++this.ids, by: id, mix, size, x: player.x, y: player.y, angle: placed.angle, left: Math.hypot(placed.cx - player.x, placed.cy - player.y) };
      this.shots.push(shot);
      this.broadcast("shot", { by: id, mix, id: shot.id, x: shot.x, y: shot.y, tx: placed.cx, ty: placed.cy } satisfies ShotEvent);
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
      this.apply(shot.by, shot.mix, { shape: "ball", size: shot.size, self: false, x: shot.x, y: shot.y, angle: shot.angle, cx: shot.x, cy: shot.y });
      return false;
    });
  }

  /** The core rule: a spell does the same to everyone it touches. Only the cauldron is immune. */
  apply(by: string, mix: string, placed: Placed) {
    const spell = solve(mix);
    const caster = this.wizards.get(by); // may have left while the ball was flying, or it's the wizard of a land
    const gear = caster?.gear;
    const force = caster ? this.forceOf(caster, mix) : 1;
    const hits: Hit[] = [];

    const push = (id: string, body: Body, share: number) => {
      const distance = (spell.oops ? OOPS_DISTANCE : spell.push) * share;
      // a dome pushes others away from its caster, who stays put
      if (spell.pull && id !== by) {
        // toward the middle, or back to whoever threw it
        const outward = !placed.self && fromCaster(placed.shape);
        const [dx, dy] = outward ? [placed.x - body.x, placed.y - body.y] : [placed.cx - body.x, placed.cy - body.y];
        const far = Math.hypot(dx, dy);
        if (far > 0.1) { shove(body, dx / far, dy / far, Math.min(spell.pull, far) * share); }
      }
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
      state.shield = Math.max(state.shield, Math.round(spell.shield * (1 + (gear?.ward ?? 0) / 100)));
      owner.shieldEnds = this.time + SHIELD_SECONDS;
    };
    let stolen = 0;
    let dealt = 0;
    const damageTo = (body: Body) => spell.damage * (spell.shatter && (body.slow > 0 || body.frozen > 0) ? 2 : 1);
    /** Items make it heal more. They never make it hurt friends more, only less. */
    const healing = Math.round(spell.heal * (1 + (gear?.heal ?? 0) / 100));
    const steal = (lost: number) => { stolen += Math.max(0, Math.min(spell.drain, lost)); };

    for (const [id, wizard] of this.wizards) {
      const { player } = wizard;
      if (!player.alive || !touches(placed, player.x, player.y, WIZARD_R)) { continue; }
      if (id === by && !placed.self && fromCaster(placed.shape)) { continue; }
      const health = healing - this.dull(wizard, Math.round(damageTo(player) * (1 - (gear?.soft ?? 0) / 100)));
      const before = player.hp;
      chill(player);
      const pushed = push(id, player, 1);
      const soaked = this.hurtWizard(wizard, -health, true);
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
      if (!this.beasts.has(beast.id) || !touches(placed, body.x, body.y, MONSTERS[kind].radius)) { continue; }
      if (beast.id === by && !placed.self && fromCaster(placed.shape)) { continue; }
      // what someone started the campaign with is on their side: it bites monsters, and never helps them
      const start = caster?.player.start ?? "";
      const raw = damageTo(body) + biteOf(mix, start) + (gear?.turncoat ? healing : 0);
      const crit = raw > 0 && !!gear && Math.random() * 100 < gear.crit;
      const health = (start === "l" || gear?.turncoat ? 0 : healing) - Math.round(raw * force * (crit ? 2 + gear.critPower / 100 : 1));
      const before = state.hp;
      beast.by = by;
      chill(body);
      const pushed = push(beast.id, body, MONSTERS[kind].push);
      const soaked = this.soak(state, -health);
      hits.push([beast.id, health + soaked, pushed, soaked, crit]);
      if (crit) {
        if (gear.shiver > 0) { body.frozen = Math.max(body.frozen, gear.shiver); }
        this.trigger("crit", caster, body.x, body.y);
      }
      state.hp = Math.min(state.full, Math.max(0, before + health + soaked));
      steal(before - state.hp);
      dealt += Math.max(0, before - state.hp);
      if (start !== "s") { guard(beast, state); }
      if (caster) { caster.stats.monstersHealed += Math.max(0, state.hp - before); }
      if (state.hp <= 0) { this.removeBeast(beast, spell.drain > 0); }
    }

    if (gear) { stolen += Math.round((dealt * gear.leech) / 100); }
    if (caster?.player.alive && stolen > 0) {
      const gained = Math.min(stolen, caster.player.maxHp - caster.player.hp);
      caster.player.hp += gained;
      caster.stats.stolen += gained;
      if (gained > 0) { hits.push([by, gained, 0, 0]); }
    }
    const thief = this.beasts.get(by);
    if (thief) { thief.state.hp = Math.min(thief.state.full, thief.state.hp + stolen); }
    if (caster && spell.decoy) {
      this.removeZone(caster.decoy);
      caster.decoy = this.addZone("decoy", placed.cx, placed.cy, spell.decoy, WIZARD_R, by, caster.player);
    }
    // the scenery, before this spell raises more of it
    const blow = spell.damage + spell.push * 2 + spell.pull * 2;
    if (blow > 0) {
      for (const { id, x, y, r, hole } of [...this.solids]) {
        if (!hole && touches(placed, x, y, r)) { this.hurtProp(id, blow, !placed.self && fromCaster(placed.shape) ? placed.angle : Math.atan2(y - placed.cy, x - placed.cx), by); }
      }
    }
    if (caster?.player.alive && placed.self && spell.pull) { this.blink(caster.player, placed.angle, spell.pull); }
    if (spell.rocks) { this.raise(spell.rocks, placed, by); }
    if (spell.hole) { this.addHole(placed.cx, placed.cy, spell.hole, by); }
    if (spell.steam) { this.addZone("steam", placed.cx, placed.cy, STEAM_SECONDS, STEAM_RADIUS); }
    if (spell.ice) { this.addZone("ice", placed.cx, placed.cy, ICE_SECONDS, ICE_RADIUS); }
    for (const kind of ["flames", "garden"] as const) {
      if (!spell[kind]) { continue; }
      const radius = placed.self ? SELF_RADIUS : RADIUS[kind === "flames" ? "ball" : "ring"] * placed.size;
      this.addZone(kind, placed.cx, placed.cy, spell[kind], radius, by);
    }
    if (caster?.player.alive) {
      if (placed.self) { this.trigger("dash", caster, caster.player.x, caster.player.y); }
      this.trigger("cast", caster, placed.cx, placed.cy);
    }
    this.broadcast("cast", { ...placed, by, mix, hits } satisfies CastEvent);
    if (spell.zaps) {
      this.grands.zap({ x: placed.cx, y: placed.cy }, { by, monster: ZAP_DAMAGE, wizard: ZAP_DAMAGE, reach: ZAP_JUMP, jump: ZAP_JUMP, most: spell.zaps, skip: [by, ...hits.map(([id]) => id)] });
    }
  }

  /** Void on yourself: gone here, and back a few meters on, wherever there's room to stand. */
  private blink(player: Player, angle: number, distance: number) {
    for (let far = distance; far > 0.5; far -= 0.25) {
      const x = player.x + Math.cos(angle) * far;
      const y = player.y + Math.sin(angle) * far;
      if (!onLand(x, y, this.solids) || Math.hypot(x, y) < CAULDRON_R + WIZARD_R || this.solids.some((solid) => Math.hypot(solid.x - x, solid.y - y) < solid.r + WIZARD_R)) { continue; }
      player.x = x;
      player.y = y;
      return;
    }
  }

  // ---- scenery

  addProp(kind: PropKind, x: number, y: number, turn: number, seconds = Infinity, by: string | null = null): string {
    const id = `p${++this.ids}`;
    const { r, hp } = PROPS[kind];
    const prop = new Prop({ kind, x, y, r, turn, hp });
    this.state.props.set(id, prop);
    this.solids.push({ id, x, y, r, hole: kind === "hole" });
    this.propInfo.set(id, { hp, ends: this.time + seconds, by });
    return id;
  }

  private removeProp(id: string) {
    this.state.props.delete(id);
    this.propInfo.delete(id);
    this.solids = this.solids.filter((solid) => solid.id !== id);
  }

  /** `angle` is where the hit was going, and with it where a tree falls. */
  hurtProp(id: string, damage: number, angle: number, by: string | null) {
    const prop = this.state.props.get(id);
    if (!prop || prop.kind === "hole") { return; }
    const info = this.propInfo.get(id);
    info.hp -= damage;
    prop.hp = Math.max(0, Math.ceil(info.hp));
    if (info.hp > 0) { return; }
    const { x, y, turn } = prop;
    const kind = prop.kind as PropKind;
    const { breaks, falls } = PROPS[kind];
    this.removeProp(id);
    this.broadcast("break", { id, kind, x, y, turn, angle } satisfies BreakEvent);
    if (kind === "chest") { this.campaign.opened(x, y); }
    if (breaks) {
      const far = falls ?? 0;
      this.blasts.push({ kind: breaks, x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far, by, at: this.time + (falls ? FALL_SECONDS : CHAIN) });
    }
    const stats = this.wizards.get(by)?.stats;
    if (stats && kind !== "boulder") { stats.smashed++; }
  }

  /** Something flung hits what stands in its way. Returns whether there was anything. */
  private smash(body: Body, radius: number, by: string | null): boolean {
    const solid = this.solids.find(({ x, y, r, hole }) => !hole && Math.hypot(x - body.x, y - body.y) < r + radius + 0.05 && (x - body.x) * body.kx + (y - body.y) * body.ky > 0);
    if (solid) { this.hurtProp(solid.id, BONK_DAMAGE, Math.atan2(body.ky, body.kx), by); }
    return !!solid;
  }

  /** A row of boulders across the aim. On yourself, it's in front of you. */
  private raise(count: number, { self, x, y, cx, cy, angle }: Placed, by: string) {
    const [mx, my] = self ? [x + Math.cos(angle) * 1.6, y + Math.sin(angle) * 1.6] : [cx, cy];
    const { r } = PROPS.boulder;
    for (let i = 0; i < count; i++) {
      const aside = (i - (count - 1) / 2) * r * 2;
      const [px, py] = [mx - Math.sin(angle) * aside, my + Math.cos(angle) * aside];
      if (Math.hypot(px, py) < CAULDRON_R + r + 0.8 || !onLand(px, py, this.solids) || this.solids.some((solid) => Math.hypot(solid.x - px, solid.y - py) < solid.r)) { continue; }
      this.addProp("boulder", px, py, Math.random() * 6, BOULDER_SECONDS, by);
    }
    const all = [...this.state.props].filter(([, { kind }]) => kind === "boulder");
    for (const [id] of all.slice(0, Math.max(0, all.length - MAX_BOULDERS))) { this.removeProp(id); }
  }

  /** The ground gives way, never under the cauldron or on a dock. What stood there is gone. */
  addHole(x: number, y: number, seconds: number, by: string | null) {
    const { r } = PROPS.hole;
    const far = Math.hypot(x, y);
    if (far < CAULDRON_R + r + 1.6 || far > ISLAND_R - r - 0.3) { return; }
    for (const solid of [...this.solids]) {
      if (Math.hypot(solid.x - x, solid.y - y) > r + solid.r * 0.5) { continue; }
      if (solid.hole) { this.removeProp(solid.id); } else { this.hurtProp(solid.id, 999, Math.atan2(solid.y - y, solid.x - x), by); }
    }
    this.addProp("hole", x, y, 0, seconds, by);
  }

  private stepProps() {
    for (const [id, { ends }] of [...this.propInfo]) { if (this.time >= ends) { this.removeProp(id); } }
  }

  /** Walks around what's straight ahead, instead of into it. */
  steer(body: Body, dirX: number, dirY: number, radius: number): [number, number] {
    let [x, y] = [dirX, dirY];
    for (const solid of this.solids) {
      const dx = solid.x - body.x;
      const dy = solid.y - body.y;
      const room = solid.r + radius;
      const gap = Math.hypot(dx, dy) - room;
      const across = dy * dirX - dx * dirY;
      if (gap > 1.2 || dx * dirX + dy * dirY <= 0 || Math.abs(across) > room + 0.15) { continue; }
      const side = (across > 0 ? 1 : -1) * (1.2 - Math.max(0, gap)) * 1.6;
      x += dirY * side;
      y -= dirX * side;
    }
    const length = Math.max(1, Math.hypot(x, y));
    return [x / length, y / length];
  }

  addZone(kind: Zone["kind"], x: number, y: number, seconds: number, r: number, by: string | null = null, of?: Player): string {
    const id = `z${++this.ids}`;
    this.state.zones.set(id, new Zone({ kind, x, y, r, robe: of?.robe ?? 0, look: of?.look ?? "", by: kind in GRANDS ? by : "" }));
    this.zoneInfo.set(id, { ends: this.time + seconds, by, next: this.time + 0.5 });
    return id;
  }

  removeZone(id: string) {
    this.zoneInfo.delete(id);
    this.state.zones.delete(id);
  }

  /** An illusion that's hit goes off. */
  private popDecoy(id: string) {
    const zone = this.state.zones.get(id);
    if (!zone) { return; }
    this.blasts.push({ kind: "bang", x: zone.x, y: zone.y, by: this.zoneInfo.get(id).by, at: this.time + CHAIN });
    this.removeZone(id);
  }

  private stepZones() {
    for (const [id, info] of [...this.zoneInfo]) {
      const { kind, x, y, r } = this.state.zones.get(id);
      if ((kind === "flames" || kind === "garden") && this.time >= info.next) {
        info.next += 0.5;
        this.burst(kind, x, y, info.by, r);
      }
      if (kind === "star") {
        const finder = [...this.wizards.values()].find(({ player }) => player.alive && Math.hypot(player.x - x, player.y - y) < r);
        if (finder) { finder.wildEnds = this.time + WILD_SECONDS; this.removeZone(id); continue; }
      }
      if (this.time >= info.ends) { this.removeZone(id); }
    }
  }

  // ---- experience and items

  /** Everything about a wizard that follows from what they wear. Tells the player, and saves it. */
  private dress(id: string, wizard: Wizard, save = true) {
    const { hero, player } = wizard;
    wizard.gear = totalsOf(hero);
    player.look = lookOf(hero);
    player.maxHp = healthOf(wizard.gear);
    player.hp = Math.min(player.hp, player.maxHp);
    player.speed = speedOf(wizard.gear);
    this.showLevel(wizard);
    this.clients.getById(id)?.send("hero", hero);
    if (save) { this.save(wizard); }
  }
  private showLevel({ hero, player }: Wizard) {
    player.level = hero.level;
    player.xp = hero.level === MAX_LEVEL ? 100 : Math.floor((hero.xp / xpFor(hero.level)) * 100);
  }
  private save(wizard: Wizard) {
    wizard.stale = false;
    saveRoster(wizard.account, wizard.roster);
  }
  /** Experience comes all the time, so it's saved every few seconds. Everything else is saved right away. */
  private stepSaves() {
    if (this.time < this.nextSave) { return; }
    this.nextSave = this.time + 3;
    for (const wizard of this.wizards.values()) { if (wizard.stale) { this.save(wizard); } }
  }

  /** Experience for everyone. */
  reward(xp: number) {
    for (const [id, wizard] of this.wizards) {
      wizard.stale = true;
      if (learn(wizard.hero, xp * (1 + wizard.gear.learn / 100)) === 0) { this.showLevel(wizard); continue; }
      this.dress(id, wizard);
      if (wizard.player.alive) { wizard.player.hp = wizard.player.maxHp; }
      this.clients.getById(id)?.send("got", { level: wizard.hero.level } satisfies GotEvent);
    }
  }

  /** How much more than an ordinary wizard they hurt monsters, with the elements that are in it. */
  private forceOf({ gear, player, grudgeEnds }: Wizard, mix: string): number {
    let more = gear.power + (gear.bulk * player.maxHp) / 10;
    for (const element of new Set(mix)) { more += gear[`p_${element}`]; }
    if (player.hp < player.maxHp * 0.4) { more += gear.candle; }
    if (player.shield > 0) { more += gear.umbrella; }
    if (this.time < grudgeEnds) { more += gear.grudge; }
    return 1 + more / 100;
  }

  /** What items do by themselves. They never hurt wizards. */
  private trigger(when: Moment, wizard: Wizard, x: number, y: number) {
    const by = [...this.wizards].find(([, each]) => each === wizard)?.[0] ?? null;
    const does: Record<Deed, () => void> = {
      bang: () => burst("bang"), shards: () => burst("shards"), souls: () => burst("souls"), thunder: () => burst("thunder"),
      heal: () => { if (wizard.player.alive) { wizard.player.hp = Math.min(wizard.player.maxHp, wizard.player.hp + 10); } },
      shield: () => {
        wizard.player.shield = Math.max(wizard.player.shield, Math.round(20 * (1 + wizard.gear.ward / 100)));
        wizard.shieldEnds = this.time + SHIELD_SECONDS;
      },
      star: () => { wizard.grandReady -= 2; },
      wild: () => { wizard.wildEnds = Math.max(wizard.wildEnds, this.time + 3); },
      bones: () => this.allies.summon("bones", by, x, y),
      decoy: () => {
        this.removeZone(wizard.decoy);
        wizard.decoy = this.addZone("decoy", x, y, 3, WIZARD_R, by, wizard.player);
      },
    };
    const burst = (kind: BurstKind) => this.blasts.push({ kind, x, y, by, at: this.time + CHAIN, gentle: true });
    for (const id of MOMENTS[when]) { if (Math.random() * 100 < wizard.gear[id]) { does[MODS[id].does](); } }
  }

  dropLoot(x: number, y: number, luck = 0, least = 0) {
    const inland = Math.min(1, (ISLAND_R - 2) / Math.max(1, Math.hypot(x, y)));
    const id = `l${++this.ids}`;
    this.state.loot.set(id, new Loot({ kind: ITEM_KINDS[Math.floor(Math.random() * ITEM_KINDS.length)], rarity: rollRarity(Math.random, luck, least), x: x * inland, y: y * inland }));
    this.lootEnds.set(id, this.time + LOOT_SECONDS);
  }
  private stepLoot() {
    for (const [id, loot] of [...this.state.loot]) {
      if ([...this.wizards.values()].some(({ player }) => player.alive && Math.hypot(player.x - loot.x, player.y - loot.y) < LOOT_RADIUS)) { this.take(loot); } else if (this.time < this.lootEnds.get(id)) { continue; }
      this.state.loot.delete(id);
      this.lootEnds.delete(id);
    }
  }
  /** Everyone gets one of that kind, rolled for them: there's nothing to fight over. */
  private take({ kind, rarity }: Loot) {
    for (const [id, wizard] of this.wizards) {
      const item = stash(wizard.hero, makeItem(Math.random, kind as ItemKind, rarity, wizard.hero.level));
      this.dress(id, wizard);
      this.clients.getById(id)?.send("got", { item } satisfies GotEvent);
    }
  }
  private collect() {
    for (const loot of this.state.loot.values()) { this.take(loot); }
    this.clearLoot();
  }
  private clearLoot() {
    this.state.loot.clear();
    this.lootEnds.clear();
  }

  // ---- everything else that hurts

  private stepBlasts() {
    for (const blast of this.blasts.filter(({ at }) => this.time >= at)) {
      this.blasts.splice(this.blasts.indexOf(blast), 1);
      this.burst(blast.kind, blast.x, blast.y, blast.by, undefined, blast.gentle);
      if (this.state.phase === "lost") { return; }
    }
  }

  /** Hits everyone in a circle, like spells do. `by` is the wizard who started it, if anyone did. */
  burst(kind: BurstKind, x: number, y: number, by: string | null, r = BURSTS[kind].radius, gentle = false) {
    const rule = BURSTS[kind];
    const hits: Hit[] = [];
    const fling = (body: Body, distance: number) => {
      const far = Math.hypot(body.x - x, body.y - y);
      if (distance > 0 && far > 0.05) { shove(body, (body.x - x) / far, (body.y - y) / far, distance); }
      return distance;
    };
    const starter = this.wizards.get(by);
    const stats = starter?.stats;
    for (const [id, wizard] of this.wizards) {
      const { player } = wizard;
      if (gentle || !player.alive || Math.hypot(player.x - x, player.y - y) > r + WIZARD_R) { continue; }
      const before = player.hp;
      const damage = this.dull(wizard, rule.wizard);
      const soaked = this.hurtWizard(wizard, damage, true);
      if (rule.slow) { player.slow = Math.max(player.slow, rule.slow); }
      const push = fling(player, rule.push);
      hits.push([id, rule.wizard < 0 ? player.hp - before : soaked - damage, push, soaked]);
      if (stats && id !== by) {
        stats.burned += Math.max(0, before - player.hp);
        stats.healed += Math.max(0, player.hp - before);
      }
    }
    for (const beast of [...this.beasts.values()]) {
      const { body } = beast;
      if (!this.beasts.has(beast.id) || Math.hypot(body.x - x, body.y - y) > r + MONSTERS[beast.kind].radius) { continue; }
      if ((rule.monster === 0 && rule.push === 0) || (kind === "garden" && starter?.player.start === "l")) { continue; }
      if (rule.slow) { body.slow = Math.max(body.slow, rule.slow); }
      const push = fling(body, rule.push * MONSTERS[beast.kind].push);
      const [health, soaked] = this.hurtBeast(beast, rule.monster, by, kind === "souls" || kind === "crush", BURST_ELEMENTS[kind]);
      hits.push([beast.id, health, push, soaked]);
    }
    if (rule.monster > 0) {
      for (const solid of [...this.solids]) {
        if (!solid.hole && Math.hypot(solid.x - x, solid.y - y) <= r + solid.r) { this.hurtProp(solid.id, rule.monster, Math.atan2(solid.y - y, solid.x - x), by); }
      }
    }
    if (kind === "goo" || kind === "popper") { this.allies.splash(x, y, r, rule.wizard); }
    if (kind === "goo") {
      for (const [id, zone] of [...this.state.zones]) {
        if (zone.kind === "decoy" && Math.hypot(zone.x - x, zone.y - y) <= r + WIZARD_R) { this.popDecoy(id); }
      }
    }
    if (!TICKING.includes(kind) || hits.some(([, health, , soaked]) => health !== 0 || soaked > 0)) {
      this.broadcast("boom", { kind, x, y, r, hits } satisfies BoomEvent);
    }
    if (rule.cauldron > 0 && Math.hypot(x, y) <= r + CAULDRON_R) { this.hurtCauldron(null, rule.cauldron); }
  }

  /** Returns the change in health, and what its shield took. */
  hurtBeast(beast: Beast, damage: number, by: string | null, souls = false, element = ""): [number, number] {
    const { state } = beast;
    const wizard = this.wizards.get(by);
    if (wizard && damage > 0) { damage = Math.round(damage * this.forceOf(wizard, element)); }
    const before = state.hp;
    const soaked = this.soak(state, damage);
    state.hp = Math.min(state.full, Math.max(0, before - damage + soaked));
    if (by && damage > 0) { beast.by = by; }
    if (state.hp === 0) { this.removeBeast(beast, souls); }
    return [state.hp === 0 ? soaked - damage : state.hp - before, soaked];
  }

  /** A flung monster runs into something, or a flung wizard into a monster: that hurts the monsters. */
  private bonk(beast: Beast) {
    const { body } = beast;
    if (this.time < beast.bonks) { return; }
    const { radius, push } = MONSTERS[beast.kind];
    const near = (x: number, y: number, r: number) => Math.hypot(body.x - x, body.y - y) < radius + r + 0.05;
    const fast = (kx: number, ky: number) => Math.hypot(body.kx - kx, body.ky - ky) > BONK_SPEED;
    const hits: Hit[] = [];
    const hit = (other: Beast, by: string | null) => {
      other.bonks = this.time + 0.5;
      const [health, soaked] = this.hurtBeast(other, BONK_DAMAGE, by);
      hits.push([other.id, health, 0, soaked]);
    };
    for (const [id, { player }] of this.wizards) {
      if (!player.alive || Math.hypot(player.kx, player.ky) < BONK_SPEED || !fast(player.kx, player.ky) || !near(player.x, player.y, WIZARD_R)) { continue; }
      const speed = Math.hypot(player.kx, player.ky);
      shove(body, player.kx / speed, player.ky / speed, 2 * push);
      hit(beast, id);
      break;
    }
    if (hits.length === 0 && fast(0, 0)) {
      const other = [...this.beasts.values()].find((each) => each !== beast && this.time >= each.bonks
        && near(each.body.x, each.body.y, MONSTERS[each.kind].radius) && fast(each.body.kx, each.body.ky));
      if (other) {
        const speed = Math.hypot(body.kx, body.ky);
        shove(other.body, body.kx / speed, body.ky / speed, 1.5 * MONSTERS[other.kind].push);
        hit(other, beast.by);
        hit(beast, beast.by);
      } else if ((near(0, 0, CAULDRON_R) && body.x * body.kx + body.y * body.ky < 0) || this.smash(body, radius, beast.by)) {
        body.kx *= -0.4;
        body.ky *= -0.4;
        hit(beast, beast.by);
      }
    }
    if (hits.length > 0) { this.broadcast("boom", { kind: "bonk", x: body.x, y: body.y, r: 0, hits } satisfies BoomEvent); }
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
    const levels = [...this.wizards.values()].reduce((sum, { hero }) => sum + hero.level, 0) / Math.max(1, this.wizards.size);
    const full = Math.round((MONSTERS[kind].hp + (kind === "boss" ? BOSS_HP_EACH * Math.max(0, this.wizards.size - 1) : 0)) * (1 + TOUGHER * Math.max(0, levels - 1)));
    const state = new Monster({ kind, hp: full, full, shield: 0, x, y, slowed: false, frozen: false, windup: false, lost: false });
    const beast: Beast = {
      id, state, kind, body: { x, y, vx: 0, vy: 0, kx: 0, ky: 0, slow: 0, frozen: 0, dizzy: 0, ice: false },
      lands: FAR, rests: 0, shieldEnds: 0, by: null, wander: Math.random() * Math.PI * 2,
      bonks: 0, leap: null, nextLeap: this.time + LEAP_EVERY, calls: 0, home: null, angry: false, stunned: -FAR,
    };
    this.beasts.set(id, beast);
    this.state.monsters.set(id, state);
    return beast;
  }

  /** `souls`: Death beat it. */
  removeBeast(beast: Beast, souls = false) {
    if (!this.beasts.delete(beast.id)) { return; }
    this.state.monsters.delete(beast.id);
    this.state.left = Math.max(0, this.state.left - 1);
    const killer = this.wizards.get(beast.by);
    const { body, by } = beast;
    if (killer) {
      killer.stats.kills++;
      this.reward(XP[beast.kind]);
      this.trigger("kill", killer, body.x, body.y);
      if (Math.random() < DROPS[beast.kind] * (1 + killer.gear.luck / 100)) { this.dropLoot(body.x, body.y, killer.gear.luck); }
      if (beast.kind === "boss" || beast.kind === "archmage") {
        this.dropLoot(body.x + 1, body.y, killer.gear.luck, 2);
        this.dropLoot(body.x - 1, body.y, killer.gear.luck, 1);
      }
    }

    if (onLand(body.x, body.y, this.solids)) { // whatever goes over the edge fizzles out
      const chain = (kind: BurstKind) => this.blasts.push({ kind, x: body.x, y: body.y, by, at: this.time + CHAIN });
      if (beast.kind === "popper") { chain("popper"); }
      if (body.slow > 0 || body.frozen > 0) { chain("shards"); }
      if (souls) { chain("souls"); }
    }
    if (--this.starIn <= 0) {
      this.starIn = 7 + 3 * this.wizards.size;
      const inland = Math.min(1, (ISLAND_R - 3) / Math.hypot(body.x, body.y));
      this.addZone("star", body.x * inland, body.y * inland, STAR_SECONDS, STAR_RADIUS);
    }
    this.campaign?.beaten(beast);
    if (beast.kind === "boss" || beast.kind === "archmage") { // without him, nobody else wants to stay
      this.packs = [];
      for (const other of [...this.beasts.values()]) { this.removeBeast(other); }
      this.blasts = [];
      this.state.left = 0;
    }
  }

  /** The nearest illusion, or the nearest wizard if there's none around. */
  private prey(x: number, y: number, extra: number, sight: number): { id: string; x: number; y: number } | null {
    let best: { id: string; x: number; y: number } | null = null;
    let range = Math.max(DECOY_RANGE, sight) + extra;
    const consider = (id: string, at: { x: number; y: number }) => {
      const distance = Math.hypot(at.x - x, at.y - y);
      if (distance <= range) { best = { id, x: at.x, y: at.y }; range = distance; }
    };
    for (const [id, zone] of this.state.zones) { if (zone.kind === "decoy") { consider(id, zone); } }
    for (const { id, body } of this.allies.targets(true)) { consider(id, body); }
    if (best) { return best; }
    range = sight + extra;
    for (const [id, { player }] of this.wizards) { if (player.alive) { consider(id, player); } }
    for (const { id, body } of this.allies.targets(false)) { consider(id, body); }
    return best;
  }

  private stepBeasts(dt: number) {
    for (const beast of [...this.beasts.values()]) {
      if (!this.beasts.has(beast.id)) { continue; }
      this.bonk(beast);
      if (!this.beasts.has(beast.id)) { continue; }
      const { body, state, kind } = beast;
      const { speed, radius, windup } = MONSTERS[kind];
      let { reach, sight } = MONSTERS[kind];
      if (beast.home) { sight = this.campaign.sight(beast); }
      if (kind === "archmage") {
        this.campaign.stepBoss(beast);
        reach = this.campaign.reach();
      }
      if (kind === "boss" && this.stepBoss(beast)) {
        if (this.state.phase === "lost") { return; }
        continue;
      }
      body.ice = this.inZone("ice", body.x, body.y);
      if (this.time >= beast.shieldEnds) { state.shield = 0; }
      const lost = body.dizzy > 0 || this.inZone("steam", body.x, body.y);

      const chased = lost ? null : this.prey(body.x, body.y, kind === "boss" ? radius : 0, sight);
      if (beast.home) { beast.angry = !!chased; }
      const idle = !chased && beast.home;
      const targetX = chased?.x ?? beast.home?.x ?? 0;
      const targetY = chased?.y ?? beast.home?.y ?? 0;
      const gap = Math.hypot(targetX - body.x, targetY - body.y) - radius - (chased ? this.allies.radius(chased.id) ?? WIZARD_R : CAULDRON_R);

      let dirX = 0;
      let dirY = 0;
      if (lost || body.frozen > 0) {
        if (kind === "archmage" && beast.lands < FAR) { this.campaign.interrupted(); }
        beast.lands = FAR;
        if (lost) {
          beast.wander += (Math.random() - 0.5) * 0.8;
          dirX = Math.cos(beast.wander) * 0.5;
          dirY = Math.sin(beast.wander) * 0.5;
        }
      } else if (idle && kind !== "archmage") {
        beast.lands = FAR;
        const distance = Math.hypot(targetX - body.x, targetY - body.y);
        if (distance > 0.8) { [dirX, dirY] = this.steer(body, ((targetX - body.x) / distance) * 0.5, ((targetY - body.y) / distance) * 0.5, radius); }
      } else if (beast.lands < FAR) {
        if (this.time >= beast.lands) {
          beast.lands = FAR;
          beast.rests = this.time + MONSTERS[kind].rest;
          this.strike(beast, chased, gap);
          if (this.state.phase === "lost") { return; }
          if (!this.beasts.has(beast.id)) { continue; }
        }
      } else if (kind === "archmage" && !chased) {
        // he waits for them to come back
      } else if (gap > reach) {
        const distance = Math.hypot(targetX - body.x, targetY - body.y);
        dirX = (targetX - body.x) / distance;
        dirY = (targetY - body.y) / distance;
        if (kind !== "boss") { [dirX, dirY] = this.steer(body, dirX, dirY, radius); }
      } else if (this.time >= beast.rests) {
        beast.lands = this.time + windup;
        if (kind === "archmage") { this.campaign.aim(beast, chased, windup); }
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
      // he walks through what others walk around
      if (kind === "boss") {
        for (const { id, x, y, r } of [...this.solids]) { if (Math.hypot(x - body.x, y - body.y) < r + radius) { this.hurtProp(id, 999, Math.atan2(y - body.y, x - body.x), null); } }
      } else {
        for (const { id, x, y, r } of this.solids) {
          if (this.state.props.get(id)?.kind === "boulder" && Math.hypot(x - body.x, y - body.y) < r + radius + 0.08) { this.hurtProp(id, 10 * dt, Math.atan2(y - body.y, x - body.x), null); break; }
        }
      }
      const solids = kind === "boss" ? [] : this.solids;
      moveBody(body, dirX / length, dirY / length, speed, radius, dt, solids);

      state.x = body.x;
      state.y = body.y;
      state.slowed = body.slow > 0;
      state.frozen = body.frozen > 0;
      state.windup = beast.lands < FAR;
      state.lost = lost;
      if (!onLand(body.x, body.y, solids)) { if (kind === "archmage") { this.campaign.fell(beast); } else { this.removeBeast(beast); } }
    }
  }

  /** His calls for help and his jumps. Returns whether he's in the air. */
  private stepBoss(beast: Beast): boolean {
    const { body, state } = beast;
    if (beast.calls < 2 && state.hp < (state.full * (2 - beast.calls)) / 3) {
      beast.calls++;
      const pack = helpers(Math.max(1, this.wizards.size));
      this.packs.unshift(pack);
      this.state.left += pack.kinds.length;
      this.state.docks = 0;
      this.nextPack = this.time + WARNING;
      beast.nextLeap = Math.min(beast.nextLeap, this.time + 1.5);
      this.broadcast("roar", beast.id);
    }
    if (!beast.leap) {
      if (this.time < beast.nextLeap || beast.lands < FAR || body.frozen > 0 || body.dizzy > 0) { return false; }
      const targets = [...this.wizards.values()].filter(({ player }) => player.alive && Math.hypot(player.x - body.x, player.y - body.y) > SLAM_RADIUS);
      if (targets.length === 0) { return false; }
      const { player } = targets[Math.floor(Math.random() * targets.length)];
      const inland = Math.min(1, (ISLAND_R - 2) / Math.hypot(player.x, player.y));
      beast.leap = { x: body.x, y: body.y, toX: player.x * inland, toY: player.y * inland, starts: this.time };
      // angrier every time he's called for help
      beast.nextLeap = this.time + LEAP_EVERY - 2 * beast.calls;
      this.broadcast("threat", { kind: "leap", by: beast.id, x: beast.leap.toX, y: beast.leap.toY, r: SLAM_RADIUS, seconds: LEAP_SECONDS } satisfies ThreatEvent);
    }
    const { x, y, toX, toY, starts } = beast.leap;
    const t = Math.min(1, (this.time - starts) / LEAP_SECONDS);
    body.x = state.x = x + (toX - x) * t;
    body.y = state.y = y + (toY - y) * t;
    body.kx = body.ky = 0;
    if (t === 1) {
      beast.leap = null;
      beast.rests = this.time + MONSTERS.boss.rest;
      this.strike(beast, null, 0);
    }
    return true;
  }

  /** An attack lands: on whoever is around a boss, or on the one target if it's still close. */
  private strike(beast: Beast, prey: { id: string; x: number; y: number } | null, gap: number) {
    const target = prey?.id ?? null;
    const { damage, reach } = MONSTERS[beast.kind];
    const { x, y } = beast.body;
    if (beast.kind === "archmage") {
      this.campaign.strike(beast);
    } else if (beast.kind === "popper") {
      this.removeBeast(beast);
    } else if (beast.kind === "spitter") {
      const to = { x: prey?.x ?? 0, y: prey?.y ?? 0 };
      this.blasts.push({ kind: "goo", ...to, by: null, at: this.time + GOO_SECONDS });
      this.broadcast("threat", { kind: "goo", by: beast.id, ...to, r: BURSTS.goo.radius, seconds: GOO_SECONDS } satisfies ThreatEvent);
    } else if (beast.kind === "boss") {
      for (const [id, wizard] of this.wizards) {
        if (!wizard.player.alive || Math.hypot(wizard.player.x - x, wizard.player.y - y) > SLAM_RADIUS + WIZARD_R) { continue; }
        const soaked = this.hurtWizard(wizard, damage);
        this.broadcast("strike", { by: beast.id, target: id, damage: this.dull(wizard, damage) - soaked, soaked } satisfies StrikeEvent);
      }
      for (const [id, zone] of [...this.state.zones]) {
        if (zone.kind === "decoy" && Math.hypot(zone.x - x, zone.y - y) <= SLAM_RADIUS + WIZARD_R) { this.popDecoy(id); }
      }
      this.allies.splash(x, y, SLAM_RADIUS, damage);
      for (const solid of [...this.solids]) {
        if (!solid.hole && Math.hypot(solid.x - x, solid.y - y) < SLAM_RADIUS + solid.r) { this.hurtProp(solid.id, 60, Math.atan2(solid.y - y, solid.x - x), null); }
      }
      this.broadcast("slam", { x, y });
      if (Math.hypot(x, y) <= SLAM_RADIUS + CAULDRON_R) { this.hurtCauldron(beast.id, damage); }
    } else if (gap <= reach + 0.4) {
      if (target === null) { this.hurtCauldron(beast.id, damage); return; }
      if (this.allies.hurt(target, damage)) {
        this.broadcast("strike", { by: beast.id, target, damage, soaked: 0 } satisfies StrikeEvent);
        return;
      }
      const wizard = this.wizards.get(target);
      const soaked = wizard ? this.hurtWizard(wizard, damage) : 0;
      this.broadcast("strike", { by: beast.id, target, damage: wizard ? this.dull(wizard, damage) - soaked : 0, soaked } satisfies StrikeEvent);
      if (!wizard) { this.popDecoy(target); }
      if (soaked > 0) {
        const push = BOUNCE * MONSTERS[beast.kind].push;
        const far = Math.max(0.01, Math.hypot(x - prey.x, y - prey.y));
        shove(beast.body, (x - prey.x) / far, (y - prey.y) / far, push);
        beast.by = target;
        this.broadcast("boom", { kind: "bounce", x, y, r: 0, hits: [[beast.id, 0, push, 0]] } satisfies BoomEvent);
      }
    }
  }

  hurtCauldron(by: string | null, damage: number) {
    if (this.state.cauldron === 0) { return; }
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
    if (THEMES[state.theme].icy && this.time >= this.nextIce) {
      this.nextIce = this.time + 2.5;
      const angle = Math.random() * Math.PI * 2;
      const far = 4 + Math.random() * 8;
      this.addZone("ice", Math.cos(angle) * far, Math.sin(angle) * far, ICE_SECONDS * 2, ICE_RADIUS);
    }
    if (this.packs.length > 0) {
      // with nobody left to fight, the next pack hurries up
      if (this.beasts.size === 0) { this.nextPack = Math.min(this.nextPack, this.time + WARNING); }
      if (state.docks === 0 && this.time >= this.nextPack - WARNING) { state.docks = this.pickDocks(this.packs[0].docks); }
      if (this.time >= this.nextPack) { this.land(this.packs.shift()); }
    } else if (this.beasts.size === 0) {
      this.remember();
      this.reward(WAVE_XP * state.wave);
      this.dropLoot(0, 3);
      if (state.wave === WAVES) { this.finish("won"); } else {
        state.cauldron = Math.min(CAULDRON_HP, state.cauldron + CAULDRON_MEND);
        this.rest(state.wave + 1);
      }
    }
  }

  /** Everyone here survived one more wave, which is what unlocks elements. */
  private remember() {
    const done = new Map<string, number>();
    for (const { account, player } of this.wizards.values()) {
      if (!done.has(account)) {
        // from the database, because they may be playing somewhere else too
        const saved = loadPlayer<Saved>(account);
        done.set(account, (saved?.waves ?? 0) + 1);
        savePlayer(account, { ...saved, waves: done.get(account) } satisfies Saved);
      }
      player.waves = done.get(account);
      player.known = unlocked(player.waves, loadPlayer<Saved>(account)?.mastered ?? "");
    }
  }

  private pickDocks(count: Pack["docks"]): number {
    const first = Math.floor(Math.random() * 4);
    return count === 4 ? 0b1111 : count === 2 ? (first % 2 ? 0b1010 : 0b0101) : 1 << first;
  }

  private land({ kinds }: Pack) {
    const docks = [0, 1, 2, 3].filter((dock) => this.state.docks & (1 << dock));
    for (const [i, kind] of kinds.entries()) {
      const angle = docks[i % docks.length] * (Math.PI / 2);
      const aside = kind === "boss" ? 0 : (Math.random() - 0.5) * 1.8;
      const along = DOCK_END - 0.8 - (kind === "boss" ? 0 : Math.random() * 3);
      this.addBeast(kind, Math.cos(angle) * along - Math.sin(angle) * aside, Math.sin(angle) * along + Math.cos(angle) * aside);
    }
    this.state.docks = 0;
    this.nextPack = this.time + PACK_GAP;
  }

  startWave() {
    const { state } = this;
    this.packs = packsOf(state.theme, state.wave, Math.max(1, this.wizards.size));
    this.nextPack = this.time + 1;
    state.left = this.packs.reduce((sum, { kinds }) => sum + kinds.length, 0);
    state.countdown = 0;
    state.phase = "wave";
  }

  finish(phase: "won" | "lost") {
    this.state.phase = phase;
    // the winners take everything that's lying around
    if (phase === "won") { this.collect(); } else { this.clearLoot(); }
    for (const wizard of this.wizards.values()) { if (wizard.stale) { this.save(wizard); } }
    this.shots = [];
    this.echoes = [];
    this.blasts = [];
    for (const { title, detail, wizard } of giveAwards([...this.wizards.values()])) {
      this.state.awards.push(new Award({ title, detail, name: wizard.player.name, look: wizard.player.look }));
    }
  }
}
