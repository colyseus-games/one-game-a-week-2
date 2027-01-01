import { Container, Graphics, type FederatedPointerEvent, type Text } from "pixi.js";
import {
  BAG, BASES, CHOICES, CLOTHS, LEGENDS, MAX_HEROES, MAX_LEVEL, MODS, NAMES, RARITIES, SLOTS, cooldownOf, healthOf, itemLines, itemName, kindOf, lookOf, meltOf, readLook, totalsOf, xpFor,
  type GearAction, type Hero, type Item, type ItemKind, type Look, type Slot,
} from "../shared/items.js";
import { device } from "./device.js";
import { CREAM, board, button, label, type Hud } from "./hud.js";
import { INK } from "./models.js";

const GOLD = 0xffc933;
const DIM = 0xa593c9;
const SLOT_NAMES: Record<Slot, string> = { hat: "Hat", cloak: "Cloak", staff: "Staff", amulet: "Amulet", ring: "Ring", ring2: "Ring", brooch: "Brooch" };

/** A picture of an item, about 40 pixels tall. Hats, cloaks and staffs show how they look when they're worn. */
export function itemIcon(g: Graphics, kind: ItemKind, base: number, color: number, x: number, y: number, s: number) {
  const ink = { color: INK, width: 3 * Math.max(0.7, s), join: "round" as const };
  const at = (points: number[]) => points.map((n, i) => n * s + (i % 2 ? y : x));
  const shape = (points: number[], fill = color) => g.poly(at(points)).fill(fill).stroke(ink);
  const dot = (dx: number, dy: number, r: number, fill = color) => g.circle(x + dx * s, y + dy * s, r * s).fill(fill).stroke(ink);
  if (kind === "hat") {
    if (base === 0) { shape([-20, 14, -10, 8, -2, -19, 8, -14, 10, 8, 20, 14]); }
    if (base === 1) { shape([-20, 14, -11, 11, -13, -17, 13, -17, 11, 11, 20, 14]); g.rect(x - 11 * s, y + 2 * s, 22 * s, 7 * s).fill(INK); }
    if (base === 2) { shape([-20, 9, -15, -6, -6, -14, 6, -14, 15, -6, 20, 9]); for (const [dx, dy] of [[-8, 0], [4, -6], [10, 3]]) { g.circle(x + dx * s, y + dy * s, 3.2 * s).fill(0xffffff); } }
    if (base === 3) { shape([-16, 13, -19, -11, -8, 1, 0, -16, 8, 1, 19, -11, 16, 13]); }
    if (base === 4) { shape([-20, 12, -20, 7, -14, 6, -11, -8, 0, -14, 11, -8, 14, 6, 20, 7, 20, 12]); dot(0, -15, 4); }
  } else if (kind === "cloak") {
    shape([-7, -17, 7, -17, 11, -6, 18, 16, -18, 16, -11, -6]);
    if (base === 1) { shape([0, -12, 15, 16, -15, 16], INK); }
    if (base === 2) { shape([-14, -19, 0, -6, 14, -19, 9, 0, -9, 0]); }
    if (base === 3) { for (const dx of [-12, -4, 4, 12]) { dot(dx, -9, 5.5); } }
    if (base === 0) { g.moveTo(x, y - 15 * s).lineTo(x, y + 16 * s).moveTo(x - 13 * s, y + 3 * s).lineTo(x + 13 * s, y + 3 * s).stroke(ink); }
  } else if (kind === "staff") {
    shape([-13, 19, -17, 15, 3, -7, 8, -3], 0xb9804f);
    if (base === 0) { dot(8, -9, 7); }
    if (base === 1) { shape([9, -22, 16, -10, 7, 0, 1, -8]); }
    if (base === 2) { shape([4, -19, 0, -9, 7, -1, 17, -5, 9, -8]); }
    if (base === 3) { dot(2, -14, 5); dot(13, -14, 5); dot(11, -3, 5); }
  } else if (kind === "amulet") {
    g.moveTo(x - 14 * s, y - 17 * s).quadraticCurveTo(x - 10 * s, y + 4 * s, x, y + 5 * s).quadraticCurveTo(x + 10 * s, y + 4 * s, x + 14 * s, y - 17 * s).stroke({ color: CREAM, width: 3 * s });
    if (base === 0) { dot(0, 8, 9); g.circle(x - 3 * s, y + 8 * s, 1.8 * s).circle(x + 3 * s, y + 8 * s, 1.8 * s).fill(INK); }
    if (base === 1) { shape([-7, 0, 7, 0, 4, 12, 0, 19, -4, 12]); }
    if (base === 2) { dot(0, 8, 10); dot(0, 8, 3, INK); }
  } else if (kind === "ring") {
    g.circle(x, y + 4 * s, 12 * s).stroke({ color: INK, width: 10 * s }).circle(x, y + 4 * s, 12 * s).stroke({ color, width: 5 * s });
    if (base === 0) { g.circle(x, y + 4 * s, 7 * s).stroke({ color: CREAM, width: 2 * s }); }
    if (base === 2) { shape([0, -18, 8, -11, 0, -4, -8, -11]); }
  } else if (base === 0) {
    dot(0, 2, 13); g.moveTo(x, y - 8 * s).lineTo(x, y + 14 * s).stroke(ink); dot(0, -12, 5, INK);
  } else if (base === 1) { shape([-12, 18, -16, 14, 2, -6, 4, -16, 13, -18, 17, -11, 12, -3, 5, -2]); } else {
    shape([-7, -18, 7, -18, 7, 2, 15, 9, 12, 16, 0, 14, -7, 8]); g.rect(x - 7 * s, y - 13 * s, 14 * s, 5 * s).fill(INK);
  }
}

/** A wizard's head, in what they wear. */
function face(g: Graphics, code: string, x: number, y: number, s: number) {
  const look = readLook(code);
  g.ellipse(x, y + 34 * s, 22 * s, 16 * s).fill(CLOTHS[look.cloakColor]).stroke({ color: INK, width: 3 * s });
  g.circle(x, y + 13 * s, 14 * s).fill(0xf2b48c).stroke({ color: INK, width: 3 * s });
  g.ellipse(x, y + 24 * s, 11 * s, 9 * s).fill(0xd9d3e6).stroke({ color: INK, width: 2.5 * s });
  g.circle(x - 5 * s, y + 12 * s, 2.2 * s).circle(x + 5 * s, y + 12 * s, 2.2 * s).fill(INK);
  itemIcon(g, "hat", look.hat, CLOTHS[look.hatColor], x, y - 9 * s, 1.1 * s);
}

function clickable(box: Container, onClick: () => void) {
  box.eventMode = "static";
  box.cursor = "pointer";
  box.on("pointerover", () => box.scale.set(1.06));
  box.on("pointerout", () => box.scale.set(1));
  box.on("pointerdown", (e: FederatedPointerEvent) => { if (e.button === 0) { onClick(); } });
  return box;
}
const left = (text: Text, x: number, y: number, width: number) => {
  text.anchor.set(0, 0.5);
  text.position.set(x, y);
  text.scale.set(Math.min(1, width / text.width));
  return text;
};

/** Everything around a player's wizards that isn't the game itself: making one, choosing one, and what they wear. */
export function createWizardPanels(hud: Hud) {
  /** The item that's being looked at, in the bag or worn. */
  let chosen: Item | null = null;
  /** Asked once, before something rare melts. */
  let sure = false;

  return {
    /** All of a player's wizards. */
    showHeroes(heroes: Hero[], playing: number, onPick: (id: number) => void, onEdit: (hero: Hero) => void, onNew: () => void, onBag: () => void, onBack: () => void) {
      hud.panel(({ tall }) => {
        const box = new Container();
        const columns = tall ? 1 : 2;
        const [cellW, cellH] = [420, tall ? 82 : 96];
        const count = Math.min(MAX_HEROES, heroes.length + 1);
        const w = columns * cellW + 30;
        const h = 110 + Math.ceil(count / columns) * cellH;
        const title = label(40, GOLD, "Your wizards");
        title.y = -h / 2 + 10;
        const sub = label(16, CREAM, "Each has their own level and items. The elements you unlocked belong to all of them.");
        sub.y = -h / 2 + 52;
        sub.scale.set(Math.min(1, (w - 30) / sub.width));
        box.addChild(board(w, h), title, sub);
        for (let i = 0; i < count; i++) {
          const hero = heroes[i];
          const cell = new Container();
          cell.position.set(((i % columns) - (columns - 1) / 2) * cellW, -h / 2 + 85 + (Math.floor(i / columns) + 0.5) * cellH);
          const here = hero?.id === playing;
          const g = new Graphics().roundRect(-cellW / 2 + 6, -cellH / 2 + 5, cellW - 12, cellH - 10, 16).fill(here ? 0x4a3478 : 0x2b2044).stroke({ color: here ? GOLD : 0x6a5694, width: 3 });
          cell.addChild(g);
          if (hero) {
            face(g, lookOf(hero), -cellW / 2 + 52, -12, 0.85);
            cell.addChild(left(label(25, 0xffffff, hero.name), -cellW / 2 + 98, -12, 205), left(label(16, here ? GOLD : CREAM, `Level ${hero.level}${here ? ", ready to go" : ""}`), -cellW / 2 + 98, 17, 205));
            const edit = new Container();
            edit.addChild(new Graphics().roundRect(-38, -24, 76, 48, 14).fill(0x8e44ec).stroke({ color: INK, width: 4 }), label(20, 0xffffff, "Edit"));
            edit.position.set(cellW / 2 - 56, 0);
            clickable(edit, () => onEdit(hero)).on("pointerdown", (e: FederatedPointerEvent) => e.stopPropagation()); // or it picks them too
            cell.addChild(edit);
          } else { cell.addChild(label(25, 0x5dff8f, "+ New wizard")); }
          box.addChild(clickable(cell, () => (hero ? onPick(hero.id) : onNew())));
        }
        const bag = button("Items", 0xff6b2c, onBag);
        const back = button("Back", 0x8e44ec, onBack);
        bag.position.set(-80, h / 2 + 14);
        back.position.set(80, h / 2 + 14);
        box.addChild(bag, back);
        return { box, w: w + 30, h: h + 90 };
      });
    },

    /** A new one, or changes to `hero`. `onLook` hears about every change, and the button ends up in `onDone` with the two places of the name. */
    showCreator(hero: Hero | null, onLook: (look: Look) => void, onDone: (name: number[], look: Look) => void, onBack: () => void) {
      const any = (count: number) => Math.floor(Math.random() * count);
      const names = hero?.name.split(" ");
      const name = NAMES.map((list, i) => (names ? Math.max(0, list.indexOf(names[i])) : any(list.length)));
      const look: Look = hero ? { ...hero.look } : { hat: 0, hatColor: any(CLOTHS.length), cloak: 1 + any(CHOICES.cloak - 1), cloakColor: any(CLOTHS.length), staff: any(CHOICES.staff) };
      onLook(look);
      const done = () => onDone(name, look);
      const draw = () => hud.panel(({ tall }) => {
        // the wizard stands on the island, in the part that's left free
        const box = new Container();
        const [w, h] = [470, 470];
        const inner = new Container();
        inner.position.set(tall ? 0 : 255, tall ? 190 : 0);
        box.addChild(inner);
        inner.addChild(board(w, h));
        const title = label(36, GOLD, hero ? "A new look" : "Who are you?");
        title.y = -h / 2 + 8;
        inner.addChild(title);
        if (hero && (hero.worn.hat || hero.worn.cloak || hero.worn.staff)) {
          const note = label(14, CREAM, "Hats, cloaks and staffs you wear as items cover these shapes");
          note.y = h / 2 - 72;
          inner.addChild(note);
        }
        let y = -h / 2 + 70;
        const turn = (what: string, value: string, by: (step: number) => void) => {
          inner.addChild(left(label(17, DIM, what), -w / 2 + 24, y, 70));
          const words = label(23, 0xffffff, value);
          words.position.set(40, y);
          words.scale.set(Math.min(1, 250 / words.width));
          inner.addChild(words);
          for (const step of [-1, 1]) {
            const arrow = new Container();
            arrow.addChild(new Graphics().circle(0, 0, 22).fill(0x8e44ec).stroke({ color: INK, width: 4 }).poly([step * 9, 0, step * -5, -10, step * -5, 10]).fill(0xffffff));
            arrow.position.set(40 + step * 158, y);
            inner.addChild(clickable(arrow, () => { by(step); onLook(look); draw(); }));
          }
          y += 54;
        };
        const style = (what: string, part: "hat" | "cloak" | "staff") => turn(what, BASES[part][look[part]][0], (step) => { look[part] = (look[part] + step + CHOICES[part]) % CHOICES[part]; });
        const colors = (part: "hatColor" | "cloakColor") => {
          CLOTHS.forEach((color, i) => {
            const pot = new Container();
            pot.addChild(new Graphics().circle(0, 0, 21).fill({ color: INK, alpha: 0.01 }).circle(0, 0, look[part] === i ? 17 : 13).fill(color).stroke({ color: look[part] === i ? 0xffffff : INK, width: 4 }));
            pot.position.set((i - (CLOTHS.length - 1) / 2) * 43, y - 6);
            inner.addChild(clickable(pot, () => { look[part] = i; onLook(look); draw(); }));
          });
          y += 48;
        };
        turn("Name", NAMES.map((list, i) => list[name[i]]).join(" "), (step) => {
          // one way changes the first name, the other the last
          const part = step < 0 ? 0 : 1;
          name[part] = (name[part] + 1) % NAMES[part].length;
        });
        style("Hat", "hat");
        colors("hatColor");
        style("Cloak", "cloak");
        colors("cloakColor");
        style("Staff", "staff");
        const turns = label(14, DIM, "By the name, the left arrow changes the first half, the right arrow the second");
        turns.y = h / 2 - 50;
        turns.scale.set(Math.min(1, (w - 30) / turns.width));
        inner.addChild(turns);
        const go = button(hero ? "Save" : "That's me!", 0xff6b2c, done);
        go.position.set(60, h / 2 + 6);
        const back = button("Back", 0x8e44ec, onBack);
        back.position.set(-110, h / 2 + 6);
        inner.addChild(go, back);
        return { box, w: tall ? 500 : 1010, h: tall ? 930 : 560 };
      });
      draw();
      return done;
    },

    /** What they wear and what's in the bag. `game` is whether it's open over a game that goes on. */
    showBag(hero: Hero, act: (action: GearAction) => void, onClose: () => void, game: boolean) {
      const gear = totalsOf(hero);
      const worn = Object.values(hero.worn);
      chosen = [...hero.bag, ...worn].find((item) => item.id === chosen?.id) ?? null;
      const redraw = () => this.showBag(hero, act, onClose, game);
      const choose = (item: Item) => {
        if (chosen?.id === item.id && hero.bag.includes(item)) { act({ do: "wear", item: item.id }); return; }
        chosen = item;
        sure = false;
        redraw();
      };
      const slotOf = (item: Item) => SLOTS.find((slot) => hero.worn[slot] === item);
      const cell = (size: number, item: Item | undefined, kind: ItemKind | null) => {
        const box = new Container();
        const color = item ? RARITIES[item.rarity].color : 0x4d3d70;
        const g = new Graphics().roundRect(-size / 2 + 3, -size / 2 + 3, size - 6, size - 6, 12).fill({ color: item && item === chosen ? 0x6a4aa8 : item ? 0x33264f : 0x241a3a }).stroke({ color: item === chosen && item ? 0xffffff : color, width: item === chosen && item ? 4 : 2.5 });
        box.addChild(g);
        if (item) { itemIcon(g, item.kind, item.base, color, 0, 0, size / 58); return clickable(box, () => choose(item)); }
        if (kind) { itemIcon(g, kind, 0, 0x3c2e5c, 0, 0, size / 66); }
        return box;
      };

      hud.panel(({ tall }) => {
        const box = new Container();
        const [w, h] = tall ? [450, 850] : [1080, 590];
        box.addChild(board(w, h));
        const title = label(30, GOLD, `${hero.name}, level ${hero.level}`);
        title.y = -h / 2 + 6;
        title.scale.set(Math.min(1, (w - 20) / title.width));
        box.addChild(title);
        const g = new Graphics();
        box.addChild(g);
        // experience
        const barW = tall ? 400 : 440;
        const share = hero.level === MAX_LEVEL ? 1 : hero.xp / xpFor(hero.level);
        g.roundRect(-barW / 2, -h / 2 + 32, barW, 20, 10).fill(INK).roundRect(-barW / 2 + 3, -h / 2 + 35, Math.max(14, (barW - 6) * share), 14, 7).fill(0x8e44ec);
        const xp = label(13, CREAM, hero.level === MAX_LEVEL ? "as good as it gets" : `${hero.xp} of ${xpFor(hero.level)} experience`);
        xp.y = -h / 2 + 42;
        box.addChild(xp);

        // worn
        SLOTS.forEach((slot, i) => {
          const size = tall ? 60 : 78;
          const spot = cell(size, hero.worn[slot], kindOf(slot));
          const [x, y] = tall ? [(i - 3) * 61, -h / 2 + 100] : [-w / 2 + 75 + [1, 0, 2, 1, 0, 2, 1][i] * 94, -h / 2 + 115 + [0, 1, 1, 1, 2, 2, 2][i] * 96];
          spot.position.set(x, y);
          const what = label(12, DIM, SLOT_NAMES[slot]);
          what.position.set(x, y + size / 2 + 5);
          box.addChild(spot, what);
        });
        // what it adds up to
        if (!tall) {
          const sums = [
            `${healthOf(gear)} health`, `a spell every ${cooldownOf(gear, false).toFixed(2)} s`,
            ...Object.keys(MODS).filter((id) => gear[id] > 0 && !MODS[id].when && !["life", "haste", "sluggish", "fragile"].includes(id)).map((id) => MODS[id].text(gear[id])),
          ];
          const more = sums.length > 9 ? [...sums.slice(0, 8), `and ${sums.length - 8} more`] : sums;
          more.forEach((line, i) => box.addChild(left(label(15, CREAM, line), -w / 2 + 28, h / 2 - 204 + i * 21, 290)));
        }

        // the bag
        const size = 64;
        const [bagX, bagY] = tall ? [-size * 2.5, -h / 2 + 186] : [-170, -h / 2 + 120];
        for (let i = 0; i < BAG; i++) {
          const spot = cell(size, hero.bag[hero.bag.length - 1 - i], null); // the newest first
          spot.position.set(bagX + (i % 6) * size, bagY + Math.floor(i / 6) * size);
          box.addChild(spot);
        }
        const how = label(14, DIM, hero.bag.length === BAG ? "Full! The least of it melts when you find more" : `${device.touch ? "Tap" : "Click"} something twice to wear it`);
        how.position.set(bagX + 2.5 * size, bagY + 3.5 * size + 14);
        box.addChild(how);

        // the one that's chosen, and what it would replace
        const textX = tall ? -w / 2 + 24 : 250;
        const textW = tall ? w - 48 : w / 2 - 270;
        let y = tall ? bagY + 3.5 * size + 44 : -h / 2 + 88;
        const write = (text: string, size: number, color: number) => {
          const words = label(size, color, text);
          words.anchor.set(0, 0);
          Object.assign(words.style, { wordWrap: true, wordWrapWidth: textW, align: "left" });
          words.position.set(textX, y);
          if (y + words.height > h / 2 - (tall ? 62 : 52)) { words.destroy(); return; } // there's no more room
          y += words.height - 3;
          box.addChild(words);
        };
        const tell = (item: Item, small: number) => {
          write(itemName(item), 22 - small, RARITIES[item.rarity].color);
          write(`${RARITIES[item.rarity].name} ${item.kind}, level ${item.level}`, 14, DIM);
          for (const line of itemLines(item)) { write(line, 16 - small / 2, CREAM); }
          if (item.legend && !small) { write(`"${LEGENDS[item.legend]?.quip ?? ""}"`, 14, 0xff5fa2); }
        };
        if (chosen) {
          const item = chosen;
          const slot = slotOf(item);
          tell(item, 0);
          if (!slot) {
            const others = worn.filter(({ kind }) => kind === item.kind);
            for (const other of others.slice(0, 2)) {
              y += 8;
              write("You wear:", 13, DIM);
              tell(other, 5);
            }
          }
          const melts = item.rarity >= 2 && !sure ? "Melt" : item.rarity >= 2 ? "Really?" : "Melt";
          const buttons = slot ? [button("Take off", 0x4d6fd0, () => act({ do: "off", slot }))] : [
            button("Wear", 0x3f9a48, () => act({ do: "wear", item: item.id })),
            button(`${melts} +${meltOf(item)} xp`, 0xd93a4a, () => {
              if (item.rarity >= 2 && !sure) { sure = true; redraw(); return; }
              sure = false;
              act({ do: "melt", item: item.id });
            }),
          ];
          let x = tall ? -w / 2 + 20 : textX - 4;
          for (const each of buttons) {
            const wide = each.width * 0.72;
            const holder = new Container(); // buttons grow by themselves when the mouse is over them
            holder.scale.set(0.72);
            holder.position.set(x + wide / 2, h / 2 - (tall ? 40 : 30));
            holder.addChild(each);
            box.addChild(holder);
            x += wide + 8;
          }
        } else { write(hero.bag.length + worn.length === 0 ? "Nothing yet. Monsters drop items, and when somebody picks one up, everyone gets one." : "Choose something to see what it does.", 17, CREAM); }

        const close = button(game ? "Close" : "Back", 0x8e44ec, onClose);
        close.position.set(0, h / 2 + 10);
        box.addChild(close);
        return { box, w: w + 24, h: h + 90 };
      }, game);
    },
  };
}
