/** Friends that grand spells call for. How they fight is in `src/rooms/allies.ts`. */
export type AllyKind = "bones" | "toad" | "chicken" | "snowmen" | "clones" | "golem";
export interface AllyStats {
  count: number; seconds: number;
  /** Zero for those nothing can hit. */
  hp: number; speed: number; radius: number;
  /** How close it gets before it does its thing, and seconds between two times. */
  reach: number; rest: number;
  /** How far it notices monsters. */
  sight: number;
  damage: number;
  /** Monsters within this distance go for it before any wizard. */
  taunt?: number;
}
export const ALLIES: Record<AllyKind, AllyStats> = {
  bones: { count: 3, seconds: 14, hp: 30, speed: 4.6, radius: 0.4, reach: 0.6, rest: 0.8, sight: 14, damage: 9 },
  /** Swallows small monsters whole: the damage is for those too big to eat. */
  toad: { count: 1, seconds: 14, hp: 150, speed: 3.4, radius: 0.9, reach: 5, rest: 1.7, sight: 14, damage: 25 },
  chicken: { count: 1, seconds: 9, hp: 0, speed: 6.5, radius: 0.5, reach: 1.2, rest: 0.5, sight: 40, damage: 0 },
  snowmen: { count: 3, seconds: 14, hp: 45, speed: 0, radius: 0.5, reach: 9, rest: 1.1, sight: 9, damage: 0 },
  clones: { count: 3, seconds: 12, hp: 20, speed: 3.5, radius: 0.4, reach: 7, rest: 1, sight: 12, damage: 0 },
  golem: { count: 1, seconds: 16, hp: 250, speed: 2.4, radius: 1, reach: 0.7, rest: 1.5, sight: 14, damage: 0, taunt: 8 },
};
export const isSummon = (kind: string): kind is AllyKind => kind in ALLIES;
