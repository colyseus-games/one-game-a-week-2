import assert from "assert";
import { ColyseusTestServer, boot } from "@colyseus/testing";

import appConfig from "../src/app.config.js";
import { MyRoomState, type MoveInput } from "../src/rooms/schema/MyRoomState.js";
import { ticket, useTickets } from "./tickets.js";
import type { MyRoom } from "../src/rooms/MyRoom.js";
import { CAULDRON_HP, ISLAND_R, WIZARD_HP, WIZARD_SPEED } from "../src/shared/constants.js";

describe("testing your Colyseus app", () => {
  useTickets();
  let colyseus: ColyseusTestServer<typeof appConfig>;

  before(async () => colyseus = await boot(appConfig));
  after(async () => colyseus.shutdown());

  beforeEach(async () => {
    await colyseus.cleanup();
  });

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
    return { room, ana, bob, a, b };
  }

  it("hits friends and monsters alike, but not the cauldron", async () => {
    const { room, ana, a, b } = await twoWizards();
    const beast = room.addBeast("shellback", 6, 1);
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
    Object.assign(b, { x: 10.5, y: 10 });
    Object.assign(room.state.players.get(ana.sessionId), { x: 6.5, y: 6.2 });
    ana.send("cast", { mix: "www", self: false, x: 12, y: 11.6 });
    await until(room, "Bob falls in", () => !b.alive);
    assert.strictEqual(room.wizards.get(bob.sessionId).stats.swims, 1);
    await until(room, "Bob comes back", () => b.alive);
    assert.strictEqual(b.hp, WIZARD_HP);
    assert.ok(Math.hypot(b.x, b.y) < 4);
  });

  it("plays five waves to a win, hands out awards and starts over", async () => {
    const { room, ana, a } = await twoWizards();
    const step = () => (room as any).step({ dt: 1 / 30 });
    for (let wave = 1; wave <= 5; wave++) {
      for (let i = 0; i < 30 * 10 && room.state.phase === "break"; i++) { step(); }
      assert.strictEqual(room.state.phase, "wave");
      assert.strictEqual(room.state.wave, wave);
      const expected = wave === 5 ? 7 : (2 + 2 * wave) * 2;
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
      assert.strictEqual(met, expected, `wave ${wave}`);
    }
    assert.strictEqual(room.state.phase, "won");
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

  it("ignores casts that make no sense", async () => {
    const { room, ana, b } = await twoWizards();
    for (const message of [null, { mix: "ffff", x: 6, y: 0 }, { mix: "x", x: 6, y: 0 }, { mix: "f", x: NaN, y: 0 }, { mix: "f", x: "6", y: 0 }]) { ana.send("cast", message); }
    ana.send("mix", "fw");
    await until(room, "the last message arrives", () => room.state.players.get(ana.sessionId).mix === "fw");
    assert.strictEqual(room.wizards.get(ana.sessionId).stats.casts, 0);
    assert.strictEqual(b.hp, WIZARD_HP);
  });
});
