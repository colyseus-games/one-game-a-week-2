import { ColyseusSDK, Callbacks } from "@colyseus/sdk";
import { Predict } from "@colyseus/sdk/predict";
import type { default as server } from "../app.config.js";
import type { ActEvent } from "../rooms/allies.js";
import type { FoundEvent } from "../rooms/campaign.js";
import type { GrandEvent, ZapEvent } from "../rooms/grands.js";
import type { BoomEvent, BreakEvent, CastEvent, Hit, GotEvent, ShotEvent, StrikeEvent, ThreatEvent } from "../rooms/MyRoom.js";
import type { Roster } from "../heroes.js";
import { RARITIES, carried, cooldownOf, itemName, sizeOf, totalsOf, type GearAction, type Hero, type Look } from "../shared/items.js";
import type { MoveInput } from "../rooms/schema/MyRoomState.js";
import { BIOMES } from "../shared/biomes.js";
import { DOCK_END, type MonsterKind } from "../shared/constants.js";
import { GRANDS, grandOf, placeGrand } from "../shared/grands.js";
import { stepWizard } from "../shared/movement.js";
import { AIM_RANGE, COOLDOWN, ELEMENTS, ELEMENT_RULES, type Element, MAX_MIX, RADIUS, canMix, fromCaster, place, solve, unlocked } from "../shared/spells.js";
import type { AllyKind } from "../shared/allies.js";
import { SCENERY, PROPS, type PropKind } from "../shared/scenery.js";
import { THEMES } from "../shared/waves.js";
import { createAccount } from "./account.js";
import { createAdviser } from "./advice.js";
import { createFriend, createMonster, createWizard, type FriendActor, type MonsterActor, type WizardActor } from "./actors.js";
import { device } from "./device.js";
import { createEffects, type Effects } from "./effects.js";
import { endpoint, markConnected } from "./endpoint.js";
import { createHud, loadFont, loadLogo } from "./hud.js";
import { createLoading } from "./loading.js";
import { ELEMENT_COLORS, loadModels, robeOf } from "./models.js";
import { createScene, type GameScene } from "./scene.js";
import { createScenery, landed, solids, type Scenery } from "./scenery.js";
import { createWizardPanels } from "./wizards.js";
import { createWildlife, type Walker, type Wildlife } from "./wildlife.js";
import { createTouch, type Offset } from "./touch.js";
import { createSounds, lastWordOf, voiceOf, type SoundName } from "./sounds.js";
import { warmUp } from "./warmup.js";

const client = new ColyseusSDK<typeof server>(endpoint);
const account = createAccount(client);
const accountButton = document.getElementById("account") as HTMLButtonElement;
accountButton.addEventListener("click", () => {
  accountButton.blur(); // or the keys that play the game press it again
  (account.name === null ? account.signIn() : account.signOut()).catch((e) => { accountButton.textContent = e.message; });
});

const loading = createLoading();
const soundButton = document.getElementById("sound") as HTMLButtonElement;
const sounds = createSounds(soundButton);

const held = new Set<string>();
addEventListener("keydown", (e) => held.add(e.code));
addEventListener("keyup", (e) => held.delete(e.code));
addEventListener("blur", () => held.clear());

/** Only for the menu, before there's a room to say it. */
const WAVES_KEY = "waves";
const survivedBefore = () => { try { return Number(localStorage.getItem(WAVES_KEY)) || 0; } catch { return 0; } };
const MASTERED_KEY = "mastered";
const masteredBefore = () => { try { return localStorage.getItem(MASTERED_KEY) ?? ""; } catch { return ""; } };
const rememberMastered = (elements: string) => { try { localStorage.setItem(MASTERED_KEY, [...new Set(masteredBefore() + elements)].join("")); } catch { /* the menu shows them as locked */ } };
const have = () => unlocked(survivedBefore(), masteredBefore());

/** Opposite keys cancel out, so the axis is always exactly -1, 0 or 1. */
function axis(negative: string[], positive: string[]): -1 | 0 | 1 {
  const back = negative.some((k) => held.has(k));
  const forward = positive.some((k) => held.has(k));
  if (back === forward) { return 0; }
  return back ? -1 : 1;
}

async function main() {
  await Promise.all([loadModels((share) => loading.progress(share * 0.7)), loadFont(), loadLogo()]);
  const scene = await createScene();
  loading.progress(0.85);
  scene.update(0, 0, 0); // points the camera
  warmUp(scene);
  const scenery = createScenery(scene.view.root);
  SCENERY.forEach(([kind, x, y, turn], i) => scenery.add(`menu ${i}`, kind, x, y, PROPS[kind].r, turn, PROPS[kind].hp, true));
  const effects = createEffects(scene.view.root);
  const wildlife = createWildlife(scene.view.root, scene);
  const hud = createHud(scene.app, scene.toScreen);
  const panels = createWizardPanels(hud);
  let started = false;
  /** Our wizards, or null while the server doesn't say. */
  let roster: Roster | null = null;
  const ask = async (what: object = {}) => {
    roster = (await client.http.post("/heroes" as any, { body: { key: account.key, ...what } } as any)).data as any as Roster;
    return roster;
  };
  const current = () => roster?.heroes.find(({ id }) => id === roster.playing) ?? null;
  /** The one that's being made, standing on the island. */
  let model: WizardActor | null = null;
  const pose = (look: Look | null) => {
    model?.destroy();
    model = look && createWizard(scene.view.root, 0, Object.values(look).join());
    scene.closeUp(!!look);
  };
  const STAGE = { x: 0, z: 9.5 };

  // the island turns up behind the menu, and stays until there's a room
  const idle = () => {
    const dt = Math.min(0.1, scene.app.ticker.deltaMS / 1000);
    scene.update(dt, model ? STAGE.x : 0, model ? STAGE.z : 0);
    model?.updateWizard(dt, STAGE.x, STAGE.z, Math.PI / 2 - 0.15, true, false, false, false, effects);
    model?.hold("v", dt, effects);
    scene.cauldron.update(dt, effects);
    scenery.update(dt, effects);
    wildlife.update(dt, effects, [], 0, 0);
    effects.update(dt, () => null);
    sounds.listen(0, 5);
    sounds.update(dt);
    hud.update(dt, null, "", "", 0, [], () => null);
  };
  scene.app.ticker.add(idle);
  loading.progress(0.95);
  await account.ready;
  await ask().catch(console.warn);
  loading.progress(1);
  await loading.explode(() => sounds.play("popper"));

  const showAccount = () => {
    accountButton.hidden = !account.canSignIn;
    accountButton.textContent = account.name === null ? "Sign in with Discord" : `Sign out ${account.name}`;
  };
  showAccount();
  // rooms know players by who they were when they joined, so start over once there's one to leave
  account.onChange = () => { if (started) { location.reload(); } else { showAccount(); ask().catch(console.warn).then(() => { if (!started) { pose(null); menu(""); } }); } };

  /** With an element, it's the campaign that starts. */
  const start = async (element: Element | null) => {
    if (started) { return; }
    started = true;
    sounds.click();
    onEnter = null;
    accountButton.hidden = true;
    hud.showMessage("Putting on hats…");
    try {
      await play(scene, scenery, effects, wildlife, hud, panels, idle, element);
    } catch (e) {
      console.error(e);
      started = false;
      showAccount();
      menu("Couldn't reach the swamp. Try again in a moment.");
    }
  };
  /** What Enter does on the panel that's open. */
  let onEnter: (() => void) | null = null;
  addEventListener("keydown", (e) => { if (e.code === "Enter" && !e.repeat && e.target !== accountButton) { onEnter?.(); } });
  /** Makes a wizard, or changes `hero`. */
  const create = (then: () => void, back: () => void, hero: Hero | null = null) => {
    accountButton.hidden = true;
    const leave = (next: () => void) => { onEnter = null; pose(null); next(); };
    onEnter = panels.showCreator(hero, pose, async (name, look) => {
      sounds.click();
      onEnter = null;
      await ask(hero ? { edit: { id: hero.id, name, look } } : { create: { name, look } }).catch(console.warn);
      leave(then);
    }, () => leave(back));
  };
  /** Nobody plays without a wizard of their own. */
  const withWizard = (then: () => void) => {
    sounds.click();
    if (roster && roster.heroes.length === 0) { create(then, () => menu("")); } else { then(); }
  };
  const campaign = () => {
    onEnter = null;
    hud.showStart(have(), masteredBefore(), start, () => menu(""));
  };
  const wizards = () => {
    if (!roster) { menu("Couldn't reach the swamp. Try again in a moment."); return; }
    onEnter = null;
    accountButton.hidden = true;
    panels.showHeroes(roster.heroes, roster.playing, async (id) => {
      sounds.click();
      await ask({ play: id }).catch(console.warn);
      if (!started) { wizards(); }
    }, (hero) => { sounds.click(); create(wizards, wizards, hero); }, () => create(wizards, wizards), bag, () => menu(""));
  };
  const bag = () => {
    const hero = current();
    if (!hero) { wizards(); return; }
    panels.showBag(hero, async (gear) => {
      sounds.click();
      await ask({ gear }).catch(console.warn);
      if (!started) { bag(); }
    }, wizards, false);
  };
  const menu = (message: string) => {
    const hero = current();
    showAccount(); // only here: elsewhere it would cover something
    onEnter = () => withWizard(() => start(null));
    hud.showMenu(message, have(), hero ? `Playing ${hero.name}, level ${hero.level}` : "", onEnter, () => withWizard(campaign), () => withWizard(wizards));
  };
  menu("");
  document.documentElement.dataset.menu = "true"; // for the smoke test
}

async function play(scene: GameScene, scenery: Scenery, effects: Effects, wildlife: Wildlife, hud: ReturnType<typeof createHud>, panels: ReturnType<typeof createWizardPanels>, idle: () => void, element: Element | null) {
  const room = element ? await client.joinOrCreate("campaign", { key: account.key, start: element }) : await client.joinOrCreate("my_room", { key: account.key });
  const { state } = room;
  const wizards = new Map<string, WizardActor>();
  const monsters = new Map<string, MonsterActor>();
  /** Illusions of wizards. */
  const decoys = new Map<string, WizardActor>();
  /** Beaten monsters that are still falling. */
  const falling = new Set<MonsterActor>();
  const friends = new Map<string, FriendActor>();
  /** Friends on their way out. */
  const leavingFriends = new Set<FriendActor>();

  // Others are interpolated between snapshots, only the wizard we steer is predicted.
  const predict = Predict.get(room);
  predict.attachAll("players", { mode: "lerp", fields: ["x", "y"], smoothMs: 65, snap: 4 });
  predict.attachAll("players", { mode: "lerp", fields: ["aim"], angle: true });
  predict.attachAll("zones", { mode: "lerp", fields: ["x", "y"], smoothMs: 65 });
  predict.attachAll("monsters", { mode: "lerp", fields: ["x", "y"], smoothMs: 65, snap: 6 });
  predict.attachAll("allies", { mode: "lerp", fields: ["x", "y"], smoothMs: 65 });
  const input = room.input<MoveInput>({ mode: "reliable" });

  // messages can arrive before the first state has drawn anything
  const whereIs = (id: string) => wizards.get(id) ?? monsters.get(id) ?? decoys.get(id) ?? friends.get(id);
  /** `from` is the middle of it, or the way it went. */
  const showHits = (hits: Hit[], from?: { x: number; z: number } | { angle: number }) => {
    for (const [id, health, push, soaked, crit] of hits) {
      const actor = whereIs(id);
      if (!actor) { continue; }
      actor.squash(health < 0 ? 9 : 5);
      if (from && (push > 0 || health < 0)) {
        const [dx, dz] = "angle" in from ? [Math.cos(from.angle), Math.sin(from.angle)] : [actor.x - from.x, actor.z - from.z];
        const far = Math.hypot(dx, dz);
        if (far > 0.05) { actor.struck(dx / far, dz / far, push + Math.min(6, -Math.min(0, health) / 9)); }
      }
      if (push > 0) { actor.hop(push); }
      const at = { x: actor.x, z: actor.z };
      if (health < 0) { sounds.play(wizards.has(id) ? "ouch" : "hit", at, { gain: Math.min(1.2, 0.6 - health / 60) }); }
      if (health > 0) { sounds.play("heal", at); }
      if (soaked > 0) { sounds.play("block", at); }
      if (health !== 0) { hud.float(health > 0 ? `+${health}` : crit ? `${-health}!` : `${-health}`, health > 0 ? 0x5dff8f : crit ? 0xffc933 : 0xffffff, actor.x, actor.height, actor.z, (health < -40 ? 34 : 24) + (crit ? 8 : 0)); }
      if (soaked > 0) { hud.float(`${soaked} blocked`, ELEMENT_COLORS.s, actor.x, actor.height + 0.5, actor.z, 18); }
      if (id === room.sessionId && (health < 0 || push > 0)) { scene.shake(0.5); }
    }
  };
  /** The server let someone cast. */
  const thrown = (by: string, mix: string, self: boolean) => {
    if (by === room.sessionId) { effects.answer(mix, self); }
    whereIs(by)?.jab();
  };
  room.onMessage("cast", (event: CastEvent) => {
    effects.cast(event);
    sounds.cast(event);
    if (event.shape !== "ball" || event.self || monsters.has(event.by)) { thrown(event.by, event.mix, event.self); } // balls were thrown before
    const { oops } = solve(event.mix);
    const { size } = event;
    showHits(event.hits, fromCaster(event.shape) || event.self ? { angle: event.angle } : { x: event.cx, z: event.cy });
    if (event.by === room.sessionId && event.self && event.mix.includes("o")) { sounds.play("blink", { x: event.x, z: event.y }); }
    if (event.by === room.sessionId && size > 1) { scene.shake((size - 1) * 0.9); }
    if (oops) { hud.float("OOPS!", 0xff5fa2, event.cx, 1.5, event.cy, 44); }
  });
  room.onMessage("boom", (event: BoomEvent) => {
    effects.boom(event);
    sounds.boom(event);
    showHits(event.hits, { x: event.x, z: event.y });
    if (event.kind === "bonk") { hud.float("Bonk!", 0xffc933, event.x, 1.8, event.y, 26); }
    if (event.kind === "bounce") { hud.float("Boing!", ELEMENT_COLORS.s, event.x, 1.8, event.y, 26); }
    if ((event.kind === "popper" || event.kind === "meteor") && Math.hypot(event.x - me.x, event.y - me.z) < 10) { scene.shake(0.45); }
  });
  room.onMessage("grand", (event: GrandEvent) => {
    const caster = wizards.get(event.by);
    effects.grand(event, caster ? { x: caster.x, z: caster.z } : null);
    sounds.grand(event, caster ?? null);
    thrown(event.by, GRANDS[event.kind].mix, false);
    if (caster) { hud.float(`${GRANDS[event.kind].name}!`, 0xffc933, caster.x, 2.6, caster.z, 38); }
    if (event.kind === "float") { for (const id of event.caught) { whereIs(id)?.leap(GRANDS.float.seconds, 3.2); } }
    if (event.by === room.sessionId) { scene.shake(0.5); }
  });
  room.onMessage("zap", (event: ZapEvent) => {
    effects.zap(event);
    sounds.zap(event);
    showHits(event.hits, { x: event.points[0][0], z: event.points[0][1] });
  });
  room.onMessage("break", (event: BreakEvent) => {
    scenery.broken(event, effects);
    sounds.broken(event);
    if (Math.hypot(event.x - me.x, event.y - me.z) < 8) { scene.shake(event.kind === "hut" ? 0.6 : 0.3); }
  });
  room.onMessage("act", (event: ActEvent) => {
    const friend = friends.get(event.id);
    if (!friend) { return; }
    const from = { x: friend.x, y: friend.kind === "chicken" ? 2.2 : 1.1, z: friend.z };
    if (event.kind !== "chicken") {
      friend.lookAt(event.x, event.y);
      friend.jab();
    }
    effects.act(event, from, state.allies.get(event.id)?.robe ?? 0);
    sounds.act(event, from);
  });
  room.onMessage("ray", (hits: Hit[]) => showHits(hits));
  room.onMessage("threat", (event: ThreatEvent) => {
    const actor = whereIs(event.by);
    const from = { x: actor?.x ?? event.x, z: actor?.z ?? event.y };
    effects.threat(event, from);
    sounds.threat(event, from);
    if (event.kind === "meteor") { return; }
    if (event.kind === "leap") { actor?.leap(event.seconds, 7); } else { actor?.squash(8); }
  });
  room.onMessage("roar", (id: string) => {
    sounds.play("roar", whereIs(id), { gain: 1.4 });
    hud.banner("Calling for help!", 0xff6b2c);
    scene.shake(0.8);
  });
  room.onMessage("found", ({ by, element, x, y }: FoundEvent) => {
    effects.burst(ELEMENT_COLORS[element], x, y, 8, 3, 0.16, 0.7);
    hud.float(`+ ${ELEMENT_RULES[element].name}`, ELEMENT_COLORS[element], x, 1.8, y, 24);
    sounds.play(`pick_${element}` as SoundName, by === room.sessionId ? null : { x, z: y }, { rate: 1.2 });
  });
  room.onMessage("shot", (event: ShotEvent) => {
    effects.shoot(event);
    sounds.shoot(event);
    thrown(event.by, event.mix, false);
  });
  room.onMessage("burst", (id: number) => {
    effects.burstShot(id);
    sounds.burstShot(id);
  });
  room.onMessage("slam", ({ x, y }: { x: number; y: number }) => {
    effects.slam(x, y);
    sounds.play("slam", { x, z: y });
    scene.shake(0.8);
  });
  room.onMessage("strike", ({ by, target, damage, soaked }: StrikeEvent) => {
    whereIs(by)?.jab();
    whereIs(by)?.squash(-4);
    if (target === "cauldron") {
      scene.cauldron.hit();
      sounds.play("pot", { x: 0, z: 0 }, { gain: 1.3 }); // a warning, from wherever they are
      hud.float(`${damage}`, 0xff6b2c, 0, 2.4, 0, 26);
      return;
    }
    const actor = whereIs(target);
    actor?.squash(8);
    if (actor && damage > 0) {
      sounds.play("hit", actor);
      sounds.play("ouch", actor);
    }
    if (actor && soaked > 0) { sounds.play("block", actor); }
    if (actor && damage > 0) { hud.float(`${damage}`, 0xff6b2c, actor.x, actor.height, actor.z); }
    if (actor && soaked > 0) { hud.float(`${soaked} blocked`, ELEMENT_COLORS.s, actor.x, actor.height + 0.5, actor.z, 18); }
    if (decoys.has(target)) { hud.float("Fooled!", ELEMENT_COLORS.v, actor.x, actor.height, actor.z); }
    if (target === room.sessionId && damage > 0) { scene.shake(0.5); }
  });

  let hero: Hero | null = null;
  let gear = totalsOf({ level: 1, worn: {} });
  let bagOpen = false;
  /** Our things, over the game or on the results. */
  const showBag = () => {
    if (!hero) { return; }
    if (!bagOpen) { sounds.play("book"); }
    bagOpen = true;
    hud.bagSeen();
    panels.showBag(hero, (action: GearAction) => { sounds.click(); room.send("gear", action); }, closeBag, state.phase === "break" || state.phase === "wave");
  };
  const closeBag = () => {
    bagOpen = false;
    sounds.click();
    if (state.phase === "won" || state.phase === "lost") { results(); } else { hud.hidePanel(); }
  };
  let results = () => {};
  hud.onBag(showBag);
  room.onMessage("hero", (mine: Hero) => {
    hero = mine;
    gear = totalsOf(hero);
    hud.wear(gear);
    if (bagOpen) { showBag(); }
  });
  room.onMessage("got", ({ item, level }: GotEvent) => {
    if (item) {
      const { color } = RARITIES[item.rarity];
      hud.toast(itemName(item), color, true);
      sounds.play(item.rarity > 1 ? "wild" : "ready");
      effects.burst(color, me.x, me.z, 6 + item.rarity * 6, 4, 0.16, 1);
      if (item.rarity === 3) { hud.banner(itemName(item), color); }
    }
    if (level) {
      hud.toast(`You are level ${level}`, 0x5dff8f, false);
      hud.banner(`Level ${level}!`, 0xffc933);
      sounds.play("cleared");
      effects.burst(0xffc933, me.x, me.z, 24, 6, 0.25, 1);
    }
  });

  /** Where our wizard is drawn. */
  let me = { x: 0, z: 0 };
  // the first patch is what creates our own wizard
  await new Promise<void>((resolve) => room.onStateChange.once(() => resolve()));
  const self = state.players.get(room.sessionId);
  predict.reconciler(self, {
    input,
    fields: ["x", "y", "vx", "vy", "kx", "ky", "slow", "frozen", "dizzy", "ice", "alive", "speed"],
    step: (ctx, predicted, command) => stepWizard(predicted, command, ctx.dt, solids),
    smoothMs: 80,
    snap: 4,
  });

  const callbacks = Callbacks.get(room);
  /** Wizards who are out, and monsters about to hit. */
  const down = new Set<string>();
  const winding = new Set<string>();
  /** Those who go over the edge take a moment to reach the swamp. */
  const fell = (x: number, z: number, name: SoundName) => sounds.play(landed(x, z) ? name : "splash", { x, z }, { delay: landed(x, z) ? 0 : 0.5 });
  const looks = new Map<string, string>();
  callbacks.onAdd("players", (player, id) => {
    wizards.set(id, createWizard(scene.view.root, player.robe, player.look));
    looks.set(id, player.look);
    hud.addName(id, player.name);
  });
  callbacks.onRemove("players", (_player, id) => {
    wizards.get(id)?.destroy();
    wizards.delete(id);
    down.delete(id);
    hud.removeName(id);
  });
  callbacks.onAdd("monsters", (monster, id) => {
    const wizard = monster.kind === "archmage";
    monsters.set(id, createMonster(scene.view.root, monster.kind, wizard ? robeOf(state.biome) : -1));
    // a camp that was there already keeps quiet
    if (!state.biome || wizard) { sounds.play(voiceOf(monster.kind), { x: monster.x, z: monster.y }, { gain: monster.kind === "boss" || wizard ? 1.5 : 0.8 }); }
    if (wizard) {
      hud.banner(`${BIOMES[state.biome as Element].boss.name}!`, ELEMENT_COLORS[state.biome]);
      effects.burst(ELEMENT_COLORS[state.biome], monster.x, monster.y, 30, 8, 0.4, 1.5);
      sounds.play("summon", { x: monster.x, z: monster.y }, { gain: 1.4 });
      scene.shake(0.6);
    }
  });
  callbacks.onRemove("monsters", (_monster, id) => {
    const actor = monsters.get(id);
    monsters.delete(id);
    winding.delete(id);
    if (!actor) { return; }
    // the rest only leaves when the run is over
    if (state.phase === "wave" && phase === "wave" || actor.kind === "boss" || actor.kind === "archmage") { fell(actor.x, actor.z, lastWordOf(actor.kind)); }
    if (state.phase === "wave" && phase === "wave") { hud.beaten(); }
    actor.beaten(effects);
    falling.add(actor);
  });
  scenery.clear(); // it was only there for the menu
  let arrived = false;
  let land = "";
  let settled = true;
  callbacks.onAdd("props", (prop, id) => {
    if (state.biome !== land) { // before anything of it is there
      land = state.biome;
      settled = false;
      scenery.sweep();
      scenery.enter(land);
      scene.paint(BIOMES[land as Element].paint);
      scene.jump(self.x, self.y);
      hud.curtain();
    }
    scenery.add(id, prop.kind as PropKind, prop.x, prop.y, prop.r, prop.turn, prop.hp, !arrived);
  });
  arrived = true;
  callbacks.onRemove("props", (_prop, id) => scenery.remove(id));
  callbacks.onAdd("loot", (loot) => {
    effects.burst(RARITIES[loot.rarity].color, loot.x, loot.y, 6 + loot.rarity * 5, 4, 0.16, 0.6);
    sounds.play("bounce", { x: loot.x, z: loot.y }, { rate: 1.3, gain: 0.8 });
  });
  callbacks.onAdd("allies", (ally, id) => { friends.set(id, createFriend(scene.view.root, ally.kind as AllyKind, ally.robe, ally.look)); });
  callbacks.onRemove("allies", (_ally, id) => {
    const friend = friends.get(id);
    friends.delete(id);
    if (!friend) { return; }
    friend.vanish(effects);
    leavingFriends.add(friend);
  });
  callbacks.onAdd("zones", (zone, id) => {
    effects.addZone(id, zone.kind, zone.x, zone.y, zone.r, zone.by);
    if (zone.kind === "decoy") { decoys.set(id, createWizard(scene.view.root, zone.robe, zone.look)); }
  });
  callbacks.onRemove("zones", (_zone, id) => {
    effects.removeZone(id);
    sounds.stop(id);
    if (decoys.has(id)) { sounds.play("cast_v", decoys.get(id), { gain: 0.5, rate: 1.6 }); }
    decoys.get(id)?.destroy();
    decoys.delete(id);
  });

  scene.app.ticker.remove(idle);
  hud.hidePanel();
  let phase = "";
  let countdown = 0;
  let docks = 0;
  let resting = 0;
  /** Seconds left of being happy about a wave. */
  let cheering = 0;
  let reading = false;
  let wild = false;
  let leaving = false;
  let survived = self.waves;
  let knew = self.known;
  if (element) { rememberMastered(self.known.replace(self.start, "")); }
  room.onDrop(() => hud.status("Reconnecting…"));
  room.onReconnect(() => hud.status(""));
  room.onLeave(() => {
    leaving = true;
    hud.status("");
    hud.showMessage("The swamp swallowed the connection", "Back to the island", () => location.reload());
  });

  let mix = "";
  let cooldown = 0;
  /** A click during the cooldown counts as soon as it's over. */
  let waiting: { self: boolean; until: number; offset: Offset | null } | null = null;
  let mouseX = scene.app.screen.width / 2;
  let mouseY = scene.app.screen.height / 2 + 100;
  let aim = { x: 0, z: 1 };
  me = { x: self.x, z: self.y };
  /** The way our wizard last walked or cast. */
  let heading = Math.PI / 2;
  let now = performance.now() / 1000;

  const canAct = () => !leaving && (phase === "break" || phase === "wave") && self.alive;
  const setMix = (value: string) => {
    mix = value;
    room.send("mix", mix);
  };
  /** The grand spell the mix would be right now. */
  const grandNow = (value: string) => (self.grand === 0 ? grandOf(value) : null);
  const refuse = () => {
    hud.refuse();
    sounds.play("refuse");
  };
  /** `offset` is where to from the wizard, for touch. Without it, the spell goes to `aim`. */
  const cast = (onSelf: boolean, offset: Offset | null = null) => {
    if (!mix) { refuse(); return; }
    if (cooldown > 0 || self.frozen > 0) { waiting = { self: onSelf, until: now + COOLDOWN, offset }; return; }
    waiting = null;
    if (!canMix(mix, self.known, self.pouch)) { // the last ones are already gone
      setMix("");
      refuse();
      return;
    }
    const to = offset ? { x: me.x + offset.x, z: me.z + offset.z } : aim;
    if (device.touch && Math.hypot(to.x - me.x, to.z - me.z) > 0.1) { heading = Math.atan2(to.z - me.z, to.x - me.x); }
    room.send("cast", { mix, self: onSelf, x: to.x, y: to.z });
    // the server's answer takes a while, so our wizard starts right away
    const grand = onSelf ? null : grandNow(mix);
    const whole = carried(gear, mix);
    const { shape } = solve(whole);
    const angle = Math.atan2(to.z - me.z, to.x - me.x);
    effects.prepare(grand ? mix : whole, grand ? placeGrand(grand, me.x, me.z, to.x, to.z, angle) : place(shape, onSelf, me.x, me.z, to.x, to.z, angle, sizeOf(gear, whole)), grand);
    wizards.get(room.sessionId)?.squash(3);
    sounds.play("charge");
    if (self.wild === 0) { mix = ""; } // the server empties what it shows by itself
    cooldown = cooldownOf(gear, self.wild > 0);
  };

  const addElement = (element: string) => {
    if (mix.length === MAX_MIX) { refuse(); return; }
    if (!canMix(mix + element, self.known, self.pouch)) {
      const { name, waves } = ELEMENT_RULES[element as Element];
      const left = waves - self.waves;
      hud.banner(state.biome ? `${mix.includes(element) ? "No more" : "No"} ${name}! Look in chests` : `${name}: ${left} more wave${left === 1 ? "" : "s"}!`, ELEMENT_COLORS[element]);
      refuse();
      return;
    }
    setMix(mix + element);
    sounds.play(`pick_${element}` as SoundName, null, { rate: 1 + (mix.length - 1) * 0.12 }); // up with every one
  };
  const clearMix = () => {
    if (!mix) { return; }
    waiting = null;
    setMix("");
    sounds.play("clear");
  };
  const ahead = (meters: number): Offset => ({ x: Math.cos(heading) * meters, z: Math.sin(heading) * meters });
  const touch = createTouch(scene.app, {
    element: addElement,
    clear: clearMix,
    cast: (offset) => {
      if (!offset) { aim = aimForMe(); }
      cast(false, offset);
    },
    castOnSelf: () => cast(true, ahead(5)),
    book: hud.tapBook,
  });
  /** What a tap on the cast button goes for: a hurt friend if the mix only helps, or the nearest monster. */
  const aimForMe = () => {
    if (!mix) { return { x: me.x + ahead(5).x, z: me.z + ahead(5).z }; }
    const heals = solve(mix).shape === "ring" || /^[ls]+$/.test(mix);
    let best = heals ? me : { x: me.x + ahead(5).x, z: me.z + ahead(5).z };
    let nearest = AIM_RANGE + RADIUS.blast;
    const consider = (x: number, z: number) => {
      const distance = Math.hypot(x - me.x, z - me.z);
      if (distance < nearest) { nearest = distance; best = { x, z }; }
    };
    if (heals) {
      for (const [id, player] of state.players) {
        if (id !== room.sessionId && player.alive && player.hp < player.maxHp) { consider(predict.value(player, "x"), predict.value(player, "y")); }
      }
    } else {
      for (const monster of state.monsters.values()) { consider(predict.value(monster, "x"), predict.value(monster, "y")); }
    }
    return best;
  };

  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !canAct()) { return; }
    const element = ELEMENTS.find((each) => e.code === `Key${ELEMENT_RULES[each].key}`)
      ?? ELEMENTS[(Number(/^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1]) + 9) % 10]; // 0 is the tenth
    if (element) { addElement(element); }
    if (e.code === "Space") {
      e.preventDefault();
      clearMix();
    }
  });
  addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || leaving) { return; }
    if (bagOpen && (e.code === "KeyI" || e.code === "Escape")) { closeBag(); } else if (e.code === "KeyI" && (phase === "break" || phase === "wave")) { showBag(); }
    // also while knocked out, when there's time to read
    if (!bagOpen && (phase === "break" || phase === "wave") && (e.code === "KeyB" || (e.code === "Escape" && hud.reading()))) { hud.toggleBook(); }
  });
  addEventListener("wheel", (e) => { if (e.deltaY !== 0) { scene.zoomBy(Math.sign(e.deltaY)); } });
  const canvas = scene.app.canvas;
  addEventListener("contextmenu", (e) => e.preventDefault());
  addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") { return; }
    mouseX = e.clientX;
    mouseY = e.clientY;
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch") { return; }
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (leaving || (e.button !== 0 && e.button !== 2) || hud.tapBook(mouseX, mouseY) || !canAct()) { return; }
    aimAtMouse();
    cast(e.button === 2);
  });
  const aimAtMouse = () => { aim = scene.pick(mouseX, mouseY) ?? aim; };

  const adviser = createAdviser();
  const situation = () => ({
    grand: self.grand === 0,
    known: self.known,
    pouch: self.pouch,
    me: { x: me.x, y: me.z, hp: Math.round((self.hp / self.maxHp) * 100), shield: self.shield },
    down: [...state.players.values()].filter((player) => !player.alive).length,
    friends: [...state.players].filter(([id, player]) => id !== room.sessionId && player.alive).map(([, { x, y, hp, maxHp, shield }]) => ({ x, y, hp: Math.round((hp / maxHp) * 100), shield })),
    monsters: [...state.monsters.values()].map(({ kind, x, y, hp, shield, slowed, frozen }) => ({ kind: kind as MonsterKind, x, y, hp, shield, slowed: slowed || frozen })),
  });

  const placeOf = (id: string) => whereIs(id) ?? null;

  scene.app.ticker.add(() => {
    // returns how many fixed steps came due, so input follows the simulation's rate and not the monitor's
    const steps = predict.tick(performance.now());
    const dt = Math.min(0.1, scene.app.ticker.deltaMS / 1000);
    // the ticker leaves out time on slow computers, and the server's cooldown doesn't
    const passed = performance.now() / 1000 - now;
    now += passed;
    const pad = touch.move();
    const moveX = axis(["KeyA", "ArrowLeft"], ["KeyD", "ArrowRight"]) || pad.x;
    const moveY = axis(["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]) || pad.y;
    if (device.touch) {
      const way = self.dizzy > 0 ? -1 : 1; // the confused walk backwards
      if (moveX || moveY) { heading = Math.atan2(moveY * way, moveX * way); }
    }
    const takeAim = () => {
      if (device.touch) {
        const drag = touch.aim();
        aim = drag ? { x: me.x + drag.x, z: me.z + drag.z } : aimForMe();
      } else { aimAtMouse(); }
      return Math.hypot(aim.x - me.x, aim.z - me.z) > 0.1 ? Math.atan2(aim.z - me.z, aim.x - me.x) : heading;
    };
    let facing = takeAim();
    if (!leaving) {
      for (let i = 0; i < steps; i++) {
        input.data.moveX = moveX;
        input.data.moveY = moveY;
        input.data.aim = facing;
        input.send();
      }
    }
    // only now: before the inputs are sent, where we are is a step behind, which stutters
    const x = predict.value(self, "x");
    const y = predict.value(self, "y");
    me = { x, z: y };
    facing = takeAim();

    let news = "";
    if (self.waves !== survived) {
      survived = self.waves;
      try { localStorage.setItem(WAVES_KEY, String(survived)); } catch { /* the menu shows it as locked */ }
    }
    if (self.known !== knew) {
      const fresh = ELEMENTS.filter((element) => self.known.includes(element) && !knew.includes(element)).map((element) => ELEMENT_RULES[element]);
      if (fresh.length > 0) { news = `New element: ${fresh.map(({ name, key }) => (device.touch ? name : `${name} (${key})`)).join(" and ")}!`; }
      knew = self.known;
    }
    if (state.phase !== phase) {
      const before = phase;
      phase = state.phase;
      if (phase === "won" || phase === "lost") {
        waiting = null;
        mix = "";
        sounds.play(phase);
        bagOpen = false;
        const fresh = news;
        results = () => hud.showResults(state, fresh, () => {
          sounds.click();
          room.send("again");
        }, () => location.reload(), showBag);
        results();
      } else {
        if (before === "won" || before === "lost") { bagOpen = false; hud.hidePanel(); }
        if (phase === "wave") {
          if (state.biome) { hud.banner(BIOMES[state.biome].name, ELEMENT_COLORS[state.biome]); } else { hud.banner(THEMES[state.theme].title, state.theme === "boss" ? 0xff6b2c : 0xffffff); }
          sounds.play("wave");
        } else if (before === "wave" && state.biome) {
          cheering = 4;
          rememberMastered(state.biome);
          hud.banner(`${ELEMENT_RULES[state.biome].name} is yours for good!`, ELEMENT_COLORS[state.biome]);
          sounds.play("won");
        } else if (before === "wave") {
          cheering = 2.2;
          hud.banner("Wave cleared!", 0x5dff8f);
          sounds.play("cleared");
        }
        if (before === "won" || before === "lost") { scenery.sweep(); }
        if (news && !state.biome) {
          hud.banner(news, 0xffc933);
          sounds.play("wild");
        }
      }
    }

    if (self.wild > 0 !== wild) {
      wild = self.wild > 0;
      if (wild) {
        hud.banner("Wild magic! Keep casting!", 0xffc933);
        sounds.play("wild");
      }
    }
    if (state.countdown !== countdown) {
      countdown = state.countdown;
      if (phase === "break" && countdown > 0 && countdown <= 3) { sounds.play("tick"); }
    }
    if (state.docks !== docks) {
      for (let dock = 0; dock < 4; dock++) {
        const angle = (dock * Math.PI) / 2;
        // loud enough to be heard on the other side of the island
        if (state.docks & ~docks & (1 << dock)) { sounds.play("dock", { x: Math.cos(angle) * DOCK_END, z: Math.sin(angle) * DOCK_END }, { gain: 2.5, delay: dock * 0.06 }); }
      }
      docks = state.docks;
    }
    if (resting > 0 && self.grand === 0) { sounds.play("ready"); }
    resting = self.grand;
    if (hud.reading() !== reading) {
      reading = hud.reading();
      sounds.play("book");
    }
    cooldown = Math.max(0, cooldown - passed);
    if (!self.alive) { mix = ""; waiting = null; }
    if (!canAct()) { effects.dropPrepared(); }
    if (waiting && now > waiting.until + 2) { waiting = null; }
    if (waiting && cooldown === 0 && self.frozen === 0) { cast(waiting.self, waiting.offset); }

    wizards.get(room.sessionId)?.channel(effects.preparing());
    /** Everybody on their feet, for whatever keeps an eye on them. */
    const walkers: Walker[] = [];
    const nearest = (to: { x: number; z: number }, among: Iterable<{ x: number; z: number }>) => {
      let best: { x: number; z: number } | null = null;
      let near = Infinity;
      for (const each of among) {
        const far = Math.hypot(each.x - to.x, each.z - to.z);
        if (each !== to && far < near) { near = far; best = each; }
      }
      return best;
    };
    const up = [...wizards].filter(([id]) => !down.has(id)).map(([, actor]) => actor);
    const mood = phase === "won" ? "cheer" : phase === "lost" ? "glum" : "";
    cheering = Math.max(0, cheering - dt);
    for (const [id, player] of state.players) {
      const mine = id === room.sessionId;
      const px = predict.value(player, "x");
      const py = predict.value(player, "y");
      if (player.alive === down.has(id)) {
        if (player.alive) { down.delete(id); } else { down.add(id); }
        if (player.alive) { sounds.play("respawn", { x: px, z: py }); } else { fell(px, py, "knocked"); }
      }
      if (looks.get(id) !== player.look) { // they put something else on
        looks.set(id, player.look);
        wizards.get(id)?.destroy();
        wizards.set(id, createWizard(scene.view.root, player.robe, player.look));
        effects.burst(0xf4f1e8, px, py, 8, 3, 0.25);
      }
      wizards.get(id)?.updateWizard(dt, px, py, mine ? facing : predict.value(player, "aim"), player.alive, player.frozen > 0, player.slow > 0, player.shield > 0, effects);
      const actor = wizards.get(id);
      actor?.feel(player.dizzy > 0 ? "dizzy" : cheering > 0 ? "cheer" : mood);
      actor?.hold(mine ? mix : player.mix, dt, effects);
      actor?.watch(nearest(actor, monsters.values()) ?? nearest(actor, up));
      if (player.alive) { walkers.push({ x: px, z: py, r: 0.4 }); }
      if (player.alive && player.dizzy > 0 && Math.random() < dt * 3) { hud.float("?", ELEMENT_COLORS.v, px, 1.8, py, 30); }
    }
    for (const [id, zone] of state.zones) {
      effects.moveZone(id, predict.value(zone, "x"), predict.value(zone, "y"));
      sounds.zone(id, zone.kind, predict.value(zone, "x"), predict.value(zone, "y"));
      decoys.get(id)?.updateWizard(dt, zone.x, zone.y, Math.PI / 2, true, false, false, false, effects);
    }
    for (const [id, monster] of state.monsters) {
      if (monster.windup !== winding.has(id)) {
        if (monster.windup) {
          winding.add(id);
          // a Spitter's comes with its goo
          if (monster.kind !== "spitter" && monster.kind !== "archmage") { sounds.play(monster.kind === "popper" ? "fuse" : voiceOf(monster.kind), { x: monster.x, z: monster.y }); }
        } else { winding.delete(id); }
      }
      monsters.get(id)?.updateMonster(dt, predict.value(monster, "x"), predict.value(monster, "y"), monster.windup, monster.frozen, monster.slowed, monster.shield > 0, effects);
      const actor = monsters.get(id);
      if (actor) {
        actor.watch(nearest(actor, up));
        actor.feel(monster.lost ? "dizzy" : phase === "lost" ? "cheer" : "");
        walkers.push({ x: actor.x, z: actor.z, r: actor.height * 0.35 });
        if (actor.stomped) {
          actor.stomped = false;
          if (Math.hypot(actor.x - x, actor.z - y) < 12) { scene.shake(0.16); }
        }
      }
      if (monster.lost && Math.random() < dt * 1.5) {
        if (actor) { hud.float("?", 0xffc933, actor.x, actor.height, actor.z, 30); }
      }
    }
    for (const actor of falling) {
      if (!actor.updateMonster(dt, 0, 0, false, false, false, false, effects)) {
        actor.destroyAll();
        falling.delete(actor);
      }
    }

    for (const friend of friends.values()) { walkers.push({ x: friend.x, z: friend.z, r: friend.height * 0.35 }); }
    for (const [id, ally] of state.allies) { friends.get(id)?.updateFriend(dt, predict.value(ally, "x"), predict.value(ally, "y"), effects); }
    for (const friend of leavingFriends) {
      if (friend.updateFriend(dt, 0, 0, effects)) { continue; }
      if (friend.model.visible && friend.kind !== "clones") { effects.burst(0xf4f1e8, friend.x, friend.z, 8, 2.5, 0.28, 0.4); }
      friend.destroy();
      leavingFriends.delete(friend);
    }
    for (const [id, prop] of state.props) { scenery.health(id, prop.hp, effects); }
    scenery.update(dt, effects, walkers);
    if (!settled) {
      settled = true;
      wildlife.settle([...state.props.values()]);
    }
    for (const orb of state.orbs.values()) { if (Math.random() < dt * 5) { effects.puff(ELEMENT_COLORS[orb.element], orb.x + (Math.random() - 0.5) * 0.6, 0.2, orb.y + (Math.random() - 0.5) * 0.6, 0.08, 0.7, 0, 1.6, 0); } }
    wildlife.update(dt, effects, walkers, x, y);
    scene.cauldron.update(dt, effects, nearest({ x: 0, z: 0 }, monsters.values()), nearest({ x: 0, z: 0 }, up));

    const grand = grandNow(mix);
    const whole = carried(gear, mix || "f");
    const target = grand ? placeGrand(grand, x, y, aim.x, aim.z, facing) : place(solve(whole).shape, false, x, y, aim.x, aim.z, facing, sizeOf(gear, whole));
    effects.preview(mix && canAct() ? target : null, grand);
    effects.docks(state.docks);
    effects.update(dt, (id) => {
      const player = state.players.get(id);
      if (!player) { return null; }
      return { x: predict.value(player, "x"), z: predict.value(player, "y"), angle: id === room.sessionId ? facing : predict.value(player, "aim") };
    }, room.sessionId);
    soundButton.hidden = bagOpen || hud.reading();
    sounds.listen(x, y);
    sounds.update(dt);
    // look a little ahead, toward the mouse
    const lead = self.alive ? 0.12 : 0;
    scene.update(dt, x + (aim.x - x) * lead, y + (aim.z - y) * lead, 8);
    hud.update(dt, state, room.sessionId, mix, cooldown, adviser(passed, mix, situation), placeOf);
    touch.update(!leaving && !hud.reading() && (phase === "break" || phase === "wave"), canAct(), mix, cooldown, self.known, self.pouch);
  });
  markConnected();
}

main().catch((e) => {
  console.error(e);
  loading.fail("Something went wrong. Reload the page to try again.");
});
