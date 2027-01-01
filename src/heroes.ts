import { createEndpoint } from "colyseus";
import { playerOf } from "./accounts.js";
import { loadPlayer, savePlayer } from "./storage.js";
import { CHOICES, LOOK_PARTS, MAX_HEROES, NAMES, changeGear, type Hero, type Look } from "./shared/items.js";

/** The wizards of one player. `playing` is the id of the one they played last. */
export interface Roster { heroes: Hero[]; playing: number; }

/** Those of players who are in a room, so two rooms and the menu never work on copies that overwrite each other. The rooms hear about changes. */
const live = new Map<string, { roster: Roster; rooms: Set<() => void> }>();

function read(account: string): Roster {
  const saved = loadPlayer<Partial<Roster>>(account);
  return live.get(account)?.roster ?? { heroes: saved?.heroes ?? [], playing: saved?.playing ?? 0 };
}
export function saveRoster(account: string, roster: Roster) {
  // the rest of what's saved for a player isn't ours
  savePlayer(account, { ...loadPlayer<object>(account), heroes: roster.heroes, playing: roster.playing });
}
/** `changed` is called when they put something else on from the menu. Give the same to `letGo()` in the end. */
export function hold(account: string, changed: () => void): Roster {
  const entry = live.get(account) ?? { roster: read(account), rooms: new Set() };
  entry.rooms.add(changed);
  live.set(account, entry);
  return entry.roster;
}
export function letGo(account: string, changed: () => void) {
  const entry = live.get(account);
  entry?.rooms.delete(changed);
  if (entry?.rooms.size === 0) { live.delete(account); }
}

const isIndex = (n: unknown, count: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < count;

/** What a player chooses about a wizard, or null if it makes no sense. The name comes as its two places in `NAMES`. */
function readChoices(name: unknown, look: any): Pick<Hero, "name" | "look"> | null {
  if (!Array.isArray(name) || !NAMES.every((list, i) => isIndex(name[i], list.length))) { return null; }
  if (!look || !LOOK_PARTS.every((part) => isIndex(look[part], CHOICES[part]))) { return null; }
  return { name: NAMES.map((list, i) => list[name[i]]).join(" "), look: Object.fromEntries(LOOK_PARTS.map((part) => [part, look[part]])) as unknown as Look };
}

/** A new wizard, or null if that isn't one or there are too many. */
export function createHero(roster: Roster, name: unknown, look: any): Hero | null {
  const choices = readChoices(name, look);
  if (!choices || roster.heroes.length >= MAX_HEROES) { return null; }
  const hero: Hero = { id: 1 + Math.max(0, ...roster.heroes.map(({ id }) => id)), ...choices, level: 1, xp: 0, worn: {}, bag: [], next: 1 };
  roster.heroes.push(hero);
  roster.playing = hero.id;
  return hero;
}

/** Another name and look for a wizard, who keeps their level and items. */
function editHero(roster: Roster, id: unknown, name: unknown, look: any): boolean {
  const hero = roster.heroes.find((each) => each.id === id);
  const choices = readChoices(name, look);
  if (!hero || !choices) { return false; }
  Object.assign(hero, choices);
  return true;
}

/** For the menu: a player's wizards, a new one, changes to one, another one to play, and what they wear. */
export const heroRoutes = {
  heroes: createEndpoint("/heroes", { method: "POST" }, async ({ body, error }) => {
    const { key, create, edit, play, gear } = (body ?? {}) as any;
    if (typeof key !== "string" || key.length < 20 || key.length > 100) { throw error("BAD_REQUEST", { message: "Who's asking?" }); }
    const account = playerOf(key);
    const roster = read(account);
    let changed = false;
    if (create) { changed = createHero(roster, create.name, create.look) !== null; }
    if (edit && editHero(roster, edit.id, edit.name, edit.look)) { changed = true; }
    if (roster.heroes.some(({ id }) => id === play)) { roster.playing = play; changed = true; }
    const hero = roster.heroes.find(({ id }) => id === roster.playing);
    if (gear && hero && changeGear(hero, gear)) { changed = true; }
    if (changed) {
      saveRoster(account, roster);
      for (const tell of live.get(account)?.rooms ?? []) { tell(); }
    }
    return roster;
  }),
};
