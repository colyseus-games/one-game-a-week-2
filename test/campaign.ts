import assert from "assert";
import type { ColyseusTestServer } from "@colyseus/testing";
import type appConfig from "../src/app.config.js";
import type { MyRoom } from "../src/rooms/MyRoom.js";
import type { MyRoomState } from "../src/rooms/schema/MyRoomState.js";
import { BIOMES, CHESTS, layoutOf } from "../src/shared/biomes.js";
import { CAULDRON_HP, WIZARD_HP } from "../src/shared/constants.js";
import { onLand } from "../src/shared/movement.js";
import { PROPS } from "../src/shared/scenery.js";
import { ELEMENTS, biteOf, canMix, isMix, spend } from "../src/shared/spells.js";

/** Only one server fits in a test run, so MyRoom.test.ts runs these on its own. */
export const testCampaign = (server: () => ColyseusTestServer<typeof appConfig>) => describe("campaign", () => {
  let colyseus: ColyseusTestServer<typeof appConfig>;
  before(() => { colyseus = server(); });

  let keys = 0;
  /** A journey with the clock in our hands: every step is a call. */
  async function journey(start = "f", key = `campaign${++keys}`.padEnd(48, "k")) {
    const room = await colyseus.createRoom<MyRoomState>("campaign", {}) as any as MyRoom;
    const client = await colyseus.connectTo(room as any, { key, start });
    client.onMessage("*", () => {});
    const player = room.state.players.get(client.sessionId);
    const step = () => (room as any).step({ dt: 1 / 30 });
    const run = (what: string, done: () => boolean, seconds = 10) => {
      for (let i = 0; i < seconds * 30 && !done(); i++) { step(); }
      assert.ok(done(), what);
    };
    const clear = () => { for (const beast of [...room.beasts.values()]) { room.removeBeast(beast); } };
    const boss = () => [...room.beasts.values()].find(({ kind }) => kind === "archmage");
    return { room, client, player, key, step, run, clear, boss };
  }

  it("spends loose elements, and only those that aren't known", () => {
    assert.strictEqual(spend("ffw", "f", "wwt"), "wt");
    assert.strictEqual(spend("wwf", "f", "w"), null);
    assert.ok(canMix("fff", "f") && !canMix("t", "f") && canMix("t", "f", "t"));
    assert.deepStrictEqual([biteOf("sss", "s"), biteOf("fff", "f"), biteOf("wwf", ""), biteOf("se", "s")], [30, 0, 0, 10]);
  });

  it("has ten different lands, each with room for its chests and a wizard with real spells", () => {
    const seen = new Set<string>();
    for (const element of ELEMENTS) {
      const layout = layoutOf(element);
      assert.deepStrictEqual(layout, layoutOf(element));
      seen.add(JSON.stringify(layout));
      assert.ok(layout.length > 28, `${element} only has ${layout.length} things`);
      assert.strictEqual(layout.filter(([kind]) => kind === "chest").length, CHESTS.length);
      for (const [kind, x, y] of layout) { assert.ok(onLand(x, y) && PROPS[kind]); }
      for (const { mix } of BIOMES[element].boss.spells) { assert.ok(isMix(mix) && mix.includes(element)); }
    }
    assert.strictEqual(seen.size, ELEMENTS.length);
  });

  it("starts with the chosen element, if they have it, and in a land they still need", async () => {
    const { room, player } = await journey("w");
    assert.deepStrictEqual([player.known, player.pouch, room.state.biome, room.state.phase], ["w", "", "f", "wave"]);
    assert.ok(room.beasts.size >= 12);
    const locked = await journey("o");
    assert.strictEqual(locked.player.known, "f", "Void has to be won first");
    assert.strictEqual(locked.room.state.biome, "w");
    // the ordinary game doesn't mix with this one
    const other = await colyseus.createRoom<MyRoomState>("my_room", {});
    assert.strictEqual(other.state.biome, "");
  });

  it("opens chests at a touch, and picks up what's in them for one spell each", async () => {
    const { room, client, player, run, step } = await journey("f");
    const [x, y] = [CHESTS[4].x, CHESTS[4].y];
    Object.assign(player, { x: x - 1.6, y });
    assert.strictEqual(room.state.orbs.size, 0);
    Object.assign(player, { x: x - 1.1 });
    step();
    assert.strictEqual(room.state.orbs.size, 5);
    for (const orb of [...room.state.orbs.values()]) {
      assert.notStrictEqual(orb.element, "f", "they have that already");
      Object.assign(player, { x: orb.x, y: orb.y });
      step();
    }
    assert.strictEqual(player.pouch.length, 5);
    player.pouch = "ww";
    Object.assign(player, { x: 0, y: 5 });
    room.cast(client.sessionId, "wfw", false, 0, 9);
    assert.strictEqual(player.pouch, "");
    run("the cooldown ends", () => (room as any).time >= room.wizards.get(client.sessionId).ready);
    client.send("cast", { mix: "w", self: false, x: 0, y: 9 });
    client.send("mix", "f");
    for (let i = 0; i < 100 && player.mix !== "f"; i++) { await (room as any).waitForNextTimestep(); }
    assert.strictEqual(player.mix, "f");
    assert.strictEqual(room.wizards.get(client.sessionId).stats.casts, 1, "nothing left to cast it with");
  });

  it("leaves guards at home until somebody comes, and lets every starting element beat them", async () => {
    for (const start of ["s", "l", "v"]) {
      const { room, client, player, run } = await journey(start);
      const at = [...room.beasts.values()].map(({ body }) => ({ ...body }));
      for (let i = 0; i < 60; i++) { (room as any).step({ dt: 1 / 30 }); }
      [...room.beasts.values()].forEach(({ body }, i) => assert.ok(Math.hypot(body.x - at[i].x, body.y - at[i].y) < 1.5));
      for (const beast of [...room.beasts.values()].slice(1)) { room.removeBeast(beast); }
      const [beast] = room.beasts.values();
      beast.rests = Infinity;
      const { id } = beast;
      run("it's beaten", () => {
        player.hp = WIZARD_HP;
        Object.assign(player, { x: beast.body.x + 1, y: beast.body.y, alive: true });
        room.cast(client.sessionId, start.repeat(3), false, beast.body.x, beast.body.y);
        return !room.beasts.has(id);
      }, 12);
      await colyseus.cleanup();
    }
  });

  it("brings the wizard after the guards, and his defeat unlocks the element for good", async () => {
    const { room, player, run, clear, boss, key } = await journey("f");
    assert.strictEqual(room.state.biome, "w");
    clear();
    run("the wizard comes", () => !!boss(), 4);
    Object.assign(player, { x: 0, y: -4 });
    run("he casts at them", () => player.hp < WIZARD_HP || player.y !== -4, 12);
    const { hp } = boss().state;
    Object.assign(boss().body, { x: 20, y: 5, kx: 40 });
    run("nobody just pushes him off", () => boss().state.hp <= hp - 60 && onLand(boss().body.x, boss().body.y), 1);
    player.pouch = "wi";
    room.hurtBeast(boss(), 99999, null);
    assert.deepStrictEqual([room.state.phase, player.known, player.pouch, room.state.next], ["break", "fw", "i", "i"]);
    run("on to the next land", () => room.state.biome === "i" && room.state.phase === "wave", 12);
    // it counts in the ordinary game too, and the next journey goes on from there
    const again = await journey("w", key);
    assert.deepStrictEqual([again.player.known, again.room.state.biome], ["w", "f"]);
    const other = await colyseus.createRoom<MyRoomState>("my_room", {});
    const client = await colyseus.connectTo(other, { key });
    assert.strictEqual(other.state.players.get(client.sessionId).waves, 0);
    assert.ok(other.state.players.get(client.sessionId).known.includes("w"));
  });

  it("pays for every knock-out with brew, and tries the same land again without it", async () => {
    const { room, client, player, run } = await journey("i");
    const wizard = room.wizards.get(client.sessionId);
    room.hurtWizard(wizard, 999);
    assert.strictEqual(room.state.cauldron, CAULDRON_HP - 60);
    for (let i = 0; i < 4; i++) {
      run("they come back", () => player.alive, 4);
      room.hurtWizard(wizard, 999);
    }
    assert.strictEqual(room.state.phase, "lost");
    player.pouch = "ww";
    const { biome } = room.state;
    room.messages.again();
    assert.deepStrictEqual([room.state.phase, room.state.biome, room.state.cauldron, player.pouch], ["wave", biome, CAULDRON_HP, ""]);
  });

  it("goes all the way through ten lands and back home, with every wizard casting", async () => {
    const { room, player, run, clear, boss } = await journey("f");
    const lands: string[] = [];
    while (room.state.phase !== "won") {
      lands.push(room.state.biome);
      clear();
      run("the wizard comes", () => !!boss(), 4);
      const { id } = boss();
      let shown = 0;
      const { broadcast } = room;
      room.broadcast = ((type: any, event: any, ...rest: any[]) => { if (type === "cast" && event.by === id) { shown++; } return (broadcast as any).call(room, type, event, ...rest); }) as any;
      run(`${room.state.biome} casts everything it knows`, () => {
        player.hp = WIZARD_HP;
        room.state.cauldron = CAULDRON_HP;
        return shown >= 4;
      }, 60);
      room.broadcast = broadcast;
      room.hurtBeast(boss(), 99999, null);
      run("they move on", () => room.state.phase !== "break", 12);
    }
    assert.deepStrictEqual([lands.length, new Set(lands).size, lands.at(-1)], [10, 10, "f"]);
    room.messages.again();
    assert.deepStrictEqual([room.state.biome, room.state.wave, player.known.length], ["f", 1, 10], "veterans see all of it again");
  });
});
