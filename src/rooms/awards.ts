/** What a wizard did in one run, for the results screen. */
export const newStats = () => ({
  kills: 0, launched: 0, burned: 0, healed: 0, monstersHealed: 0, frozen: 0, stolen: 0, shielded: 0, confused: 0, swims: 0, knockouts: 0, selfHarm: 0, dashes: 0, oops: 0, grands: 0, casts: 0, smashed: 0,
});
export type Stats = ReturnType<typeof newStats>;

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

const AWARDS: { stat: keyof Stats; title: string; detail: (n: number) => string }[] = [
  { stat: "launched", title: "Most friends launched", detail: (n) => count(n, "unplanned flight") },
  { stat: "kills", title: "Monster remover", detail: (n) => `${count(n, "monster")} sent home` },
  { stat: "burned", title: "Friendliest fire", detail: (n) => `${n} damage to friends` },
  { stat: "healed", title: "Actually helpful", detail: (n) => `${n} health given to friends` },
  { stat: "monstersHealed", title: "Monster's best friend", detail: (n) => `healed monsters for ${n}` },
  { stat: "swims", title: "Swamp swimmer", detail: (n) => `${count(n, "dip")} in the swamp` },
  { stat: "selfHarm", title: "Own worst enemy", detail: (n) => `${n} damage to themselves` },
  { stat: "frozen", title: "Cold shoulder", detail: (n) => `${count(n, "friend")} frozen solid` },
  { stat: "stolen", title: "Soul collector", detail: (n) => `stole ${n} health` },
  { stat: "shielded", title: "Walking umbrella", detail: (n) => `${count(n, "shield")} given to friends` },
  { stat: "confused", title: "Bad sense of direction", detail: (n) => `${count(n, "friend")} sent the wrong way` },
  { stat: "oops", title: "Meant to do that", detail: (n) => count(n, "oops", "oopses") },
  { stat: "smashed", title: "Bad for property value", detail: (n) => `${count(n, "thing")} smashed` },
  { stat: "grands", title: "Show-off", detail: (n) => count(n, "grand spell") },
  { stat: "dashes", title: "Human cannonball", detail: (n) => `launched themselves ${count(n, "time")}` },
  { stat: "knockouts", title: "Best nap taker", detail: (n) => `knocked out ${count(n, "time")}` },
  { stat: "casts", title: "Button masher", detail: (n) => `${count(n, "spell")} cast` },
];
const MAX_AWARDS = 6;

/** One award for everyone first, each for something they did most, then the rest in order. */
export function giveAwards<T extends { stats: Stats }>(wizards: T[]) {
  const earned = AWARDS.flatMap(({ stat, title, detail }) => {
    const best = Math.max(...wizards.map((wizard) => wizard.stats[stat]));
    return best > 0 ? [{ title, detail: detail(best), wizard: wizards.find((wizard) => wizard.stats[stat] === best) }] : [];
  });
  const given = new Set(wizards.map((wizard) => earned.find((award) => award.wizard === wizard)).filter(Boolean));
  for (const award of earned) { if (given.size < MAX_AWARDS) { given.add(award); } }
  const consolation = wizards.filter((wizard) => !earned.some((award) => award.wizard === wizard))
    .map((wizard) => ({ title: "Best hat", detail: "it really is a very good hat", wizard }));
  return [...earned.filter((award) => given.has(award)), ...consolation];
}
