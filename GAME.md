# Oops, All Wizards

## The game

**Goal:** 1 to 4 wizards protect a cauldron on a floating swamp island through 5 waves of monsters. A run lasts 6 to 8
minutes. Survive wave 5 and everyone wins; if the cauldron breaks, everyone loses.

**Core rule:** every spell affects everyone it touches: monsters, friends and you. Only the cauldron is immune to spells,
so Life doesn't mend it either. Jets, cones and scythes start at the caster and leave them out.

**Mixing:** queue 1 to 3 elements, repeats allowed, in any order. That makes 119 mixes. **No spell is made by
hand:** shape, effects, name, description and colors all come from one table, `RULES` in `src/shared/spells.ts`. A new
element is one more row there, plus a sign in `src/client/hud.ts`. Code is only needed for an effect or shape nothing has yet.

| Element | Each copy adds |
|---|---|
| Fire | 15 damage |
| Water | 3 m of push |
| Frost | 1 s of 50% slow; three copies freeze for 2 s instead |
| Life | 15 healing, monsters included |
| Shield | 15 shield for 6 s, which soaks up damage. Shields don't stack: the bigger one counts |
| Death | 10 damage, and the caster gets up to 10 of the health each other body lost |
| Illusion | 1 s of confusion (wizards walk backwards, monsters wander) and 2 s of a decoy of the caster |

A decoy stands in the middle of what the spell covers. Monsters within 7 m go for it before any wizard, and it pops when
hit. A wizard has one at a time. A spell's own shield comes after its damage, so it never blocks itself.

The most common element sets the shape:
- Fire: ball that flies to the aim point and bursts in a 2 m radius, sooner if it meets anyone or the cauldron
- Water: 8 m long, 1.5 m wide jet
- Frost: 5 m, 60° cone
- Life: everything within 3 m of the aim point
- Shield: dome, everything within 3 m of the caster. Its push leaves the caster where they are
- Death: 4 m, 150° scythe swing
- Illusion: everything within 2.5 m of the aim point
- Tie for most: 3 m blast at the aim point

Names are built the same way: size, the other elements, then the main one, such as "Big Soggy Fireball".

Jets, cones and scythes push along the aim, everything else pushes outward from its center. Aim range is 10 m. Casting empties the queue and
starts a 0.6 s cooldown. Self-cast (whatever the shape) applies the full effect to you and anyone within 1.5 m; its push
launches you toward the cursor, so water doubles as a dash. Frozen wizards can't walk or cast.

**Special mixes** keep their rule effects and add:
- Fire + Water, **Steam:** a 3 s cloud, 3 m in radius, in which monsters lose their target
- Fire + Frost, **Shatter:** double damage to targets that were already slowed or frozen
- Water + Frost, **Ice Rink:** a slippery patch, 4 m across, for 5 s. Pushes go further on it
- Fire + Water + Life, **Oops:** everyone in the blast flies 6 m in a random direction, instead of the usual push and Steam

A mix with several of these pairs gets all of them: Fire + Water + Frost is Steam, Shatter and an Ice Rink.

**Controls:** WASD (or arrows) moves, also while casting. The mouse aims. Q Fire, E Water, R Frost, F Life, X Shield, C Death
and V Illusion are all in reach of the walking hand; 1 to 7 add the same elements in that order. Left click casts, right
click self-casts, Space clears the queue. The ground shows what a left click would cover. A click during the
cooldown casts as soon as it's over.

**On phones and tablets:** the left thumb walks with a stick that appears where it lands. On the right are the seven
elements, Self and Cast. Tapping Cast goes for the nearest monster (a healing ring, or a mix of only Life and Shield, goes for the nearest hurt friend, or
you); dragging it aims by hand, letting go casts, and dragging back to the middle calls it off. Self dashes the way you
last walked or cast. The × beside the queue clears it. Both ways of holding the phone work. The game switches to
whichever was used last, touch or mouse (`src/client/device.ts`).

**Combo helper:** three cards with a mix each: its keys, name and effects. With an empty queue they're the three most useful
spells right now, each a different shape, and change every 2 s at most. Once an element is queued, a card the queue can
still become stays where it is with the pressed elements lit, and the others turn into other branches. A finished card
turns green. Cards never move. What's useful is worked out from the spell rules, not listed per spell
(`src/client/advice.ts`), so new elements join in by themselves.

**Health:** wizards have 100, the cauldron 300. At zero health or off the edge, a wizard respawns beside the cauldron
after 3 s. Walking stops at the edge; only pushes and ice send anyone over it. Monsters pushed off the edge die.

**Monsters** walk to the cauldron, but chase wizards within 4 m. Every attack has a short windup to get away from:
- **Bogling:** 30 health, fast, 5 damage per hit
- **Shellback:** 90 health, slow, 15 damage, takes half push
- **Grumblestump:** wave 5 boss, 500 health however many play, takes quarter push, ground slam hits a 4 m radius for 25
  damage. A red circle shows it coming

Waves 1 to 4 bring 4, 6, 8 and 10 monsters per player; one in four is a Shellback from wave 2. Wave 5 is the boss plus 3
Boglings per player. They arrive in packs, and the next one hurries when nobody is left to fight. There are 8 s between
waves. How many play is counted when a wave starts.

**Players:** one click joins an open room, even mid-run. The server decides movement, spells, damage and waves; your own
wizard moves instantly and is corrected smoothly.

**After a run:** the results screen hands out up to 6 playful awards such as "Most friends launched", at least one for
everyone. Anyone can start the next run with one click.

**Screen:** health bottom left, queue bottom center with the name and effects of the mix, elements bottom right, wave and
cauldron at the top, combo helper above the health (top left on touch screens). Everyone's queue also shows over their hat, so friends get a warning.
On touch screens health is under the queue, which moves above the buttons when the phone is upright.

**Later, if people ask:** PvP and team lobbies, more elements (void), perks between waves, parkour
islands, levelling up. Sound isn't in yet either.

## Art direction

**Style:** cartoon 3D with bold dark outlines and two-step shading. Chunky, readable, slightly ridiculous.

**Palette:**
- Outline `#1E1430`
- Grass `#7BC950`, dirt `#9A6240`, swamp `#2F6F73`
- Fire `#FF6B2C`, Water `#2E9BFF`, Frost `#B8F3FF`, Life `#5DFF8F`, Shield `#FFD23F`,
  Death `#9B4DFF`, Illusion `#FF8AE2`
- Player robes `#8E44EC`, `#FFC933`, `#FF5FA2`, `#F4F1E8`

**Shape and scale:** wizards are 1.8 m tall, a third of it hat, with big hands and tiny feet. Boglings are 1 m, Shellbacks
1.6 m, Grumblestump 5 m. The cauldron is 2.5 m wide. The island is 30 m across, with a dock on each side for the
monsters. Outlines are about 3 px on screen.

**Light and camera:** warm late-afternoon sun from the upper left, soft shadows, glowing spells. Each player has their own
camera, tilted 55° down, following their wizard and showing about 20 m across
(13 m on a phone held upright).

**Assets:** a mix.
- **Blender:** wizard, monsters and cauldron, all original: `scripts/art/characters.py`
- **CC0 packs:** trees, rocks and props from Kenney's Nature Kit, recoloured to the palette: `scripts/art/props.py`
- **Code:** island, outlines, spell effects, and squash-and-stretch on every hit
- **Letters:** Lilita One, white or a palette color with an outline

**How models fit in:** a material is a name and a flat color, which `src/client/models.ts` turns into toon shading. `robe`
and `trim` get the player's colors, and names starting with `glow` ignore light. Nodes named Body, Hat, HandL, HandR,
FootL and FootR are animated from code in `src/client/actors.ts`; normals are smooth, or outlines get gaps.
