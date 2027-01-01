# MagiCo

Short for "Magic Company", and called "Oops, All Wizards" until day 3. Written MagiCo, capital M and C.

## The game

**Goal:** 1 to 4 wizards protect a cauldron on a floating swamp island through 5 waves of monsters. A run lasts 5 to 8
minutes. Survive wave 5 and everyone wins; if the cauldron breaks, everyone loses.

**Wizards of your own:** every player makes wizards who level up, find items and stay on their account. See [Wizards and items](#wizards-and-items).

**Two ways to play**, two buttons on the menu: Play is the cauldron's defence, which most of this page is about, and
Campaign is a journey through ten lands (below). They're rooms of their own, `my_room` and `campaign`, with the same code.

**Core rule:** every spell affects everyone it touches: monsters, friends and you. Only the cauldron is immune to spells,
so Life doesn't mend it either. Jets, cones and scythes start at the caster and leave them out.

**Mixing:** queue 1 to 3 elements, repeats allowed, in any order. That makes 285 mixes. **Ordinary spells aren't made by
hand** (the grand spells below are): shape, effects, name, description and colors all come from one table, `RULES` in `src/shared/spells.ts`. A new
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
| Storm, after 2 waves | 12 damage, and lightning jumps to one more body within 5 m for 10. Together with Water, twice as many |
| Earth, after 6 waves | 8 damage and a boulder: they stand in a row across the aim for 10 s and block the way. With Fire, 3 s of lava |
| Void, after 12 waves | 5 damage and 2.5 m of pull toward the middle, or toward the caster. On yourself you blink that far instead |

**Unlocks:** the last three elements are locked at first. Every wave a player survives counts, over all their runs, won or
lost, and is saved for them (`waves` in `src/storage.ts`). The price is `waves` in `RULES`. Beating an element's wizard in the
campaign unlocks it here too (`mastered` in the same place). The server refuses mixes with elements a player doesn't have.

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
- Storm 1.8 m, Earth 2.4 m and Void 3.2 m around the aim point
- Tie for most: 3 m blast at the aim point

**Bigger mixes are bigger:** two copies of the main element make its shape 1.2 times the size, three make it 1.4 times.
Two or more of Fire as the main element leave flames where they land, and Life a healing garden: 1 s for each copy, 5
damage or healing twice a second to everyone inside. Two or more of Void tear a hole, 2 s for each copy: walkers go around
it, but whoever is flung over it falls in.

**Chain reactions:** every element starts one, and links follow each other after 0.18 s. The numbers are `BURSTS` in
`src/shared/constants.ts`. They hit wizards too (with less damage), and give the kill to whoever started it.
- Fire: flames, and Poppers that go off
- Water: **Bonk.** A flung monster that runs into another, a rock or the cauldron takes 12 damage, and so does the monster
  it hits. A flung wizard bowls monsters over without getting hurt, so a dash is an attack
- Frost: a slowed or frozen monster that's beaten bursts into shards, 20 damage around it
- Life: the garden
- Shield: monsters that hit a shield bounce 3 m back
- Death: a monster beaten by a mix with Death lets out souls, 20 damage around it
- Illusion: a decoy that's hit goes off: 15 damage to monsters, and everyone near flies 5 m

**Wild stars:** the first drops after 8 beaten monsters, then one every 7 plus 3 per player. Whoever walks over it gets 6 s
of wild magic: half the cooldown, and the mix stays in the queue, so every click casts it again.

**Grand spells** are made by hand, one for each of 18 mixes. Every wizard has a star beside the queue: while it's gold,
casting one of these mixes gives the grand spell instead of what the rules make of it. Then the star needs 12 s to shine
again, and until then, or cast on yourself, the mix is its ordinary spell. They hit wizards too, with less damage.

| Mix | Grand spell | What it does |
|---|---|---|
| Fire, Fire, Shield | Hot Hail | Meteors for 3 s, half of them aimed at monsters: 32 damage each, with a red circle 0.8 s ahead |
| Water, Water, Illusion | Loopy Twister | Hunts monsters for 5 s, pulls everyone around it and flings those it reaches 6 m |
| Water, Frost, Frost | Brain Freeze | Blizzard for 4 s that slows and nibbles, then freezes everyone still inside for 2 s |
| Fire, Water, Frost | Grumpy Cloud | Follows monsters for 5 s. Lightning every 0.45 s, 18 damage, and it jumps to 3 more |
| Death, Death, Illusion | Pocket Abyss | Pulls everyone in for 2.6 s, then implodes for 45. Whoever it beats lets out souls |
| Fire, Life, Life | Rise and Shine | 50 healing in 5 m. The knocked out come back right there, with 30 shield and 3 s of wild magic |
| Fire, Life, Shield | Sunny Side Beam | 14 m ray for 2.4 s that follows the aim, 11 damage four times a second |
| Life, Life, Illusion | Gravity's Day Off | Everyone in 4.2 m floats helplessly for 2.4 s, then drops for 35 |
| Death, Death, Life | Bone Buddies | Summons three skeletons who fight for 14 s |
| Water, Water, Life | Big Hungry Toad | Summons a toad that swallows small monsters whole, 14 s |
| Fire, Fire, Life | Flaming Chicken | Summons a chicken that lays burning eggs on monsters, 9 s |
| Frost, Frost, Shield | Snowman Squad | Summons three snowmen whose snowballs slow, 14 s |
| Illusion, Illusion, Shield | Me, Myself and I | Summons three copies of the caster who shoot, 12 s |
| Earth, Earth, Life | Pet Rock | Summons a rock with 250 health that monsters go for first, 16 s |
| Storm, Storm, Shield | Everybody Gets One | Lightning visits everyone within 9 m in turn for 4 s, 24 damage |
| Earth, Earth, Fire | Tiny Volcano | Throws lava around for 5 s |
| Void, Void, Illusion | Return to Sender | Everyone in 3.4 m lands on the furthest dock |
| Void, Void, Void | Absolutely Nothing | Rolls along for 5 s, eats scenery and small monsters, leaves a hole |

**Summoned friends** are in `src/shared/allies.ts` (numbers) and `src/rooms/allies.ts` (what they do). Spells pass through
them, and only monsters hurt them.

**Scenery breaks:** spells, chain reactions, flung bodies and Grumblestump damage everything standing on the island. Trees
and pillars topple away from the hit onto whoever is there, barrels blow up and set each other off, mushrooms heal and
bounce, rocks, walls and huts burst into rubble. It stays broken until the next run. Kinds and places are in
`src/shared/scenery.ts`. Monsters walk around it, chew through boulders, and the boss walks right through.

**Ragdolls:** the beaten and the knocked out go limp, fly where the hit sent them, bounce and lie there. A push of 3 m or
more sends a body head over heels. Only for show, in `src/client/actors.ts`.

Mixes and words are in `src/shared/grands.ts`, damage in `BURSTS`, what they do in `src/rooms/grands.ts` and how they look
in `src/client/grands.ts`. B or a tap on the star opens the book that lists them, also while knocked out. B, Escape or a click closes it.

Names are built the same way: size, the other elements, then the main one, such as "Big Soggy Fireball".

Jets, cones and scythes push along the aim, everything else pushes outward from its center. Aim range is 10 m. Casting empties the queue and
starts a 0.6 s cooldown. Self-cast (whatever the shape) applies the full effect to you and anyone within 1.5 m; its push
launches you toward the cursor, so water doubles as a dash. Frozen wizards can't walk or cast.

**Special mixes** keep their rule effects and add:
- Fire + Water, **Steam:** a 3 s cloud, 3 m in radius, in which monsters lose their target
- Fire + Frost, **Shatter:** double damage to targets that were already slowed or frozen
- Water + Frost, **Ice Rink:** a slippery patch, 4 m across, for 5 s. Pushes go further on it
- Fire + Water + Life, **Oops:** everyone in the blast flies 6 m in a random direction, instead of the usual push and Steam

A mix with several of these pairs gets all of them: Fire + Water + Frost is Steam, Shatter and an Ice Rink, while its grand
spell isn't ready.

**Controls:** WASD (or arrows) moves, also while casting. The mouse aims. Q Fire, E Water, R Frost, F Life, X Shield, C Death
and V Illusion are all in reach of the walking hand; T Storm, G Earth and Z Void come later. 1 to 9 and 0 add the same elements in that order. Left click casts, right
click self-casts, Space clears the queue, B opens the book of grand spells, I the bag, and the wheel zooms. The ground shows what a left click would cover. A click during the
cooldown casts as soon as it's over.

**Wind-up:** a cast shows on the caster's own screen at the click, before the server answers: raised hands around a lump of
magic, sparks drawn into it, and a rune where the spell will be (jets, cones and scythes creep out of the hands instead).
The real spell replaces it when the answer arrives, and a refused cast fizzles after 1.5 s. It's only for show: no hits,
damage or delay (`src/client/prepare.ts`).

**On phones and tablets:** the left thumb walks with a stick that appears where it lands. On the right are the
elements they have, Self and Cast. Tapping Cast goes for the nearest monster (a healing ring, or a mix of only Life and Shield, goes for the nearest hurt friend, or
you); dragging it aims by hand, letting go casts, and dragging back to the middle calls it off. Self dashes the way you
last walked or cast. The × beside the queue clears it. Both ways of holding the phone work. The game switches to
whichever was used last, touch or mouse (`src/client/device.ts`).

**Combo helper:** three cards with a mix each: its keys, name and effects. With an empty queue they're the three most useful
spells right now, each a different shape, and change every 2 s at most. Once an element is queued, a card the queue can
still become stays where it is with the pressed elements lit, and the others turn into other branches. A finished card
turns green. While the star is gold, one card is a grand spell, with a gold name. Cards never move. What's useful is worked out from the spell rules, not listed per spell
(`src/client/advice.ts`), so new elements join in by themselves.

**Health:** wizards have 100 (more with levels and items), the cauldron 300. The cauldron gets 40 back after every wave. At zero health or off the edge, a wizard respawns beside the cauldron
after 3 s. Walking stops at the edge; only pushes and ice send anyone over it. Monsters pushed off the edge die.

**Monsters** walk to the cauldron, but chase wizards within 4 m. Every attack has a short windup to get away from:
- **Bogling:** 30 health, fast, 5 damage per hit
- **Shellback:** 90 health, slow, 15 damage, takes half push
- **Popper:** 20 health, fast. Blows up beside a wizard or the cauldron, or when beaten: 2.6 m, 40 damage to monsters, 20 to
  wizards, 15 to the cauldron. Freezing one stops its fuse, and in the swamp it fizzles out
- **Spitter:** 40 health, stops 6 m away and lobs goo for 10 damage. A red circle shows where it lands, 1.1 s ahead
- **Grumblestump:** wave 5 boss, 700 health plus 300 for every player after the first, takes quarter push, ground slam hits a
  4 m radius for 25 damage. A red circle shows it coming. He jumps at a random wizard every 9 s, sooner when hurt, and calls
  for Poppers and Boglings at two thirds and one third of his health. When he's beaten, everyone else leaves

**Waves** are one table, `src/shared/waves.ts`: a new kind of wave is one more row. Wave 1 is always Bogling Rush and wave 5
Grumblestump. Waves 2 to 4 are three of these, drawn anew each run:
- **Kaboom!** Poppers among everyone else
- **Goo Rain** with Spitters
- **Shell Parade** of Shellbacks
- **Stampede** from all four docks at once
- **Cold Snap** with ice rinks turning up all over the island

A wave is 4 to 7 packs, 11 s apart or 3 s after the last monster is gone, then a big one from all four docks. Docks turn red
3 s before a pack lands there, with an arrow at the edge of the screen. There are 8 s between waves, which show what's next
and a tip. How many play is counted when a wave starts, and each player after the first adds 80% as many monsters.

**Players:** one click joins an open room, even mid-run. A finished run that nobody is looking at anymore starts over for whoever joins. The server decides movement, spells, damage and waves; your own
wizard moves instantly and is corrected smoothly.

**After a run:** the results screen hands out up to 6 playful awards such as "Most friends launched", at least one for
everyone. Anyone can start the next run with one click.

**Screen:** health bottom left, queue bottom center with the name and effects of the mix, elements bottom right, wave and
cauldron at the top, a count of monsters beaten in a row below it, combo helper above the health (top left on touch screens). Everyone's queue also shows over their hat, so friends get a warning.
On touch screens health is under the queue, which moves above the buttons when the phone is upright.
Inside Discord's phone app the HUD, buttons and menus keep out of the safe area Discord reports, and of the bar with its own buttons (`src/client/safearea.ts`),
while the island still fills the screen.

**Loading:** ingredients hop into a worried cauldron, which colors its brew and swells as the game loads. Once everything
is in, it holds its breath, explodes with an "OOPS!", and the blast opens up onto the menu. It's HTML and CSS in `index.html`,
so it shows at once and keeps moving while shaders compile; `src/client/loading.ts` tells it how far things are.

## Campaign

1 to 4 wizards travel through ten lands, one for every element. Rules in `src/rooms/campaign.ts`, lands in `src/shared/biomes.ts`.

- **Start:** everyone picks one element, out of those they have: the first seven, and what they've unlocked. They can mix it as
  often as they like. It's on their side: each copy hits monsters for at least 10, and it never heals or shields them. So
  every start can win a fight
- **Loose elements:** other elements lie around as bubbles. Each is good for one copy in one spell, and gone after the cast. A
  pouch holds 9. Chests hold 4 plus one per player, and open at a touch or a hit: one in each of the four camps, two unguarded at the ends
  of docks. Beaten guards drop one 55% of the time, mostly the land's own. Only elements somebody still needs turn up. With
  nothing to need, a chest has a wild star
- **A land** is the same island with its own colors, scenery, landmark, guards and weather (meteors, geysers, ice, gardens,
  catapults, souls, fog, lightning, boulders, holes). Four camps of guards stay home until a wizard comes within 7.5 m. Once
  they're all beaten, the land's wizard appears
- **The wizard** (`archmage`) casts four mixes of the land's element in turn, by the same rules as everyone: they hit guards
  too. A red shape shows each 1.1 s ahead. 800 health, 40 more per land and 450 per extra player. They blink every 8 s, call for guards at two
  thirds and one third, shake off freezing after 1.5 s, and come back 60 health poorer when they're pushed off the island
- **The prize:** when the wizard falls, everyone there has the element for good, saved, in both modes. After 10 s they
  travel on to the next land that somebody still needs, those whose element everyone can already cast last. A new journey goes on
  where the last one ended. Those who've beaten all ten get all ten again
- **The cauldron** comes along as everyone's lives: a knock-out costs 60 brew alone, 40 for two, 24 for four, out of 300. It fills up in every land,
  and warms whoever stands within 4 m until the wizard comes. Without brew the land is lost, and Again! tries the same one
- **Arrows** at the edge of the screen point to the nearest guard and the nearest chest

| Element | Land | Wizard |
|---|---|---|
| Fire | Cinder Slopes | Burnt Beard |
| Water | Puddle Bay | Soggy Merle |
| Frost | Chillybottom | Old Frostbottom |
| Life | Overgrown Garden | Granny Overgrow |
| Shield | Fort Nope | Sir Nope-a-Lot |
| Death | Gloomy Graves | Mort the Tired |
| Illusion | Maybe Meadow | Maybe Maeve |
| Storm | Rumble Ridge | Static Steph |
| Earth | Boulder Barrens | Gravel Greta |
| Void | Edge of Nothing | Professor Nothing |

A new element needs a row in `BIOMES` and a landmark in `src/client/landmarks.ts`. `node scripts/lands/shoot.mjs f w` draws lands
with their wizards into `.smoke/lands.png`.

## Wizards and items

Numbers and tables are in `src/shared/items.ts`, saving in `src/heroes.ts`, what they do in a run in `src/rooms/MyRoom.ts`.

- **Wizards:** up to 8 for each player, saved with the account (or the guest). The first Play asks to make one: a name put together
  from two lists (so nobody reads what others typed), hat, cloak, a color for each, and staff. Each has their own level and items.
  Unlocked elements belong to the player, so a new wizard starts over without losing them. Nothing deletes a wizard.
  Edit, on the Your wizards page, changes the name and look of one for free, and they keep their level and items
- **Levels:** up to 30. Monsters, waves and lands give experience to everyone in the room. A level is 3 health and 2% damage.
  Monsters get 6% more health for every level their wizards have on average
- **Items drop** from monsters (7 to 14%), after every wave, from chests, and three from every boss. Whoever walks over one
  gets it for everyone: each player gets one of that kind and rarity, rolled for them. Winners get what's still lying around
- **Worn:** hat, cloak, staff, amulet, two rings and a brooch. Hats, cloaks and staffs show on the wizard, in the wizard's colors
- **Rarity:** common (cream), magic (blue), rare (gold, always with a trigger) and legendary (pink, 18 made by hand)
- **What they do** is one table, `MODS`: plain numbers, triggers (when you beat a monster, hit critically, get hurt, cast on yourself,
  cast, or cast a grand spell: a bang, shards, souls, lightning, healing, a shield, your star, wild magic, skeletons or a decoy),
  and rules only legendary items have, such as one more Fire in every spell, every spell twice, or healing that hurts monsters.
  What a trigger beats can trigger more: that's where builds come from
- **Friends are safe from builds:** more damage only counts against monsters, and bursts from triggers never hurt wizards. An
  ordinary spell still hits friends as hard as ever. Bigger spells and extra elements do reach them
- **The bag** holds 24 (I, or the level in the corner), also on the results and in the menu. When it's full, the least of it melts
  into experience. Melt does the same by hand, and asks again for rare ones
- **Looks** are in `src/client/wardrobe.ts`, panels and item pictures in `src/client/wizards.ts`. `node scripts/actors/shoot.mjs 1-4-1-0-2.walk`
  draws a wizard by the numbers of their look: hat, its color, cloak, its color, staff

**Camera:** with a mouse it shows about 40 m, nearly the whole island, and the wheel zooms, which is remembered. Phones stay closer.

**Later, if people ask:** PvP and team lobbies, a tree of skills, trading or crafting items, parkour islands. Music isn't in yet either.

**Sound:** everything is heard from where it happens: from its side, quieter and duller with distance. The ears are your
wizard's. A spell sounds like all of its elements, the main one loudest, and bigger ones are deeper. Drums at a dock tell
where the next pack lands, monsters speak up before they hit, and what lasts (flames, twisters, balls in flight, the
cauldron) hums from where it is. Only the buttons, the mix and the wave jingles are in your head. M or the button at the
top right turns sound off, which is remembered.
- `scripts/sound/bake.py` makes every sound out of layers of CC0 recordings: one recipe each, with how loud it is. Run it
  with a sound's name to change one. It writes `public/assets/sounds/` and `src/client/sounds.json`
- `src/client/sounds.ts` places and plays them. A new sound is a recipe, and a `sounds.play(name, { x, z })`; a new element
  also needs `cast_` and `pick_` recipes, and a new monster `say_` and `die_`

## Art direction

**Style:** cartoon 3D with bold dark outlines and two-step shading. Chunky, readable, slightly ridiculous.

**Palette:**
- Outline `#1E1430`
- Grass `#7BC950`, dirt `#9A6240`, swamp `#2F6F73`
- Fire `#FF6B2C`, Water `#2E9BFF`, Frost `#B8F3FF`, Life `#5DFF8F`, Shield `#FFD23F`,
  Death `#9B4DFF`, Illusion `#FF8AE2`
- Player robes `#8E44EC`, `#FFC933`, `#FF5FA2`, `#F4F1E8`

**Shape and scale:** wizards are 1.8 m tall, a third of it hat, with big hands and tiny feet. Boglings and Poppers are 1 m, Spitters 1.35 m, Shellbacks
1.6 m, Grumblestump 5 m. The cauldron is 2.5 m wide. The island is 42 m across, with a dock on each side for the
monsters. Outlines are about 3 px on screen.

**Light and camera:** warm late-afternoon sun from the upper left, soft shadows, glowing spells. Each player has their own
camera, tilted 55° down, following their wizard and showing about 20 m across
(13 m on a phone held upright).

**Assets:** a mix.
- **Blender:** wizard, monsters and cauldron, all original: `scripts/art/characters.py`
- **CC0 packs:** trees, rocks and props from Kenney's Nature Kit, recoloured to the palette: `scripts/art/props.py`
- **Spell shader:** `src/client/shaders.ts` draws every spell in three flat tones with an ink edge. Each element has a pattern
  (flames, ripples, crystals, bubbles, hexagons, wisps, spirals), and the others in the mix run through it as streaks.
  `node scripts/spells/shoot.mjs ffw@0.2 hail@1.5` draws spells into `.smoke/spells.png`, to judge them without playing
- **Code:** island, outlines, loose bits of spells, and squash-and-stretch on every hit
- **Letters:** Lilita One, white or a palette color with an outline
- **Logo:** `public/assets/logo.webp`, for the menu and the cover: a hat on the M, a star for the dot of the i, a moon for the C and a crystal
  ball for the o. Drawn in `scripts/logo/index.html`, saved by `node scripts/logo/shoot.mjs`. The hat alone is the page's icon, `icon.svg`

**Everything is alive:** nothing in this world stands still or slides around like a chess piece. New things should join in.
- **Creatures** move by themselves in `src/client/animate.ts`, made up from how fast they go: no clips. Each model has a row in
  `STYLES` (Boglings hop, Shellbacks crawl, Grumblestump stomps), and hats, beards, tails and sprouts swing along behind
  (`DANGLES`). They blink, look at whoever is near, get bored, cheer after a wave and climb out of the swamp onto the docks.
  `node scripts/actors/shoot.mjs wizard.walk boss.hit bogling.climb` draws them frame by frame, to judge without playing
- **Plants** sway in the wind (`WIND` in `src/client/models.ts`, in the shader), and give way to whoever walks through
- **Trees, rocks and stumps** only pretend to be asleep: they open their eyes for anyone within 4.5 m and follow them.
  Mushrooms breathe, huts smoke, barrels get nervous
- **The cauldron** (`src/client/cauldron.ts`) bubbles, watches the nearest monster, and shakes when they're close
- **Wildlife** (`src/client/wildlife.ts`): flowers, glowcaps, reeds, butterflies, froglets that flee, jumping fish, motes and leaves.
  Only for show, and different for every player: `scripts/art/wildlife.py`

**How models fit in:** a material is a name and a flat color, which `src/client/models.ts` turns into toon shading. `robe`
and `trim` get the player's colors, and names starting with `glow` ignore light. Nodes with a name in
`NODES` in `src/client/animate.ts` (Body, Head, Eyes, Maw, HandL, FootR and so on) are animated from code, and Body carries
everything but the feet; normals are smooth, or outlines get gaps.
