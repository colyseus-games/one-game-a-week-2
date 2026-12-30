import type { ActEvent } from "../rooms/allies.js";
import type { GrandEvent, ZapEvent } from "../rooms/grands.js";
import { isSummon } from "../shared/allies.js";
import { isWooden } from "./scenery.js";
import type { BoomEvent, BreakEvent, CastEvent, ShotEvent, ThreatEvent } from "../rooms/MyRoom.js";
import type { MonsterKind } from "../shared/constants.js";
import { GRANDS } from "../shared/grands.js";
import { ELEMENTS, ELEMENT_RULES, FANS, JET_LENGTH, fromCaster, solve, type Shape } from "../shared/spells.js";
import { device } from "./device.js";
import baked from "./sounds.json";

/*
 * Every sound comes from a place on the island: it's heard from the side it's on, quieter and duller the further away.
 * The ears are our wizard's. Sounds are baked by scripts/sound/bake.py, which also decides how loud they are.
 */
export type SoundName = keyof typeof baked.variants;
/** What a monster says, and its last word. A wizard sounds like one. */
export const voiceOf = (kind: MonsterKind): SoundName => (kind === "archmage" ? "roar" : `say_${kind}`);
export const lastWordOf = (kind: MonsterKind): SoundName => (kind === "archmage" ? "die_boss" : `die_${kind}`);
export type LoopName = keyof typeof baked.loops;
interface Spot { x: number; z: number; }
interface Options {
  gain?: number;
  /** Speed, and with it pitch. */
  rate?: number;
  /** Seconds from now. */
  delay?: number;
  /** It moves there while it plays. */
  to?: Spot; seconds?: number;
}
interface Voice { source: AudioBufferSourceNode; volume: GainNode; muffle: BiquadFilterNode; panner: PannerNode | null; }

/** More at once is only noise, and slow on phones. */
const MOST = 32;
const MOST_ALIKE = 4;
/** Seconds between two of the same: closer together, they'd only be louder. */
const APART = 0.045;
/** How far above the ground the ears are. It keeps sounds from jumping from one side to the other close by. */
const EARS = 2.5;
const MUTED = "muted";

const BOOMS: Record<BoomEvent["kind"], SoundName | null> = {
  popper: "popper", goo: "goo", shards: "shards", souls: "souls", bang: "bang", flames: null, garden: null, meteor: "meteor", whirl: "whirl",
  frostbite: null, deepfreeze: "deepfreeze", gnaw: null, crush: "crush", drop: "drop", dawn: "dawn", bonk: "bonk", bounce: "bounce",
  timber: "drop", thunder: "zap", rubble: null, spores: "bounce", egg: "boom_f", snowball: "shards", trick: "hit", stomp: "slam",
};
/** Those that would drown the rest at their usual loudness. */
const QUIET: Partial<Record<BoomEvent["kind"], number>> = { timber: 0.6, egg: 0.4, snowball: 0.35, stomp: 0.45, spores: 0.7 };
/** What goes on for as long as a zone does. */
const ZONES: Partial<Record<string, LoopName>> = {
  steam: "loop_steam", flames: "loop_flames", garden: "loop_garden", star: "loop_star", hail: "loop_hail", twister: "loop_twister",
  blizzard: "loop_blizzard", cloud: "loop_cloud", abyss: "loop_abyss", beam: "loop_beam",
  volcano: "loop_hail", nothing: "loop_abyss", portal: "loop_abyss",
};
const MAIN = Object.fromEntries(ELEMENTS.map((element) => [ELEMENT_RULES[element].shape, element])) as Partial<Record<Shape, string>>;

const remembered = () => { try { return localStorage.getItem(MUTED) === "1"; } catch { return false; } };

export function createSounds(button: HTMLButtonElement) {
  const context = new AudioContext({ latencyHint: "interactive" });
  const master = context.createGain();
  // keeps a big fight from clipping
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -14;
  limiter.ratio.value = 8;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.18;
  // what's too quick for the limiter bends instead
  const soft = context.createWaveShaper();
  soft.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.5) * 0.95);
  const trim = context.createGain();
  trim.gain.value = 0.7;
  master.connect(limiter).connect(trim).connect(soft).connect(context.destination);

  const buffers = new Map<string, AudioBuffer>();
  const load = async (file: string) => {
    const response = await fetch(`assets/sounds/${file}.mp3`);
    buffers.set(file, await context.decodeAudioData(await response.arrayBuffer()));
  };
  const files = [...Object.entries(baked.variants).flatMap(([name, count]) => Array.from({ length: count }, (_, i) => `${name}_${i}`)), ...Object.keys(baked.loops)];
  // the game starts without them, and one that fails stays silent
  for (const file of files) { load(file).catch((e) => console.warn(`No sound ${file}`, e)); }

  let muted = remembered();
  const showMuted = () => {
    master.gain.setTargetAtTime(muted ? 0 : 1, context.currentTime, 0.02);
    button.setAttribute("aria-pressed", String(muted));
    button.setAttribute("aria-label", muted ? "Turn sound on" : "Turn sound off");
  };
  const toggle = () => {
    muted = !muted;
    try { localStorage.setItem(MUTED, muted ? "1" : "0"); } catch { /* it's only forgotten */ }
    showMuted();
  };
  showMuted();
  button.addEventListener("click", () => { button.blur(); toggle(); });
  addEventListener("keydown", (e) => { if (e.code === "KeyM" && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { toggle(); } });

  // browsers only allow sound after a click, tap or key, and phones take it away again after a call
  const wake = async () => { if (context.state !== "running" && !document.hidden) { await context.resume().catch(() => {}); } };
  for (const type of ["keydown", "pointerdown", "pointerup", "touchend", "click"]) { addEventListener(type, wake, { capture: true }); }
  document.addEventListener("visibilitychange", () => { if (document.hidden) { context.suspend().catch(() => {}); } else { wake(); } });

  const ears = { x: 0, z: 0 };
  const { listener } = context;
  // from above and looking north, like the camera, so left on the screen is left
  if (listener.forwardX) {
    listener.forwardX.value = 0; listener.forwardY.value = 0; listener.forwardZ.value = -1;
    listener.upX.value = 0; listener.upY.value = 1; listener.upZ.value = 0;
  } else { listener.setOrientation(0, 0, -1, 0, 1, 0); }

  const playing = new Map<string, number>();
  const last = new Map<string, number>();
  let voices = 0;

  /** Air takes the high notes first. */
  const clarity = ({ x, z }: Spot) => Math.max(1200, 20000 * Math.exp(-Math.max(0, Math.hypot(x - ears.x, z - ears.z) - 6) / 8));

  function voice(buffer: AudioBuffer, at: Spot | null, gain: number): Voice {
    const source = context.createBufferSource();
    source.buffer = buffer;
    const volume = context.createGain();
    volume.gain.value = gain;
    const muffle = context.createBiquadFilter();
    muffle.type = "lowpass";
    muffle.frequency.value = at ? clarity(at) : 20000;
    source.connect(muffle).connect(volume);
    let panner: PannerNode | null = null;
    if (at) {
      panner = new PannerNode(context, {
        // the one that sounds like real ears is a lot of work for a phone
        panningModel: device.touch ? "equalpower" : "HRTF",
        distanceModel: "inverse", refDistance: 5, rolloffFactor: 1.2, positionX: at.x, positionY: 0.5, positionZ: at.z,
      });
      volume.connect(panner).connect(master);
    } else { volume.connect(master); }
    return { source, volume, muffle, panner };
  }

  /** Without a place, it's in the player's head. Returns how to stop it early. */
  function play(name: SoundName, at: Spot | null = null, { gain = 1, rate = 1, delay = 0, to, seconds = 0.5 }: Options = {}): (() => void) | null {
    const buffer = buffers.get(`${name}_${Math.floor(Math.random() * baked.variants[name])}`);
    const start = context.currentTime + delay;
    // what happened while nobody could listen isn't worth telling later
    if (!buffer || context.state !== "running" || voices >= MOST || (playing.get(name) ?? 0) >= MOST_ALIKE || Math.abs(start - (last.get(name) ?? -1)) < APART) { return null; }
    last.set(name, start);
    playing.set(name, (playing.get(name) ?? 0) + 1);
    voices++;
    const { source, volume, panner } = voice(buffer, at, gain);
    // never twice quite the same
    source.playbackRate.value = rate * (at ? 0.94 + Math.random() * 0.12 : 1);
    if (panner && to) {
      panner.positionX.setValueAtTime(at.x, start);
      panner.positionZ.setValueAtTime(at.z, start);
      panner.positionX.linearRampToValueAtTime(to.x, start + seconds);
      panner.positionZ.linearRampToValueAtTime(to.z, start + seconds);
    }
    source.onended = () => {
      playing.set(name, playing.get(name) - 1);
      voices--;
      (panner ?? volume).disconnect();
    };
    source.start(start);
    return () => {
      volume.gain.setTargetAtTime(0, context.currentTime, 0.03);
      source.stop(context.currentTime + 0.15);
    };
  }

  const loops = new Map<string, Voice>();
  /** Goes on until `stop`. Call it again every frame: it starts once it can, and moves along. */
  function loop(id: string, name: LoopName, at: Spot, gain = 1) {
    const running = loops.get(id);
    if (running) {
      const now = context.currentTime;
      running.panner.positionX.setTargetAtTime(at.x, now, 0.03);
      running.panner.positionZ.setTargetAtTime(at.z, now, 0.03);
      running.muffle.frequency.setTargetAtTime(clarity(at), now, 0.05);
      return;
    }
    const buffer = buffers.get(name);
    if (!buffer || context.state !== "running") { return; }
    const made = voice(buffer, at, 0);
    made.volume.gain.setTargetAtTime(gain, context.currentTime, 0.08);
    made.source.loop = true;
    made.source.loopStart = 0.1; // see bake_loop()
    made.source.loopEnd = 0.1 + baked.loops[name];
    made.source.start(0, 0.1 + Math.random() * baked.loops[name]);
    loops.set(id, made);
  }
  function stop(id: string) {
    const running = loops.get(id);
    if (!running) { return; }
    loops.delete(id);
    running.volume.gain.setTargetAtTime(0, context.currentTime, 0.08);
    running.source.onended = () => running.panner.disconnect();
    running.source.stop(context.currentTime + 0.5);
  }

  const shots = new Map<number, { event: ShotEvent; gone: number; total: number }>();

  return {
    play,
    loop,
    stop,
    /** For buttons: the first one is what turns sound on. */
    click: () => wake().then(() => play("click")),
    /** Where our wizard is. */
    listen(x: number, z: number) {
      ears.x = x;
      ears.z = z;
      if (listener.positionX) {
        listener.positionX.value = x;
        listener.positionY.value = EARS;
        listener.positionZ.value = z;
      } else { listener.setPosition(x, EARS, z); }
    },
    /** Every element in the mix is heard, the main one most. Bigger spells are louder and deeper. */
    cast(event: CastEvent) {
      const { shape, self, angle } = event;
      const spell = solve(event.mix);
      const size = self ? 1 : event.size;
      const outward = !self && fromCaster(shape);
      const center = { x: event.cx, z: event.cy };
      const at = outward ? { x: event.x, z: event.y } : center;
      const far = !outward ? 0 : (shape === "jet" ? JET_LENGTH : FANS[shape as keyof typeof FANS].length) * size;
      const to = outward ? { x: event.x + Math.cos(angle) * far, z: event.y + Math.sin(angle) * far } : undefined;
      const main = MAIN[shape];
      for (const element of new Set(event.mix)) {
        const burns = element === "f" && !self && !outward;
        play(burns ? "boom_f" : `cast_${element}` as SoundName, at, {
          gain: (element === main ? 1 : main ? 0.5 : 0.75) * size ** 0.8, rate: (self ? 1.15 : 1) / size ** 0.6, delay: element === main ? 0 : 0.03, to, seconds: 0.35,
        });
      }
      if (spell.shatter || spell.ice || spell.freeze) { play("shards", center, { gain: 0.6, delay: 0.08 }); }
      if (spell.oops) { play("oops", center); }
    },
    boom({ kind, x, y }: BoomEvent) {
      const name = BOOMS[kind];
      if (name) { play(name, { x, z: y }, { gain: QUIET[kind] ?? 1 }); }
    },
    broken({ kind, x, y }: BreakEvent) {
      play(isWooden(kind) || kind === "chest" ? "break_wood" : "break_stone", { x, z: y }, { gain: kind === "boulder" ? 0.6 : 1, rate: kind === "hut" ? 0.75 : 1 });
    },
    /** What a summoned friend does. */
    act({ kind, x, y, seconds }: ActEvent, from: Spot) {
      if (kind === "toad") { play("lick", from); }
      if (kind === "snowmen" || kind === "clones") { play("throw", from, { gain: 0.4, rate: 1.4, to: { x, z: y }, seconds }); }
    },
    grand({ kind, x, y }: GrandEvent, caster: Spot | null) {
      play("grand", caster ?? { x, z: y });
      if (isSummon(kind)) { play("summon", { x, z: y }); }
      if (kind === "float") { play("lift", { x, z: y }, { rate: 1.6 / GRANDS.float.seconds }); }
    },
    zap({ points }: ZapEvent) {
      const [[x, y], [tx, ty]] = points;
      play("zap", { x, z: y }, { to: { x: tx, z: ty }, seconds: 0.1 });
    },
    threat({ kind, x, y, seconds }: ThreatEvent, from: Spot) {
      const to = { x, z: y };
      if (kind === "leap") { play("leap", from, { to, seconds }); }
      if (kind === "goo") { play("say_spitter", from, { to, seconds }); }
      if (kind === "lava") { play("throw", from, { to, seconds, rate: 0.7 }); }
      if (kind === "spell") { play("charge", from, { rate: 0.7, gain: 1.4 }); }
      if (kind === "meteor") { play("fall", { x: x + 6, z: y }, { to, seconds }); }
    },
    shoot(event: ShotEvent) {
      const { size } = solve(event.mix);
      play("throw", { x: event.x, z: event.y }, { rate: 1 / size ** 0.6, gain: size ** 0.5 });
      shots.set(event.id, { event, gone: 0, total: Math.hypot(event.tx - event.x, event.ty - event.y) });
    },
    burstShot(id: number) {
      shots.delete(id);
      stop(`shot ${id}`);
    },
    zone(id: string, kind: string, x: number, z: number) {
      const name = ZONES[kind];
      if (name) { loop(id, name, { x, z }); }
    },
    update(dt: number) {
      loop("cauldron", "loop_cauldron", { x: 0, z: 0 });
      for (const [id, shot] of shots) {
        shot.gone += 20 * dt; // as fast as the server's
        const { x, y, tx, ty } = shot.event;
        const t = shot.total > 0 ? Math.min(1, shot.gone / shot.total) : 1;
        loop(`shot ${id}`, "loop_fly", { x: x + (tx - x) * t, z: y + (ty - y) * t });
        if (shot.gone > shot.total + 20) { this.burstShot(id); } // its burst got lost with the connection
      }
    },
  };
}
export type Sounds = ReturnType<typeof createSounds>;
