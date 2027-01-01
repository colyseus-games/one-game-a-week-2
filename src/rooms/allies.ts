import { ALLIES, type AllyKind } from "../shared/allies.js";
import { ISLAND_R, MONSTERS } from "../shared/constants.js";
import { moveBody, onLand, type Body } from "../shared/movement.js";
import type { Beast, MyRoom } from "./MyRoom.js";
import { Ally } from "./schema/MyRoomState.js";

/** A summoned friend did its thing. What it throws, or its tongue, gets there in `seconds`. */
export interface ActEvent { id: string; kind: AllyKind; x: number; y: number; seconds: number; }

interface Friend { id: string; kind: AllyKind; state: Ally; body: Body; by: string; ends: number; next: number; circle: number; }

/** Bigger ones don't fit in the toad. */
const SWALLOWS = 45;

/** Friends that grand spells call for. Spells pass through them, and only monsters hurt them. */
export function createAllies(room: MyRoom) {
  const friends = new Map<string, Friend>();
  let ids = 0;
  const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  function remove(id: string) {
    friends.delete(id);
    room.state.allies.delete(id);
  }

  /** What each does once a monster is close enough. */
  function act({ id, kind, body, by }: Friend, prey: Beast) {
    const { damage } = ALLIES[kind];
    let seconds = 0.12;
    let { x, y } = prey.body;
    if (kind === "bones") { room.hurtBeast(prey, damage, by); }
    if (kind === "toad") { room.hurtBeast(prey, prey.state.full <= SWALLOWS ? 999 : damage, by); }
    if (kind === "golem") { room.burst("stomp", body.x, body.y, by); }
    if (kind === "snowmen" || kind === "clones") {
      seconds = 0.45;
      // a little ahead of those who walk
      x += prey.body.vx * seconds * 0.8;
      y += prey.body.vy * seconds * 0.8;
      room.blasts.push({ kind: kind === "clones" ? "trick" : "snowball", x, y, by, at: room.time + seconds });
    }
    if (kind === "chicken") {
      seconds = 0.4;
      ({ x, y } = body);
      room.blasts.push({ kind: "egg", x, y, by, at: room.time + seconds });
    }
    room.broadcast("act", { id, kind, x, y, seconds } satisfies ActEvent);
  }

  return {
    clear() {
      friends.clear();
      room.state.allies.clear();
    },
    summon(kind: AllyKind, by: string, x: number, y: number) {
      const { count, hp, seconds, radius } = ALLIES[kind];
      const inland = Math.min(1, (ISLAND_R - 1) / Math.max(1, Math.hypot(x, y)));
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + 0.5;
        const out = count > 1 ? 1.4 : 0;
        const body: Body = { x: x * inland + Math.cos(angle) * out, y: y * inland + Math.sin(angle) * out, vx: 0, vy: 0, kx: 0, ky: 0, slow: 0, frozen: 0, dizzy: 0, ice: false };
        // out of the pot, and of whatever stands there
        moveBody(body, 0, 0, 0, radius, 0, room.solids);
        const id = `a${++ids}`;
        const state = new Ally({ kind, x: body.x, y: body.y, hp, robe: room.wizards.get(by)?.player.robe ?? 0, look: room.wizards.get(by)?.player.look ?? "" });
        room.state.allies.set(id, state);
        friends.set(id, { id, kind, state, body, by, ends: room.time + seconds, next: room.time + 0.6 + i * 0.25, circle: angle });
      }
    },
    /** Those that monsters can go for: the ones they can't resist, or the others. */
    targets: (taunting: boolean) => [...friends.values()].filter(({ kind }) => ALLIES[kind].hp > 0 && !!ALLIES[kind].taunt === taunting),
    radius: (id: string): number | undefined => friends.has(id) ? ALLIES[friends.get(id).kind].radius : undefined,
    /** Returns whether that was a friend. */
    hurt(id: string, damage: number): boolean {
      const friend = friends.get(id);
      if (!friend) { return false; }
      friend.state.hp = Math.max(0, friend.state.hp - damage);
      if (friend.state.hp === 0) { remove(id); }
      return true;
    },
    splash(x: number, y: number, r: number, damage: number) {
      for (const { id, kind, body } of [...friends.values()]) {
        if (ALLIES[kind].hp > 0 && far(body, { x, y }) < r + ALLIES[kind].radius) { this.hurt(id, damage); }
      }
    },
    step(dt: number) {
      for (const friend of [...friends.values()]) {
        const { id, kind, state, body, by } = friend;
        const { speed, radius, reach, rest, sight } = ALLIES[kind];
        if (room.time >= friend.ends) { remove(id); continue; }
        const flies = kind === "chicken";
        const gap = (beast: Beast) => far(beast.body, body) - radius - MONSTERS[beast.kind].radius;
        let prey: Beast | null = null;
        for (const beast of room.beasts.values()) {
          if (gap(beast) < sight && (!prey || gap(beast) < gap(prey))) { prey = beast; }
        }
        const owner = room.wizards.get(by)?.player;
        // without monsters, they stay around whoever called them
        const to = prey?.body ?? (owner?.alive ? owner : { x: 0, y: 0 });
        const distance = Math.max(0.01, far(to, body));
        const close = prey ? gap(prey) <= reach * 0.9 : distance < 3;
        let [dirX, dirY] = [(to.x - body.x) / distance, (to.y - body.y) / distance];
        if (flies) {
          // round and round over them
          friend.circle += dt * 2.6;
          const [gx, gy] = [to.x + Math.cos(friend.circle) * 1.1, to.y + Math.sin(friend.circle) * 1.1];
          const left = Math.max(0.01, Math.hypot(gx - body.x, gy - body.y));
          const step = Math.min(left, speed * dt);
          body.x += ((gx - body.x) / left) * step;
          body.y += ((gy - body.y) / left) * step;
        } else {
          if (close) { [dirX, dirY] = [0, 0]; } else { [dirX, dirY] = room.steer(body, dirX, dirY, radius); }
          moveBody(body, dirX, dirY, speed, radius, dt, room.solids);
          if (!onLand(body.x, body.y, room.solids)) { remove(id); continue; }
        }
        state.x = body.x;
        state.y = body.y;
        if (prey && room.time >= friend.next && gap(prey) <= reach) {
          friend.next = room.time + rest;
          act(friend, prey);
        }
      }
    },
  };
}
