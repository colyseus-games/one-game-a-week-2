/** Simulation rate in Hz. One input advances exactly one step at this rate. */
export const TICK_RATE = 30;

/*
 * Meters, like everything in the simulation. The origin is the cauldron, and the state's `y` runs along the
 * 3D scene's `z`, toward the camera.
 */
export const ISLAND_R = 21;
/** The four entrances are docks, straight out along each axis. */
export const DOCK_END = 26;
export const DOCK_HALF = 1.5;

export const CAULDRON_R = 1.25;
export const CAULDRON_HP = 300;

export const WIZARD_R = 0.4;
export const WIZARD_HP = 100;
export const WIZARD_SPEED = 5.5;
/** Seconds between losing and coming back. */
export const RESPAWN = 3;

/** How fast pushes fade, per second. A push of `d` meters starts at `d * PUSH_DECAY` meters per second. */
export const PUSH_DECAY = 5;
export const ICE_PUSH_DECAY = 2.5;

export const WAVES = 5;
export const BREAK_SECONDS = 8;
/** Health the cauldron gets back after a wave. */
export const CAULDRON_MEND = 40;

export type MonsterKind = "bogling" | "shellback" | "popper" | "spitter" | "boss" | "archmage";
export interface MonsterStats {
  hp: number; speed: number; damage: number; radius: number;
  /** Share of a push that moves it. */
  push: number;
  /** From its body to its target's. */
  reach: number;
  /** Seconds it shows an attack before it lands, and seconds between attacks. */
  windup: number; rest: number;
  /** How far it notices a wizard. */
  sight: number;
}
export const MONSTERS: Record<MonsterKind, MonsterStats> = {
  bogling: { hp: 30, speed: 3.6, damage: 5, radius: 0.45, push: 1, reach: 0.5, windup: 0.4, rest: 1.4, sight: 4 },
  shellback: { hp: 90, speed: 1.9, damage: 15, radius: 0.75, push: 0.5, reach: 0.6, windup: 0.7, rest: 2, sight: 4 },
  // hits by blowing up, and by lobbing goo: see BURSTS for the damage
  popper: { hp: 20, speed: 3.9, damage: 0, radius: 0.45, push: 1, reach: 0.6, windup: 0.9, rest: 1, sight: 5 },
  spitter: { hp: 40, speed: 2.6, damage: 0, radius: 0.5, push: 1, reach: 6, windup: 0.7, rest: 2.4, sight: 9 },
  boss: { hp: 700, speed: 1.7, damage: 25, radius: 1.6, push: 0.25, reach: 1.4, windup: 1, rest: 1.8, sight: 4 },
  /** The wizard of a land, in the campaign. The spells do the damage: see src/shared/biomes.ts. */
  archmage: { hp: 800, speed: 3, damage: 0, radius: 0.75, push: 0.35, reach: 6.5, windup: 1.1, rest: 1.5, sight: 60 },
};
/** More health for the boss with every player after the first. */
export const BOSS_HP_EACH = 300;
export const ARCHMAGE_HP_EACH = 450;
export const SLAM_RADIUS = 4;
/** The boss jumps at a wizard this often, and hangs in the air this long. */
export const LEAP_EVERY = 9;
export const LEAP_SECONDS = 1.4;
/** From a Spitter's mouth to the ground. */
export const GOO_SECONDS = 1.1;

/** Everything that hits a circle without being a spell somebody aimed. Negative damage heals. */
export type BurstKind = "popper" | "goo" | "shards" | "souls" | "bang" | "flames" | "garden"
  | "meteor" | "whirl" | "frostbite" | "deepfreeze" | "gnaw" | "crush" | "drop" | "dawn"
  | "thunder" | "timber" | "rubble" | "spores" | "egg" | "snowball" | "trick" | "stomp";
export const BURSTS: Record<BurstKind, { radius: number; wizard: number; monster: number; cauldron: number; push: number; slow?: number }> = {
  popper: { radius: 2.6, wizard: 20, monster: 40, cauldron: 15, push: 4 },
  goo: { radius: 1.5, wizard: 10, monster: 0, cauldron: 6, push: 0 },
  /** A slowed or frozen monster was beaten. */
  shards: { radius: 2.4, wizard: 5, monster: 20, cauldron: 0, push: 0 },
  /** A monster was beaten with Death. */
  souls: { radius: 2.4, wizard: 5, monster: 20, cauldron: 0, push: 0 },
  /** An illusion was hit. */
  bang: { radius: 3, wizard: 0, monster: 15, cauldron: 0, push: 5 },
  // twice a second, for as long as they last
  flames: { radius: 2, wizard: 5, monster: 5, cauldron: 0, push: 0 },
  garden: { radius: 3, wizard: -5, monster: -5, cauldron: 0, push: 0 },
  // parts of the grand spells, see src/rooms/grands.ts
  meteor: { radius: 1.9, wizard: 12, monster: 32, cauldron: 0, push: 2 },
  whirl: { radius: 1.3, wizard: 5, monster: 12, cauldron: 0, push: 6 },
  frostbite: { radius: 4.5, wizard: 2, monster: 6, cauldron: 0, push: 0 },
  deepfreeze: { radius: 4.5, wizard: 5, monster: 12, cauldron: 0, push: 0 },
  gnaw: { radius: 2.2, wizard: 3, monster: 6, cauldron: 0, push: 0 },
  crush: { radius: 2.8, wizard: 20, monster: 45, cauldron: 0, push: 5 },
  drop: { radius: 4.2, wizard: 10, monster: 35, cauldron: 0, push: 0 },
  dawn: { radius: 5, wizard: -50, monster: -50, cauldron: 0, push: 0 },
  /** The weather on Rumble Ridge. */
  thunder: { radius: 1.8, wizard: 12, monster: 24, cauldron: 0, push: 1 },
  // scenery that breaks, see src/shared/scenery.ts
  timber: { radius: 1.8, wizard: 12, monster: 35, cauldron: 0, push: 2 },
  rubble: { radius: 2.2, wizard: 4, monster: 15, cauldron: 0, push: 2 },
  spores: { radius: 3, wizard: -20, monster: 0, cauldron: 0, push: 4 },
  // what summoned friends do, see src/shared/allies.ts
  egg: { radius: 1.6, wizard: 5, monster: 16, cauldron: 0, push: 1 },
  snowball: { radius: 1.1, wizard: 2, monster: 10, cauldron: 0, push: 0.6, slow: 1.5 },
  trick: { radius: 1.1, wizard: 3, monster: 12, cauldron: 0, push: 0 },
  stomp: { radius: 2.6, wizard: 4, monster: 18, cauldron: 0, push: 3 },
};
/** These go on for a while, and are only worth telling when they do something. */
export const TICKING: BurstKind[] = ["flames", "garden", "frostbite", "gnaw", "whirl"];
/** Something flung hits something else: damage to both, above this speed in meters per second. */
export const BONK_DAMAGE = 12;
export const BONK_SPEED = 5;
/** How far a shield throws back whoever hits it. */
export const BOUNCE = 3;

/** A wild star: short cooldown, and the mix stays in the queue. */
export const WILD_SECONDS = 6;
export const STAR_SECONDS = 15;
export const STAR_RADIUS = 1.2;
/** Monsters see an illusion from further away, and go for it first. */
export const DECOY_RANGE = 7;
