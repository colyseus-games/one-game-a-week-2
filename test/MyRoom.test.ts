import assert from "assert";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";
import { MyRoomState, type MoveInput } from "../src/rooms/schema/MyRoomState.js";
import { testCampaign } from "./campaign.js";
import { ticket, useTickets } from "./tickets.js";
import type { MyRoom } from "../src/rooms/MyRoom.js";
import { ALLIES, isSummon } from "../src/shared/allies.js";
import { PROPS, SCENERY } from "../src/shared/scenery.js";
import { GRANDS, GRAND_COOLDOWN, GRAND_KINDS } from "../src/shared/grands.js";
import { BONK_DAMAGE, BOSS_HP_EACH, BURSTS, CAULDRON_HP, ISLAND_R, MONSTERS, WIZARD_HP, WIZARD_SPEED } from "../src/shared/constants.js";

describe("testing your Colyseus app", () => {
  useTickets();
  let colyseus: ColyseusTestServer<typeof appConfig>;

  before(async () => colyseus = await boot(appConfig));
  after(async () => colyseus.shutdown());

  beforeEach(async () => {
    await colyseus.cleanup();
  });

  testCampaign(() => colyseus);

  it("advances a player from its buffered input", async () => {
    const room = await colyseus.createRoom<MyRoomState>("my_room", {});
    const client1 = await colyseus.connectTo(room);

    const player = room.state.players.get(client1.sessionId);
    assert.ok(player, "a Player is created on join");
    const startX = player.x;

    const input = client1.input<MoveInput>({ mode: "reliable" });
    input.data.moveX = 1;
    input.data.moveY = 0;
    input.send();

    await room.waitForNextMessage();  // the input reaches the server
    await room.waitForNextTimestep(); // the step that consumes it runs

    assert.ok(player.x > startX, "the buffered input advanced the player");
  });

  it("knows players who signed in with Discord by name, and nobody else", async () => {
    const guest = "g".repeat(48);
    const { data } = await colyseus.http.post("/account/discord", { body: { key: guest, ticket: ticket({ id: "room", name: "Ana" }) } } as any) as any;
    const room = await colyseus.createRoom<MyRoomState>("my_room", {});
    const ana = await colyseus.connectTo(room, { key: data.key });
    const other = await colyseus.connectTo(room, {});
    assert.strictEqual(room.state.players.get(ana.sessionId).name, "Ana");
    assert.match(room.state.players.get(other.sessionId).name, /^Guest/);
    assert.ok(!JSON.stringify(room.state.toJSON()).includes(data.key));
    await assert.rejects(async () => colyseus.http.post("/account/discord", { body: { key: guest, ticket: "made.up" } } as any));
    await colyseus.http.post("/account/leave", { body: { key: data.key } } as any);
    const who = await colyseus.http.post("/account/who", { body: { key: data.key } } as any) as any;
    assert.strictEqual(who.data.name, null);
  });

  it("clamps input that is out of range", async () => {
    const room = await colyseus.createRoom<MyRoomState>("my_room", {});
    const client1 = await colyseus.connectTo(room);

    const player = room.state.players.get(client1.sessionId);
    const startX = player.x;

    // A modified client claiming a huge axis value: sanitize clamps it to 1.
    const input = client1.input<MoveInput>({ mode: "reliable" });
    input.data.moveX = 100 as any;
    input.send();

    await room.waitForNextMessage();
    await room.waitForNextTimestep();

    // one input is at most one step of travel, whatever the client asked for
    assert.ok(player.x > startX && player.x - startX <= WIZARD_SPEED / 30, `moved ${player.x - startX}`);
  });

  it("shows two players each other's movement", async () => {
    const room = await colyseus.createRoom<MyRoomState>("my_room", {});
    const client1 = await colyseus.connectTo(room);
    const client2 = await colyseus.connectTo(room);
    await client2.waitForNextPatch();
    assert.strictEqual(client2.state.players.size, 2);

    const startX = client2.state.players.get(client1.sessionId)!.x;
    const input = client1.input<MoveInput>({ mode: "reliable" });
    input.data.moveX = 1;
    input.send();
    await room.waitForNextMessage();
    await room.waitForNextTimestep();

    // the next patch may have left the server before the step, so give the move a few
    const x = () => client2.state.players.get(client1.sessionId)!.x;
    for (let i = 0; i < 10 && x() === startX; i++) await client2.waitForNextPatch();
    assert.ok(x() > startX);
  });

  /** Steps are 1/30 s: waits for the simulation to get somewhere, however slow the machine is. */
  async function until(room: any, what: string, done: () => boolean, steps = 300) {
    for (let i = 0; i < steps && !done(); i++) { await room.waitForNextTimestep(); }
    assert.ok(done(), what);
  }
  async function twoWizards() {
    const room = await colyseus.createRoom<MyRoomState>("my_room", {}) as any as MyRoom & { waitForNextTimestep(): Promise<void> };
    const ana = await colyseus.connectTo(room as any);
    const bob = await colyseus.connectTo(room as any);
    for (const client of [ana, bob]) { client.onMessage("*", () => {}); }
    const [a, b] = [room.state.players.get(ana.sessionId), room.state.players.get(bob.sessionId)];
    Object.assign(a, { x: 3, y: 0 });
    Object.assign(b, { x: 6, y: 0 });
    room.state.props.clear(); // nothing in the way
    room.solids = [];
    return { room, ana, bob, a, b };
  }

  it("starts over for whoever joins a finished run that nobody is looking at", async () => {
    const { room, ana, bob } = await twoWizards();
    room.finish("lost");
    await colyseus.connectTo(room as any);
    assert.strictEqual(room.state.phase, "lost", "Ana and Bob are still reading their awards");
    for (const client of [ana, bob, ...room.clients.slice(2)] as any[]) {
      if (client.reconnection) { client.reconnection.enabled = false; }
      if (client.connection) { client.connection.close(); } else { client.leave(4010); }
    }
    await until(room, "everyone is gone", () => room.clients.length === 0);
    assert.ok(room.state.players.size > 0, "their seats are still held");
    await colyseus.connectTo(room as any);
    assert.strictEqual(room.state.phase, "break");
    assert.strictEqual(room.state.wave, 1);
    assert.strictEqual(room.state.cauldron, CAULDRON_HP);
  });

  it("hits friends and monsters alike, but not the cauldron", async () => {
    const { room, ana, a, b } = await twoWizards();
    Object.assign(a, { x: 1, y: -3 });
    const beast = room.addBeast("shellback", 6, -2); // where Bob isn't flung into it
    ana.send("cast", { mix: "ffw", self: false, x: 6, y: 0 });
    await until(room, "the ball bursts on Bob", () => b.hp < WIZARD_HP);
    assert.strictEqual(b.hp, WIZARD_HP - 30);
    assert.strictEqual(beast.state.hp, 90 - 30);
    assert.strictEqual(a.hp, WIZARD_HP, "Ana was too far away");
    assert.strictEqual(room.state.cauldron, CAULDRON_HP);
    assert.strictEqual([...room.state.zones.values()][0].kind, "steam");
  });

  it("pushes as far as the water says, half as far for a Shellback", async () => {
    const { room, ana, b } = await twoWizards();
    const beast = room.addBeast("shellback", 9, 0);
    beast.body.frozen = 60; // it stays where it's pushed
    ana.send("cast", { mix: "w", self: false, x: 9, y: 0 });
    await until(room, "Bob slides", () => b.x > 6 && b.kx === 0);
    assert.ok(Math.abs(b.x - 9) < 0.1, `Bob is at ${b.x}`);
    assert.ok(Math.abs(beast.body.x - 10.5) < 0.1, `the Shellback is at ${beast.body.x}`);
  });

  it("dashes toward the cursor with water on yourself, and refuses to cast during the cooldown", async () => {
    const { room, ana, a, b } = await twoWizards();
    Object.assign(a, { x: 3, y: 3 });
    ana.send("cast", { mix: "ww", self: true, x: 3, y: 10 });
    ana.send("cast", { mix: "ww", self: true, x: 3, y: 10 });
    await until(room, "Ana dashes", () => a.y > 4 && a.ky === 0);
    assert.ok(Math.abs(a.y - 9) < 0.2, `Ana is at ${a.y}`);
    assert.strictEqual(b.y, 0);
  });

  it("doubles fire on the frozen, and heals monsters too", async () => {
    const { room, ana, b } = await twoWizards();
    const beast = room.addBeast("shellback", 6, 1);
    beast.rests = Infinity; // it only watches
    b.frozen = 5;
    ana.send("cast", { mix: "fi", self: false, x: 6, y: 0 });
    await until(room, "the blast lands", () => b.hp < WIZARD_HP);
    assert.strictEqual(b.hp, WIZARD_HP - 30);
    assert.strictEqual(beast.state.hp, 75, "it wasn't slowed yet");
    await until(room, "the cooldown ends", () => (room as any).time >= room.wizards.get(ana.sessionId).ready);
    Object.assign(b, { x: 6, y: 0 });
    ana.send("cast", { mix: "l", self: false, x: 6, y: 0 });
    await until(room, "the ring heals", () => beast.state.hp === 90);
    assert.strictEqual(b.hp, WIZARD_HP - 15);
  });

  it("shields everyone in the dome, monsters too, until the shield is used up", async () => {
    const { room, ana, bob, a, b } = await twoWizards();
    Object.assign(b, { x: 5, y: 0 });
    const beast = room.addBeast("shellback", 3, 2);
    beast.rests = Infinity;
    ana.send("cast", { mix: "ss", self: false, x: 9, y: 0 });
    await until(room, "the dome is up", () => a.shield === 30);
    assert.deepStrictEqual([b.shield, beast.state.shield], [30, 30]);
    bob.send("cast", { mix: "fff", self: true, x: 9, y: 0 });
    await until(room, "Bob burns himself", () => b.hp < WIZARD_HP);
    assert.deepStrictEqual([b.hp, b.shield], [WIZARD_HP - 15, 0]);
    await until(room, "the other shields fade", () => a.shield === 0 && beast.state.shield === 0);
    assert.strictEqual(a.hp, WIZARD_HP);
  });

  it("gives the caster what death takes from others", async () => {
    const { room, ana, a, b } = await twoWizards();
    a.hp = 50;
    b.hp = 15;
    ana.send("cast", { mix: "dd", self: false, x: 9, y: 0 });
    await until(room, "Bob is reaped", () => !b.alive);
    assert.strictEqual(a.hp, 65, "only what Bob had left");
  });

  it("sends the confused backwards, and monsters after an illusion that pops when it's hit", async () => {
    const { room, ana, bob, a, b } = await twoWizards();
    ana.send("cast", { mix: "v", self: false, x: 6, y: 0 });
    await until(room, "Bob is confused", () => b.dizzy > 0);
    const input = bob.input<MoveInput>({ mode: "reliable" });
    input.data.moveX = 1;
    input.send();
    await until(room, "Bob walks the wrong way", () => b.x !== 6);
    assert.ok(b.x < 6);
    Object.assign(b, { x: 0, y: -12 });
    Object.assign(a, { x: 0, y: 12 });
    const decoys = () => [...room.state.zones.values()].filter((zone) => zone.kind === "decoy");
    assert.strictEqual(decoys().length, 1);
    await until(room, "the cooldown ends and the first illusion fades", () => (room as any).time >= room.wizards.get(ana.sessionId).ready && decoys().length === 0);
    Object.assign(a, { x: 6, y: 9 });
    ana.send("cast", { mix: "vvv", self: false, x: 10, y: 0 });
    await until(room, "a new illusion", () => decoys().length === 1);
    const beast = room.addBeast("bogling", 13, 0);
    const { x, y } = decoys()[0];
    await until(room, "the Bogling pops it", () => decoys().length === 0, 150);
    assert.ok(Math.hypot(beast.body.x - x, beast.body.y - y) < 2, "it went for the illusion");
    assert.strictEqual(room.state.cauldron, CAULDRON_HP);
  });

  it("brings back a wizard who fell in the swamp, and never lets one walk in", async () => {
    const { room, bob, ana, b } = await twoWizards();
    Object.assign(b, { x: ISLAND_R - 0.05, y: 3 - 0.05 });
    b.x = Math.sqrt(ISLAND_R ** 2 - 9) - 0.05;
    const input = bob.input<MoveInput>({ mode: "reliable" });
    for (let i = 0; i < 10; i++) { input.data.moveX = 1; input.send(); }
    const before = b.y;
    await until(room, "Bob walks along the shore", () => b.y < before);
    assert.ok(b.alive);
    Object.assign(b, { x: 14.5, y: 14 });
    Object.assign(room.state.players.get(ana.sessionId), { x: 10.5, y: 10.2 });
    ana.send("cast", { mix: "www", self: false, x: 16, y: 15.6 });
    await until(room, "Bob falls in", () => !b.alive);
    assert.strictEqual(room.wizards.get(bob.sessionId).stats.swims, 1);
    await until(room, "Bob comes back", () => b.alive);
    assert.strictEqual(b.hp, WIZARD_HP);
    assert.ok(Math.hypot(b.x, b.y) < 4);
  });

  it("plays five waves to a win, hands out awards and starts over", async () => {
    const { room, ana, a } = await twoWizards();
    const step = () => (room as any).step({ dt: 1 / 30 });
    const themes = new Set<string>();
    for (let wave = 1; wave <= 5; wave++) {
      for (let i = 0; i < 30 * 10 && room.state.phase === "break"; i++) { step(); }
      assert.strictEqual(room.state.phase, "wave");
      assert.strictEqual(room.state.wave, wave);
      themes.add(room.state.theme);
      const expected = room.state.left;
      assert.ok(expected >= 10, "a real crowd");
      let met = 0;
      const seen = new Set<string>();
      for (let i = 0; i < 30 * 200 && room.state.phase === "wave"; i++) {
        step();
        for (const beast of [...room.beasts.values()]) {
          if (!seen.has(beast.id)) { seen.add(beast.id); met++; }
          beast.by = ana.sessionId;
          Object.assign(beast.body, { x: 30, y: 30, vx: 0, vy: 0, kx: 10 }); // over the edge
        }
      }
      // the rest leaves with the boss
      assert.strictEqual(met, wave === 5 ? 1 : expected, `wave ${wave}`);
    }
    assert.strictEqual(room.state.phase, "won");
    assert.strictEqual(themes.size, 5, "no wave is like another");
    assert.ok([...room.state.awards].some((award) => award.name === a.name && award.title === "Monster remover"));
    assert.strictEqual(new Set([...room.state.awards].map((award) => award.name)).size, 2, "everyone gets something");
    ana.send("again");
    await until(room, "a new run", () => room.state.phase === "break" && room.state.wave === 1);
    assert.strictEqual(room.state.awards.length, 0);
  });

  it("is lost when the monsters break the cauldron", async () => {
    const { room, a, b } = await twoWizards();
    Object.assign(a, { x: 0, y: 14 });
    Object.assign(b, { x: 0, y: 14 });
    (room as any).startWave();
    for (let i = 0; i < 30 * 200 && room.state.phase === "wave"; i++) {
      (room as any).step({ dt: 1 / 30 });
      Object.assign(a, { x: 0, y: 14, hp: 100 });
      Object.assign(b, { x: 0, y: 14, hp: 100 });
      if (i === 300) { room.state.cauldron = 20; }
    }
    assert.strictEqual(room.state.phase, "lost");
  });

  /** Ana far from everything, without a client's timing: `run` steps the simulation until `done`. */
  async function lab() {
    const made = await twoWizards();
    Object.assign(made.a, { x: -10, y: 0 });
    Object.assign(made.b, { x: -10, y: 2 });
    const run = (what: string, done: () => boolean, seconds = 10) => {
      for (let i = 0; i < seconds * 30 && !done(); i++) { (made.room as any).step({ dt: 1 / 30 }); }
      assert.ok(done(), what);
    };
    const idle = (kind: Parameters<MyRoom["addBeast"]>[0], x: number, y: number) => {
      const beast = made.room.addBeast(kind, x, y);
      Object.assign(beast.body, { dizzy: 0, slow: 0 });
      beast.rests = Infinity;
      return beast;
    };
    return { ...made, run, idle };
  }

  it("bonks a flung monster into another, and hurts both", async () => {
    const { room, a, ana, run, idle } = await lab();
    Object.assign(a, { x: 4, y: 0 });
    const first = idle("shellback", 6, 0);
    const second = idle("shellback", 8.4, 0);
    room.cast(ana.sessionId, "www", false, 12, 0);
    Object.assign(second.body, { kx: 0, ky: 0 }); // only the first one flies
    run("both are bonked", () => first.state.hp < 90 && second.state.hp < 90);
    assert.deepStrictEqual([first.state.hp, second.state.hp], [90 - BONK_DAMAGE, 90 - BONK_DAMAGE]);
  });

  it("sets off a chain of Poppers, and frost and death chains", async () => {
    const { room, ana, run, idle } = await lab();
    const poppers = [7, 9, 11].map((x) => idle("popper", x, 0));
    for (const { body } of poppers) { body.frozen = 5; }
    (room as any).hurtBeast(poppers[0], 99, ana.sessionId);
    run("all of them blow up", () => room.beasts.size === 0, 2);
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.kills, 3);
    const frozen = idle("bogling", 8, 0);
    const near = idle("shellback", 8, 2);
    frozen.body.slow = 5;
    (room as any).hurtBeast(frozen, 99, ana.sessionId, true);
    run("shards and souls hit the Shellback", () => near.state.hp === 90 - BURSTS.shards.monster - BURSTS.souls.monster, 1);
  });

  it("throws back whoever hits a shield, and lets goo miss those who move", async () => {
    const { room, a, b, ana, run } = await lab();
    room.cast(ana.sessionId, "sss", false, 0, 0);
    const beast = room.addBeast("bogling", -9, 0);
    run("it bounces off", () => beast.body.kx > 0);
    assert.strictEqual(a.hp, WIZARD_HP);
    room.beasts.delete(beast.id);
    room.state.monsters.delete(beast.id);
    Object.assign(a, { x: 10, y: 0, shield: 0 });
    room.addBeast("spitter", 14, 0);
    run("it spits", () => (room as any).blasts.length > 0);
    Object.assign(a, { x: 5, y: 9 });
    run("the goo lands", () => (room as any).blasts.length === 0);
    assert.deepStrictEqual([a.hp, b.hp], [WIZARD_HP, WIZARD_HP]);
  });

  it("burns those who stand in flames, and lets a wild star keep the mix", async () => {
    const { room, a, ana, run, idle } = await lab();
    Object.assign(a, { x: -6, y: 0 });
    const beast = idle("shellback", 0, 9);
    beast.body.frozen = 60;
    room.cast(ana.sessionId, "fff", false, -1, 9);
    run("the ball and then the flames hit it", () => beast.state.hp < 90 - 45);
    (room as any).addZone("star", a.x, a.y, 5, 1.2);
    run("Ana picks up the star", () => a.wild > 0);
    a.mix = "w";
    room.cast(ana.sessionId, "w", false, -14, 0);
    assert.strictEqual(a.mix, "w");
    run("it wears off", () => a.wild === 0);
  });

  it("has a boss who grows with the crowd, jumps at wizards and calls for help", async () => {
    const { room, a, b, run } = await lab();
    room.state.phase = "wave";
    room.state.wave = 5;
    const boss = room.addBeast("boss", 12, 0);
    assert.strictEqual(boss.state.hp, MONSTERS.boss.hp + BOSS_HP_EACH);
    run("he jumps", () => boss.leap !== null, 12);
    run("and lands on somebody", () => a.hp < WIZARD_HP || b.hp < WIZARD_HP, 3);
    boss.state.hp = 300;
    run("help arrives", () => room.beasts.size > 4, 6);
    (room as any).hurtBeast(boss, 9999, null);
    run("they all leave with him", () => room.state.phase === "won", 1);
  });

  it("casts a grand spell while the star shines, and the ordinary mix until it does again or on yourself", async () => {
    const { room, a, ana, run } = await lab();
    const kinds = () => [...room.state.zones.values()].map(({ kind }) => kind);
    room.cast(ana.sessionId, "wfi", true, 0, 0);
    assert.deepStrictEqual(kinds(), ["steam", "ice"]);
    run("the cooldown ends", () => kinds().length === 0);
    room.cast(ana.sessionId, "wfi", false, 0, 0);
    assert.deepStrictEqual(kinds(), ["cloud"]);
    run("the star is dark", () => a.grand > GRAND_COOLDOWN - 2);
    run("the cooldown ends", () => (room as any).time >= room.wizards.get(ana.sessionId).ready);
    room.cast(ana.sessionId, "wfi", false, 0, 0);
    assert.deepStrictEqual(kinds(), ["cloud", "steam", "ice"]);
    run("it shines again", () => a.grand === 0, GRAND_COOLDOWN + 1);
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.grands, 1);
  });

  it("hurts monsters with every grand spell but the healing one, and cleans up", async () => {
    for (const kind of GRAND_KINDS.filter((each) => each !== "dawn" && each !== "portal" && !isSummon(each))) {
      const { room, a, ana, run, idle } = await lab();
      Object.assign(a, { x: -4, y: 9, aim: 0 });
      // meteors land at random, so they get a crowd
      const beasts = [[1, 9], [2, 10], [2, 8], [3, 9]].map(([x, y]) => idle("shellback", x, y));
      room.cast(ana.sessionId, GRANDS[kind].mix, false, kind === "nothing" ? 0 : 2, 9);
      assert.strictEqual(room.state.zones.size, 1);
      run(`${kind} ends`, () => room.state.zones.size === 0 && room.blasts.length === 0, 8);
      assert.ok(beasts.some(({ state }) => state.hp < 90), `${kind} hit nobody`);
      await colyseus.cleanup();
    }
  });

  it("lifts everyone and drops them, and pulls them into the abyss", async () => {
    const { room, b, ana, run, idle } = await lab();
    const beast = idle("shellback", -6, 8);
    Object.assign(b, { x: -6, y: 6.5 });
    room.cast(ana.sessionId, "llv", false, -6, 7);
    assert.ok(beast.body.dizzy > 2 && b.dizzy > 2);
    run("they come down", () => b.hp === WIZARD_HP - BURSTS.drop.wizard && beast.state.hp === 90 - BURSTS.drop.monster, 3);
    Object.assign(b, { x: 10, y: -10 });
    const wizard = room.wizards.get(ana.sessionId);
    wizard.grandReady = wizard.ready = 0;
    const far = idle("bogling", -6, 11);
    Object.assign(far.body, { frozen: 60 });
    Object.assign(far.state, { hp: 1000, full: 1000 });
    room.cast(ana.sessionId, "ddv", false, -6, 7);
    run("it's sucked in", () => Math.hypot(far.body.x + 6, far.body.y - 7) < 1, 3);
  });

  it("brings back the knocked out, and heals", async () => {
    const { room, a, b, ana, bob, run } = await lab();
    a.hp = 30;
    room.hurtWizard(room.wizards.get(bob.sessionId), 200);
    assert.ok(!b.alive);
    room.cast(ana.sessionId, "lfl", false, -8, 0);
    assert.ok(b.alive && a.hp === 80 && b.hp === WIZARD_HP);
    assert.ok(Math.hypot(b.x + 8, b.y) < 1.5, "right there");
    run("with wild magic", () => b.wild > 0);
  });

  it("calls friends who fight for a while, and take hits for you", async () => {
    for (const kind of GRAND_KINDS.filter(isSummon)) {
      const { room, a, ana, run, idle } = await lab();
      Object.assign(a, { x: -4, y: 9 });
      const beasts = [[3, 9], [3.5, 10.5]].map(([x, y]) => idle("shellback", x, y));
      const snack = idle("bogling", 2, 8);
      room.cast(ana.sessionId, GRANDS[kind].mix, false, 0, 9);
      assert.strictEqual(room.state.allies.size, ALLIES[kind].count);
      run(`${kind} hits somebody`, () => beasts.some(({ state }) => state.hp < 90) || !room.beasts.has(snack.id), 6);
      run(`${kind} leaves`, () => room.state.allies.size === 0, ALLIES[kind].seconds + 1);
      await colyseus.cleanup();
    }
    const { room, ana, run } = await lab();
    room.cast(ana.sessionId, "lee", false, 0, 9);
    const golem = [...room.state.allies.values()][0];
    room.addBeast("bogling", 4, 12);
    run("the Pet Rock is hit", () => golem.hp < ALLIES.golem.hp, 5);
  });

  it("sends monsters back to the docks", async () => {
    const { room, a, ana, run, idle } = await lab();
    Object.assign(a, { x: 0, y: 4 });
    const beast = idle("shellback", 0, 8);
    room.cast(ana.sessionId, "voo", false, 0, 8);
    run("it's gone", () => beast.body.y < -ISLAND_R, 2);
  });

  it("breaks scenery: trees fall on monsters, and barrels set each other off", async () => {
    const { room, a, ana, run, idle } = await lab();
    Object.assign(a, { x: 4, y: 8 });
    const tree = room.addProp("treeA", 8, 8, 0);
    const under = idle("shellback", 8 + PROPS.treeA.falls, 8);
    room.hurtProp(tree, 10, 0, null);
    assert.ok(room.state.props.has(tree), "it takes more than that");
    room.hurtProp(tree, 100, 0, ana.sessionId);
    run("it lands on the Shellback", () => under.state.hp === 90 - BURSTS.timber.monster, 1);
    for (const x of [6, 8, 10]) { room.addProp("barrel", x, -8, 0); }
    room.cast(ana.sessionId, "f", false, 5, 8); // far from the barrels
    run("the ball is gone", () => (room as any).shots.length === 0);
    assert.strictEqual(room.state.props.size, 3);
    room.burst("egg", 5, -8, ana.sessionId);
    run("all three went off", () => room.state.props.size === 0, 2);
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.smashed, 4);
  });

  it("raises boulders that block and crumble, tears holes only the flung fall into, and blinks", async () => {
    const { room, a, ana, run, idle } = await lab();
    room.cast(ana.sessionId, "eee", false, -4, 0);
    const kinds = () => [...room.state.props.values()].map(({ kind }) => kind);
    assert.deepStrictEqual(kinds(), ["boulder", "boulder", "boulder"]);
    run("they crumble", () => kinds().length === 0, 12);
    room.addHole(0, 10, 60, ana.sessionId);
    const walker = room.addBeast("bogling", 0, 14);
    Object.assign(room.state.players.get(ana.sessionId), { x: -10, y: -10 });
    run("it walks around", () => walker.body.y < 7, 8);
    assert.ok(room.beasts.has(walker.id));
    const flung = idle("bogling", 0, 13);
    flung.body.ky = -18;
    run("it falls in", () => !room.beasts.has(flung.id), 1);
    Object.assign(a, { x: -10, y: 0 });
    room.cast(ana.sessionId, "oo", true, 0, 0);
    assert.ok(Math.abs(a.x + 5) < 0.3, `Ana is at ${a.x}`);
  });

  it("unlocks elements by surviving waves, and remembers them", async () => {
    const key = "k".repeat(48);
    const room = await colyseus.createRoom<MyRoomState>("my_room", {}) as any as MyRoom & { waitForNextTimestep(): Promise<void> };
    assert.strictEqual(room.state.props.size, SCENERY.length);
    const ana = await colyseus.connectTo(room as any, { key });
    ana.onMessage("*", () => {});
    const player = room.state.players.get(ana.sessionId);
    const { waves } = player;
    ana.send("mix", "t");
    ana.send("mix", "f");
    await until(room, "only what she has", () => player.mix === "f");
    ana.send("cast", { mix: "t", self: false, x: 5, y: 5 });
    ana.send("mix", "w");
    await until(room, "the messages arrive", () => player.mix === "w");
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.casts, 0);
    for (let wave = 0; wave < 2; wave++) {
      room.startWave();
      (room as any).packs = [];
      (room as any).step({ dt: 1 / 30 });
    }
    assert.strictEqual(player.waves, waves + 2);
    ana.send("mix", "t");
    await until(room, "now she has Storm", () => player.mix === "t");
    const other = await colyseus.createRoom<MyRoomState>("my_room", {});
    const again = await colyseus.connectTo(other, { key });
    assert.strictEqual(other.state.players.get(again.sessionId).waves, waves + 2);
  });

  /** A wizard made from the menu, with the clock in our hands. */
  async function adventure(key = `hero${Math.random()}`.padEnd(48, "h")) {
    const ask = async (what: object) => (await colyseus.http.post("/heroes", { body: { key, ...what } } as any) as any).data;
    const room = await colyseus.createRoom<MyRoomState>("my_room", {}) as any as MyRoom;
    const join = async () => {
      const client = await colyseus.connectTo(room as any, { key });
      client.onMessage("*", () => {});
      return { client, player: room.state.players.get(client.sessionId), wizard: room.wizards.get(client.sessionId) };
    };
    const step = (seconds: number) => { for (let i = 0; i < seconds * 30; i++) { (room as any).step({ dt: 1 / 30 }); } };
    return { ask, room, join, step, key };
  }
  const LOOK = { hat: 1, hatColor: 2, cloak: 3, cloakColor: 4, staff: 1 };

  it("makes wizards, and refuses those that make no sense", async () => {
    const { ask, join } = await adventure();
    assert.deepStrictEqual((await ask({})).heroes, []);
    assert.deepStrictEqual((await ask({ create: { name: [0, 99], look: LOOK } })).heroes, []);
    assert.deepStrictEqual((await ask({ create: { name: [0, 1], look: { ...LOOK, hat: 1.5 } } })).heroes, []);
    await ask({ create: { name: [0, 1], look: LOOK } });
    const { heroes, playing } = await ask({ create: { name: [1, 1], look: LOOK } });
    assert.deepStrictEqual([heroes.length, playing], [2, 2]);
    assert.strictEqual((await ask({ play: 1 })).playing, 1);
    const { player, wizard } = await join();
    assert.deepStrictEqual([player.name, player.look, player.level], ["Fizzle Bogfoot", "1,2,3,4,1", 1]);
    assert.strictEqual(wizard.hero.id, 1);
    for (let i = 0; i < 12; i++) { await ask({ create: { name: [1, 1], look: LOOK } }); }
    assert.strictEqual((await ask({})).heroes.length, 8);
  });

  it("changes a wizard's name and look, and nothing else", async () => {
    const { ask, room, join } = await adventure();
    await ask({ create: { name: [0, 1], look: LOOK } });
    await ask({ create: { name: [1, 1], look: LOOK } });
    const { player } = await join();
    room.reward(150);
    const look = { hat: 2, hatColor: 0, cloak: 1, cloakColor: 3, staff: 0 };
    for (const edit of [{ id: 9, name: [2, 2], look }, { id: 2, name: [2, 99], look }, { id: 2, name: [2, 2], look: { ...look, staff: -1 } }, { id: 2 }]) {
      assert.strictEqual((await ask({ edit })).heroes[1].name, "Bramble Bogfoot");
    }
    await ask({ edit: { id: 1, name: [3, 3], look } });
    const { heroes, playing } = await ask({ edit: { id: 2, name: [2, 2], look, level: 30 } });
    assert.deepStrictEqual(heroes.map(({ name }: any) => name), ["Puddle Kettleby", "Mumble Hexley"]);
    assert.deepStrictEqual([heroes[1].look, heroes[1].level, heroes[1].xp, playing], [look, 2, 50, 2]);
    assert.deepStrictEqual([player.name, player.look], ["Mumble Hexley", "2,0,1,3,0"], "a room they're in shows it");
  });

  it("gives everyone an item when somebody picks one up, and keeps experience and items", async () => {
    const { ask, room, join, step, key } = await adventure();
    const { client, player, wizard } = await join();
    const other = await colyseus.connectTo(room as any, {});
    other.onMessage("*", () => {});
    room.dropLoot(0, 12);
    Object.assign(player, { x: 0, y: 12 });
    step(0.1);
    assert.strictEqual(room.state.loot.size, 0);
    assert.deepStrictEqual([...room.wizards.values()].map(({ hero }) => hero.bag.length), [1, 1]);
    room.reward(150);
    assert.deepStrictEqual([player.level, player.xp, player.maxHp], [2, 35, 103]);
    client.send("gear", { do: "wear", item: 1 });
    await until(room, "it's on", () => Object.keys(wizard.hero.worn).length === 1);
    room.reward(10);
    await client.leave();
    await until(room, "they left", () => room.wizards.size === 1);
    const { heroes } = await ask({ key });
    assert.deepStrictEqual([heroes[0].level, heroes[0].xp, Object.keys(heroes[0].worn).length], [2, 60, 1]);
    const again = await join();
    assert.strictEqual(again.player.level, 2);
  });

  it("hurts monsters more with items, never friends, and sets things off", async () => {
    const { room, join, step } = await adventure();
    const { client, player, wizard } = await join();
    const friend = await colyseus.connectTo(room as any, {});
    friend.onMessage("*", () => {});
    const other = room.state.players.get(friend.sessionId);
    room.state.props.clear();
    room.solids = [];
    // twice the damage, every hit critical, and everything beaten explodes
    const mods: [string, number][] = [["power", 100], ["crit", 100], ["kill_shards", 100], ["life", 50]];
    wizard.hero.bag.push({ id: 900, kind: "staff", base: 0, rarity: 2, level: 1, mods });
    client.send("gear", { do: "wear", item: 900 });
    await until(room, "the staff is in hand", () => player.maxHp === 150);
    const place = () => { Object.assign(player, { x: 0, y: 10 }); Object.assign(other, { x: 6, y: 10.5 }); };
    place();
    const near = room.addBeast("shellback", 6, 9);
    const far = room.addBeast("shellback", 6, 7);
    for (const beast of [near, far]) { beast.rests = Infinity; beast.body.frozen = 60; beast.state.hp = beast.state.full = 300; }
    near.state.hp = 50;
    const before = other.hp;
    room.cast(client.sessionId, "d", false, 6, 10);
    step(0.1);
    assert.strictEqual(near.state.hp, 50, "out of a scythe's reach");
    wizard.ready = 0;
    place();
    near.body.frozen = 0; // or it bursts by itself, and that hurts friends
    room.cast(client.sessionId, "f", false, 6, 10);
    for (let i = 0; i < 20 && room.beasts.has(near.id); i++) { step(1 / 30); }
    assert.ok(!room.beasts.has(near.id), "15 damage, doubled twice");
    assert.strictEqual(other.hp, before - 15);
    step(0.5);
    assert.ok(far.state.hp <= 300 - 40, `the shards hit with double damage too: ${far.state.hp}`);
    assert.strictEqual(other.hp, before - 15, "and leave friends alone");
  });

  it("ignores casts that make no sense", async () => {
    const { room, ana, b } = await twoWizards();
    for (const message of [null, { mix: "ffff", x: 6, y: 0 }, { mix: "x", x: 6, y: 0 }, { mix: "f", x: NaN, y: 0 }, { mix: "f", x: "6", y: 0 }]) { ana.send("cast", message); }
    ana.send("mix", "fw");
    await until(room, "the last message arrives", () => room.state.players.get(ana.sessionId).mix === "fw");
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.casts, 0);
    assert.strictEqual(b.hp, WIZARD_HP);
  });
});
