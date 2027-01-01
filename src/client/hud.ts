import { Container, Graphics, Sprite, Text, Texture, type Application, type FederatedPointerEvent, type Point } from "pixi.js";
import { ALLIES, type AllyKind } from "../shared/allies.js";
import { BIOMES } from "../shared/biomes.js";
import { CAULDRON_HP, DOCK_END, WAVES, type MonsterKind } from "../shared/constants.js";
import { GRANDS, GRAND_COOLDOWN, GRAND_KINDS, grandOf } from "../shared/grands.js";
import { COOLDOWN, ELEMENTS, ELEMENT_RULES, MAX_MIX, biteOf, canMix, describe, nameOf, type Element } from "../shared/spells.js";
import { CLOTHS, RARITIES, carried, readLook, type ItemKind, type Totals } from "../shared/items.js";
import { THEMES } from "../shared/waves.js";
import type { MyRoomState } from "../rooms/schema/MyRoomState.js";
import { HEIGHTS } from "./actors.js";
import { CARDS, missing, type Cards } from "./advice.js";
import { device } from "./device.js";
import { edgeLayout } from "./layout.js";
import { ELEMENT_COLORS, INK } from "./models.js";
import { safeArea } from "./safearea.js";
import { itemIcon } from "./wizards.js";

const FONT = "Lilita One";
export const CREAM = 0xf4f1e8;

/** From the middle of the mix to the button that drops it, on touch screens. */
export const CLEAR_X = 108;
/** The star on its other side: how grand magic is doing, and the way to its book. */
const STAR_X = -116;

export const loadFont = async () => {
  const font = new FontFace(FONT, "url(assets/lilita-one.woff2)");
  document.fonts.add(await font.load());
};

const logoImage = new Image();
export const loadLogo = () => {
  logoImage.src = "assets/logo.webp";
  return logoImage.decode();
};

/** The name of the game, swaying a little, with sparks rising off it. */
function makeLogo(width: number) {
  const logo = new Container();
  const picture = new Sprite(Texture.from(logoImage));
  picture.anchor.set(0.5);
  picture.setSize(width, width * logoImage.height / logoImage.width);
  const colors = [0xffffff, ...ELEMENTS.map((element) => ELEMENT_COLORS[element])];
  const sparks = colors.map((color) => new Graphics().star(0, 0, 4, 9, 3).fill(color).stroke({ color: INK, width: 2.5, join: "round" }));
  logo.addChild(picture, ...sparks);
  logo.onRender = () => {
    const now = performance.now() / 1000;
    logo.rotation = Math.sin(now * 1.3) * 0.015;
    sparks.forEach((spark, i) => {
      const life = now / 2.6 + i / sparks.length;
      const age = life % 1;
      // somewhere else each time, spread by the golden ratio
      const spot = (Math.floor(life) * 0.618 + i * 0.382) % 1;
      spark.position.set((spot - 0.5) * width * 0.94, picture.height * (0.3 - age * 0.65));
      spark.rotation = age * 2;
      spark.scale.set(Math.sin(age * Math.PI) * (0.7 + (i % 3) * 0.25));
    });
  };
  return logo;
}

/** White letters with an ink outline, so they read on anything. */
export function label(size: number, fill = 0xffffff, text = "") {
  return new Text({
    text, anchor: 0.5, resolution: Math.min(devicePixelRatio, 2) * 1.5,
    style: { fontFamily: FONT, fontSize: size, fill, stroke: { color: INK, width: Math.max(4, size * 0.2), join: "round" }, align: "center", padding: 8 },
  });
}

/** An element's sign, about 20 pixels tall. Each has its own shape, so color isn't the only way to tell. */
export function sign(g: Graphics, element: string, x: number, y: number, s: number) {
  const color = ELEMENT_COLORS[element];
  const ink = { color: INK, width: 2.5 * Math.max(0.7, s), join: "round" as const };
  if (element === "f") {
    g.poly([0, -11, 4, -5, 7, -7, 9, 3, 5, 9, -5, 9, -9, 3, -6, -3, -3, -1].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "w") {
    g.poly([0, -11, 5, -3, 8, 3, 6, 8, 0, 11, -6, 8, -8, 3, -5, -3].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "i") {
    g.star(x, y, 6, 11 * s, 5 * s).fill(color).stroke(ink);
  } else if (element === "s") {
    g.poly([-9, -9, 0, -11, 9, -9, 9, 1, 6, 7, 0, 11, -6, 7, -9, 1].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "d") { // a skull
    g.poly([-6, -10, 6, -10, 10, -5, 10, 2, 5, 5, 5, 10, -5, 10, -5, 5, -10, 2, -10, -5].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
    g.circle(x - 4 * s, y - 2 * s, 2.6 * s).circle(x + 4 * s, y - 2 * s, 2.6 * s).fill(INK);
  } else if (element === "v") { // an eye
    g.poly([-12, 0, -6, -6, 0, -8, 6, -6, 12, 0, 6, 6, 0, 8, -6, 6].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
    g.circle(x, y, 3.6 * s).fill(INK);
  } else if (element === "t") { // a bolt
    g.poly([2, -12, -8, 2, -1, 2, -3, 12, 8, -3, 1, -3, 6, -12].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "e") { // a mountain
    g.poly([-11, 9, -4, -8, 0, -3, 4, -10, 11, 9].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "o") { // nothing, with a ring around it
    g.circle(x, y, 10 * s).fill(color).stroke(ink);
    g.circle(x, y, 5 * s).fill(0x140a33).stroke({ color: 0xcfd2ff, width: 1.8 * s });
  } else {
    g.poly([-3.5, -10, 3.5, -10, 3.5, -3.5, 10, -3.5, 10, 3.5, 3.5, 3.5, 3.5, 10, -3.5, 10, -3.5, 3.5, -10, 3.5, -10, -3.5, -3.5, -3.5].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  }
}

function bar(g: Graphics, x: number, y: number, w: number, h: number, share: number, color: number) {
  g.roundRect(x - w / 2, y - h / 2, w, h, h / 2).fill(INK);
  const inner = (w - 6) * Math.max(0, Math.min(1, share));
  if (inner > 1) { g.roundRect(x - w / 2 + 3, y - h / 2 + 3, inner, h - 6, Math.min(inner, h - 6) / 2).fill(color); }
}

export function button(text: string, color: number, onClick: () => void) {
  const box = new Container();
  const words = label(30, 0xffffff, text);
  const w = words.width + 60;
  box.addChild(new Graphics().roundRect(-w / 2, -26, w, 60, 18).fill(INK).roundRect(-w / 2 + 4, -28, w - 8, 52, 14).fill(color), words);
  words.y = -2;
  box.eventMode = "static";
  box.cursor = "pointer";
  box.on("pointerover", () => box.scale.set(1.06));
  box.on("pointerout", () => box.scale.set(1));
  box.on("pointerdown", (e: FederatedPointerEvent) => { if (e.button === 0) { onClick(); } });
  return box;
}

export const board = (w: number, h: number) =>
  new Graphics().roundRect(-w / 2, -h / 2, w, h, 26).fill({ color: INK, alpha: 0.94 }).stroke({ color: 0xffc933, width: 4 });

interface Float { text: Text; age: number; x: number; y: number; z: number; aside: number; }

/** Where our level is, in the HUD's units: a corner that's free with a mouse, held sideways and upright. */
const bagAt = (w: number, low: boolean) => (!device.touch ? { x: 48, y: 46 } : low ? { x: 250, y: 128 } : { x: w - 42, y: 236 });

export function createHud(app: Application, toScreen: (x: number, y: number, z: number) => Point | null) {
  const world = new Container();
  const bars = new Graphics();
  world.addChild(bars);
  const edges = new Container();
  const lines = new Graphics();
  const wave = label(30);
  const note = label(17, CREAM);
  const potLabel = label(15, CREAM, "Cauldron");
  const health = label(18);
  const spellName = label(24);
  const spellText = label(16, CREAM);
  const banner = label(54);
  const status = label(22, 0xffc933);
  const respawn = label(34);
  const hint = label(22, 0xffffff);
  const wild = label(24, 0xffc933);
  const streak = label(40, 0xffc933);
  const starText = label(17);
  const bookKey = label(13, CREAM, "B");
  const alarms = Array.from({ length: 4 }, () => label(30, 0xffffff, "!"));
  edges.addChild(lines, wave, note, potLabel, health, spellName, spellText, banner, status, respawn, hint, wild, streak, starText, bookKey, ...alarms);
  const keys = ELEMENTS.map((element) => {
    const key = label(15, CREAM, `${ELEMENT_RULES[element].key}  ${ELEMENT_RULES[element].name}`);
    edges.addChild(key);
    return key;
  });
  const helper = label(15, 0xffc933, "Try a combo");
  helper.anchor.set(0, 0.5);
  edges.addChild(helper);
  const cardTexts = Array.from({ length: CARDS }, () => {
    const texts = { name: label(17), does: label(13, CREAM), keys: Array.from({ length: MAX_MIX }, () => label(13, CREAM)) };
    texts.name.anchor.set(0, 0.5);
    texts.does.anchor.set(0, 0.5);
    edges.addChild(texts.name, texts.does, ...texts.keys);
    return texts;
  });
  const overlay = new Container();
  const curtain = new Graphics();
  let curtainAge = 9;
  /** Seconds in this land. */
  let landAge = 0;
  app.stage.addChild(world, edges, curtain, overlay);
  edges.visible = false;

  const names = new Map<string, Text>();
  const floats: Float[] = [];
  let bannerAge = 9;
  /** Monsters beaten one right after the other. */
  let chain = 0;
  let chainAge = 9;
  let shake = 0;
  let shown = "";
  /** Laid out around 0,0, and scaled down to fit. */
  let panel: Container = null;
  let panelW = 0;
  let panelH = 0;
  /** Builds the panel again, for when the screen turns. */
  let build: (() => void) | null = null;
  let builtFor = "";
  let bookOpen = false;
  /** A panel with buttons over a game that goes on, and when the last one closed: the click that did it isn't for the game. */
  let overGame = false;
  let closedAt = -1000;
  /** What our wizard's items add to every mix. */
  let gear: Totals | null = null;
  let fresh = 0;
  let onBag = () => {};
  /** What we got lately. */
  const toasts = Array.from({ length: 5 }, () => ({ text: label(19), age: 99 }));
  const bagLevel = label(19);
  const bagKey = label(13, CREAM, "I");
  const bagNew = label(14);
  edges.addChild(bagLevel, bagKey, bagNew, ...toasts.map(({ text }) => text));
  let page = 0;
  /** How many waves our player survived, what they can mix for good and with their pouch, and whether this is the campaign. */
  let waves = 0;
  let known = "";
  let pouch = "";
  let campaign = false;
  const upright = () => app.screen.width < app.screen.height * 0.8;
  const flat = () => app.screen.width > app.screen.height * 1.85 && app.screen.height < 520;
  const screenKind = () => `${upright()} ${flat()} ${device.touch}`;
  function open(how: () => void) {
    if (overGame) { closedAt = performance.now(); }
    bookOpen = overGame = false;
    build = how;
    builtFor = screenKind();
    how();
  }

  function show(content: Container, w: number, h: number) {
    overlay.removeChildren().forEach((child) => child.destroy({ children: true }));
    panel = content;
    panelW = w;
    panelH = h;
    if (content) { overlay.addChild(content); }
  }

  /** Phones show the book in parts. */
  const PAGE = 9;
  const pages = () => (upright() || flat() || device.touch ? Math.ceil(GRAND_KINDS.length / PAGE) : 1);
  /** Every grand spell with its mix, over a game that goes on. Each time turns a page, and the last one closes it. */
  function toggleBook() {
    if (bookOpen && page + 1 < pages()) { page++; } else if (bookOpen) {
      build = null;
      bookOpen = false;
      show(null, 0, 0);
      return;
    }
    if (panel && !bookOpen) { return; }
    if (!bookOpen) { page = 0; }
    open(() => {
      const tall = upright();
      page = Math.min(page, pages() - 1);
      const kinds = pages() > 1 ? GRAND_KINDS.slice(page * PAGE, (page + 1) * PAGE) : GRAND_KINDS;
      const columns = tall ? 1 : pages() > 1 ? 2 : 3;
      const cell = tall ? 430 : 440;
      const h = 100 + Math.ceil(kinds.length / columns) * 72;
      const box = new Container();
      const signs = new Graphics();
      const title = label(38, 0xffc933, pages() > 1 ? `Grand spells ${page + 1}/${pages()}` : "Grand spells");
      title.y = -h / 2 + 6;
      const how = label(16, CREAM, `Mix one while your star is gold. It takes ${GRAND_COOLDOWN} seconds to shine again. ${device.touch ? (page + 1 < pages() ? "Tap for more." : "Tap to close.") : "B closes this."}`);
      how.y = -h / 2 + 48;
      how.scale.set(Math.min(1, (cell * columns - 30) / how.width));
      box.addChild(board(cell * columns + 10, h), signs, title, how);
      kinds.forEach((kind, i) => {
        const { mix, name } = GRANDS[kind];
        const missing = [...new Set(mix)].filter((element) => !canMix(element, known, pouch)).map((element) => ELEMENT_RULES[element as Element]);
        const does = missing.length > 0 ? `needs ${missing.map((each) => each.name).join(" and ")}${campaign ? "" : `, after ${Math.max(...missing.map((each) => each.waves))} waves`}` : GRANDS[kind].does;
        const left = (cell * columns) / -2 + (i % columns) * cell + 16;
        const y = -h / 2 + 105 + Math.floor(i / columns) * 72;
        [...mix].forEach((element, j) => {
          sign(signs, element, left + 20 + j * 34, y - (device.touch ? 0 : 6), 1.25);
          if (device.touch) { return; }
          const key = label(13, CREAM, ELEMENT_RULES[element as Element].key);
          key.position.set(left + 20 + j * 34, y + 18);
          box.addChild(key);
        });
        const what = label(21, missing.length > 0 ? 0xa593c9 : 0xffffff, name);
        const more = label(15, CREAM, does);
        for (const [text, dy] of [[what, -10], [more, 14]] as const) {
          text.anchor.set(0, 0.5);
          text.position.set(left + 116, y + dy);
          text.scale.set(Math.min(1, (cell - 140) / text.width));
          box.addChild(text);
        }
      });
      show(box, cell * columns + 30, h + 60);
      bookOpen = true;
    });
  }

  return {
    toggleBook,
    /** The book covers the game, so the thumb controls step aside. */
    reading: () => bookOpen || overGame,
    /** Something from another file. It's built again when the screen turns. `game`: the game goes on behind it. */
    panel(make: (screen: { tall: boolean }) => { box: Container; w: number; h: number }, game = false) {
      open(() => {
        const { box, w, h } = make({ tall: upright() });
        show(box, w, h);
        overGame = game;
      });
    },
    /** What our wizard's items do, and what the bag on the screen is for. */
    wear(totals: Totals) { gear = totals; },
    onBag(how: () => void) { onBag = how; },
    bagSeen() { fresh = 0; },
    /** News about our wizard, at the side. `isNew` is for what's in the bag now. */
    toast(text: string, color: number, isNew: boolean) {
      const last = toasts.pop();
      last.text.text = text;
      last.text.style.fill = color;
      last.age = 0;
      toasts.unshift(last);
      if (isNew) { fresh++; }
    },
    /** Whether a tap there was for the book: on its star, or anywhere while it's open. */
    tapBook(x: number, y: number): boolean {
      if (overGame || performance.now() - closedAt < 150) { return true; }
      const { ui, left, top, w, h, mixY } = edgeLayout(app.screen.width, app.screen.height, device.touch, safeArea);
      const bag = bagAt(w, mixY === h - 63);
      if (!bookOpen && edges.visible && Math.hypot((x - left) / ui - bag.x, (y - top) / ui - bag.y) < 30) { onBag(); return true; }
      if (!bookOpen && Math.hypot((x - left) / ui - w / 2 - STAR_X, (y - top) / ui - mixY) > 28) { return false; }
      toggleBook();
      return true;
    },
    /** `have` are the elements this player can mix, as far as this browser knows. */
    showMenu: (message: string, have: string, who: string, onPlay: () => void, onCampaign: () => void, onWizards: () => void) => open(() => {
      const tall = upright();
      const menu = new Container();
      const logoW = tall ? 420 : flat() ? 290 : 430;
      const logoH = logoW * logoImage.height / logoImage.width;
      const logo = makeLogo(logoW);
      logo.y = (tall ? -212 : -148) - logoH / 2;
      const tagline = label(23, 0xffffff, message || `Your spells hit everyone.${tall ? "\n" : " "}Try not to hit your friends. You will.`);
      tagline.y = tall ? -190 : -135;
      const back = board(tall ? 430 : 860, tall ? 410 : 274);
      back.y = tall ? 65 : 27;
      const rows = new Graphics();
      ELEMENTS.forEach((element, i) => {
        const perRow = tall ? 5 : ELEMENTS.length;
        const wide = tall ? 82 : 83;
        const row = Math.floor(i / perRow);
        const inRow = Math.min(perRow, ELEMENTS.length - row * perRow);
        const x = ((i % perRow) - (inRow - 1) / 2) * wide;
        const y = tall ? -96 + row * 94 : -62;
        sign(rows, element, x, y, 1.7);
        const name = label(20, ELEMENT_COLORS[element], device.touch ? ELEMENT_RULES[element].name : `${ELEMENT_RULES[element].key}  ${ELEMENT_RULES[element].name}`);
        name.position.set(x, y + 34);
        const locked = !have.includes(element);
        const does = label(15, locked ? 0xffc933 : CREAM, locked ? `after ${ELEMENT_RULES[element].waves} waves` : ELEMENT_RULES[element].verb);
        for (const text of [name, does]) { text.scale.set(Math.min(1, (wide - 6) / text.width)); }
        does.position.set(x, y + 58);
        menu.addChild(name, does);
      });
      const goal = label(18, 0xffc933, `Play: keep the cauldron alive through ${WAVES} waves of monsters${tall ? "\n" : ".  "}Campaign: beat the wizards of ten lands`);
      goal.y = tall ? 94 : 26;
      goal.scale.set(Math.min(1, (tall ? 410 : 830) / goal.width));
      const how = label(18, 0xffffff, device.touch ? (tall
        ? "Left thumb walks. Tap 1 to 3 elements\nto mix them, then tap Cast, or drag it to aim.\nSelf casts on yourself: water makes it a dash!\nTap the star for grand spells,\nand your level for your items"
        : "Left thumb walks. Tap 1 to 3 elements to mix them, then tap Cast, or drag it to aim.\nSelf casts on yourself: water makes it a dash!\nTap the star for grand spells, and your level for your items")
        : tall
        ? "WASD to move, mouse to aim\nMix 1 to 3 elements, then left click to cast\nRight click casts on yourself: water makes it a dash!\nSpace drops your mix\nB opens the book of grand spells, I your items"
        : "WASD to move, mouse to aim. Mix 1 to 3 elements, then left click to cast\nRight click casts on yourself: water makes it a dash! Space drops your mix\nB opens the book of grand spells, I your items. The wheel zooms");
      how.y = tall ? 178 : 86;
      how.scale.set(Math.min(1, (tall ? 410 : 830) / how.width));
      const play = button("Play", 0x8e44ec, onPlay);
      const journey = button("Campaign", 0xff6b2c, onCampaign);
      const wizards = button("Wizards", 0x23927f, onWizards);
      const all = [play, journey, wizards];
      const gap = tall ? 8 : 16;
      let x = -(all.reduce((sum, each) => sum + each.width, 0) + gap * 2) / 2;
      for (const each of all) {
        const wide = each.width;
        each.x = x + wide / 2;
        x += wide + gap;
      }
      const row = new Container();
      row.addChild(...all);
      row.position.set(flat() ? -60 : 0, tall ? 320 : 200); // sideways, the sign-in button is beside it
      row.scale.set(tall ? Math.min(1, 440 / row.width) : 1);
      const playing = label(18, 0xffc933, who);
      playing.y = tall ? 250 : 144;
      menu.addChildAt(back, 0);
      menu.addChildAt(rows, 1);
      menu.addChild(logo, tagline, goal, how, row, playing);
      const top = logo.y - logoH / 2 - 8;
      const bottom = tall ? 362 : 240;
      menu.pivot.y = (top + bottom) / 2;
      show(menu, tall ? 460 : 900, bottom - top);
    }),
    /** The campaign begins with one element. `have` are those to choose from, and `mastered` those whose wizard is beaten. */
    showStart: (have: string, mastered: string, onPick: (element: Element) => void, onBack: () => void) => open(() => {
      const tall = upright();
      const columns = tall ? 2 : 5;
      const [cellW, cellH] = tall ? [212, 104] : [176, 140];
      const w = columns * cellW + 30;
      const h = Math.ceil(ELEMENTS.length / columns) * cellH + 130;
      const box = new Container();
      const title = label(tall ? 34 : 44, 0xffc933, "Pick your first element");
      title.y = -h / 2 + 8;
      const sub = label(17, CREAM, `Ten lands, ten wizards. Beat one and their element is yours for good.${tall ? "\n" : " "}Until then, find elements in chests and on monsters.`);
      sub.y = -h / 2 + (tall ? 58 : 58);
      sub.scale.set(Math.min(1, (w - 30) / sub.width));
      box.addChild(board(w, h), title, sub);
      ELEMENTS.forEach((element, i) => {
        const open = have.includes(element);
        const cell = new Container();
        cell.position.set(((i % columns) - (columns - 1) / 2) * cellW, -h / 2 + 90 + (Math.floor(i / columns) + 0.5) * cellH);
        const back = new Graphics().roundRect(-cellW / 2 + 6, -cellH / 2 + 5, cellW - 12, cellH - 10, 16).fill({ color: open ? 0x4a3478 : 0x2b2044 }).stroke({ color: open ? ELEMENT_COLORS[element] : 0x4d3d70, width: 3 });
        const rows = new Graphics();
        sign(rows, element, tall ? -cellW / 2 + 40 : 0, tall ? 0 : -26, open ? 2.1 : 1.5);
        const name = label(23, open ? 0xffffff : 0x9a8ac0, ELEMENT_RULES[element].name);
        const does = label(14, mastered.includes(element) ? 0x5dff8f : open ? CREAM : 0xffc933, mastered.includes(element) ? "wizard beaten!" : open ? ELEMENT_RULES[element].verb : tall ? "beat its wizard" : "beat its wizard first");
        name.position.set(tall ? 26 : 0, tall ? -13 : 22);
        does.position.set(tall ? 26 : 0, tall ? 17 : 48);
        does.scale.set(Math.min(1, (cellW - (tall ? 90 : 24)) / does.width));
        cell.addChild(back, rows, name, does);
        if (open) {
          cell.eventMode = "static";
          cell.cursor = "pointer";
          cell.on("pointerover", () => cell.scale.set(1.05));
          cell.on("pointerout", () => cell.scale.set(1));
          cell.on("pointerdown", (e: FederatedPointerEvent) => { if (e.button === 0) { onPick(element); } });
        } else { cell.alpha = 0.8; }
        box.addChild(cell);
      });
      const back = button("Back", 0x8e44ec, onBack);
      back.y = h / 2 + 14;
      box.addChild(back);
      show(box, w + 30, h + 90);
    }),
    showMessage: (text: string, action?: string, onClick?: () => void) => open(() => {
      const box = new Container();
      const words = label(30, 0xffffff, text);
      box.addChild(board(Math.max(420, words.width + 80), action ? 200 : 110), words);
      if (action) {
        words.y = -40;
        const go = button(action, 0x8e44ec, onClick);
        go.y = 40;
        box.addChild(go);
      }
      show(box, 640, 240);
    }),
    showResults: (state: MyRoomState, news: string, onAgain: () => void, onMenu: () => void, onItems: () => void) => open(() => {
      const won = state.phase === "won";
      const count = state.awards.length;
      const tall = upright();
      const columns = flat() ? 2 : 1;
      const cell = tall ? 440 : columns === 2 ? 450 : 680;
      const rowH = tall ? 82 : 62;
      const h = (tall ? 215 : 200) + Math.ceil(count / columns) * rowH;
      const box = new Container();
      const title = label(tall ? 44 : 56, won ? 0x5dff8f : 0xff6b2c, campaign ? (won ? "All the wizards are beaten!" : "The brew ran out!") : won ? "The cauldron lives!" : "The cauldron broke!");
      title.y = -h / 2 + 10;
      title.scale.set(Math.min(1, (cell * columns - 30) / title.width));
      const sub = label(19, news ? 0xffc933 : CREAM, campaign ? (won ? "The swamp has never been this quiet" : `${BIOMES[state.biome as Element].name} got you this time.${tall ? "\n" : " "}Every element you won is still yours`) : news || won
        ? news || `All five waves,${tall ? "\n" : " "}and only some of the damage was yours`
        : `You got to wave ${state.wave} of ${WAVES}.${tall ? "\n" : " "}Nobody saw who did it`);
      sub.y = -h / 2 + (tall ? 66 : 62);
      box.addChild(board(cell * columns, h), title, sub);
      [...state.awards].forEach((award, i) => {
        const y = -h / 2 + (tall ? 146 : 116) + Math.floor(i / columns) * rowH;
        const left = (cell * columns) / -2 + (i % columns) * cell;
        const look = readLook(award.look);
        const hat = new Graphics();
        itemIcon(hat, "hat", look.hat, CLOTHS[look.hatColor], 0, 0, 1.15);
        hat.position.set(left + (tall ? 40 : 50), y);
        const what = label(22, 0xffc933, award.title);
        what.anchor.set(0, 0.5);
        what.position.set(left + (tall ? 78 : 90), y - (tall ? 24 : 11));
        const detail = label(15, CREAM, award.detail);
        detail.anchor.set(0, 0.5);
        detail.position.set(left + (tall ? 78 : 90), y + (tall ? 23 : 14));
        const who = label(22, 0xffffff, award.name);
        // upright, there's only room for the name on a line of its own
        who.anchor.set(tall ? 0 : 1, 0.5);
        who.scale.set(Math.min(1, (tall ? 330 : columns === 2 ? 130 : 220) / who.width));
        who.position.set(tall ? left + 78 : left + cell - 25, y);
        box.addChild(hat, what, detail, who);
      });
      const again = button("Again!", 0x8e44ec, onAgain);
      again.position.set(-145, h / 2 - 8);
      const items = button("Items", 0xff6b2c, onItems);
      items.position.set(8, h / 2 - 8);
      const menu = button("Menu", 0x4d6fd0, onMenu);
      menu.position.set(150, h / 2 - 8);
      box.addChild(again, items, menu);
      show(box, cell * columns + (tall ? 20 : 40), h + 80);
    }),
    hidePanel() {
      if (overGame) { closedAt = performance.now(); }
      bookOpen = overGame = false;
      build = null;
      show(null, 0, 0);
    },
    /** Another land: everything's dark for a moment. */
    curtain() {
      curtainAge = 0;
      landAge = 0;
    },
    banner(text: string, color = 0xffffff) {
      banner.text = text;
      banner.style.fill = color;
      bannerAge = 0;
    },
    /** One more monster is gone. */
    beaten() {
      chain = chainAge < 1.5 ? chain + 1 : 1;
      chainAge = 0;
    },
    status(text: string) { status.text = text; },
    /** The mix can't take that. */
    refuse() { shake = 1; },
    float(text: string, color: number, x: number, y: number, z: number, size = 24) {
      if (floats.length > 40) { floats.shift().text.destroy(); }
      const made = label(size, color, text);
      world.addChild(made);
      floats.push({ text: made, age: 0, x, y, z, aside: (Math.random() - 0.5) * 40 });
    },
    addName(id: string, name: string) {
      const made = label(16, CREAM, name);
      world.addChild(made);
      names.set(id, made);
    },
    removeName(id: string) {
      names.get(id)?.destroy();
      names.delete(id);
    },
    /** `place` tells where on the ground something is drawn, or nothing if it isn't. */
    update(dt: number, state: MyRoomState | null, selfId: string, mix: string, cooldown: number, cards: Cards, place: (id: string) => { x: number; y: number; z: number } | null) {
      const { width, height } = app.screen;
      const { touch } = device;
      const { ui, left, top, w, h, mixY } = edgeLayout(width, height, touch, safeArea);
      if (build && builtFor !== screenKind()) { open(build); }
      if (panel) {
        const fit = Math.min(1.3, (w * ui) / panelW, (h * ui) / panelH);
        panel.position.set(left + (w * ui) / 2, top + (h * ui) / 2);
        panel.scale.set(fit);
      }

      curtainAge += dt;
      curtain.clear();
      if (curtainAge < 0.9) { curtain.rect(0, 0, width, height).fill({ color: INK, alpha: Math.min(1, (0.9 - curtainAge) * 2) }); }

      bars.clear();
      for (let i = floats.length - 1; i >= 0; i--) {
        const float = floats[i];
        float.age += dt;
        const at = toScreen(float.x, float.y, float.z);
        if (float.age > 1 || !at) { float.text.destroy(); floats.splice(i, 1); continue; }
        float.text.position.set(at.x + float.aside * float.age, at.y - 60 * Math.sqrt(float.age));
        float.text.alpha = Math.min(1, (1 - float.age) * 3);
        float.text.scale.set(Math.min(1, float.age * 10));
      }
      if (!state) { return; }
      // the results have the screen to themselves
      const playing = state.phase === "break" || state.phase === "wave";
      edges.visible = playing && !overGame;
      for (const name of names.values()) { name.visible = false; }
      if (!playing) { return; }

      for (const orb of state.orbs.values()) {
        const spot = toScreen(orb.x, 0.7 + Math.sin(performance.now() / 260 + orb.x) * 0.12, orb.y);
        if (!spot) { continue; }
        bars.circle(spot.x, spot.y, 19).fill({ color: INK, alpha: 0.8 }).stroke({ color: ELEMENT_COLORS[orb.element], width: 3 });
        sign(bars, orb.element, spot.x, spot.y, 1);
      }
      for (const loot of state.loot.values()) {
        const spot = toScreen(loot.x, 0.8 + Math.sin(performance.now() / 260 + loot.x) * 0.14, loot.y);
        if (!spot) { continue; }
        const { color } = RARITIES[loot.rarity];
        const size = 22 + loot.rarity * 2;
        if (loot.rarity > 1) { bars.star(spot.x, spot.y, 8, size + 11, size, performance.now() / 900).fill({ color, alpha: 0.8 }); }
        bars.circle(spot.x, spot.y, size).fill(INK).stroke({ color, width: 3.5 });
        itemIcon(bars, loot.kind as ItemKind, 0, color, spot.x, spot.y, 0.72);
      }
      for (const [id, player] of state.players) {
        const at = place(id);
        const spot = at && toScreen(at.x, at.y + 2.35, at.z);
        const name = names.get(id);
        name.visible = !!spot && player.alive;
        if (!name.visible) { continue; }
        name.position.set(spot.x, spot.y - 12);
        const called = `Lv ${player.level}  ${player.name}`;
        if (name.text !== called) { name.text = called; }
        if (id !== selfId) { bar(bars, spot.x, spot.y + 6, 54, 10, player.hp / player.maxHp, player.shield > 0 ? ELEMENT_COLORS.s : 0x5dff8f); }
        const holds = id === selfId ? mix : player.mix;
        [...holds].forEach((element, i) => sign(bars, element, spot.x + (i - (holds.length - 1) / 2) * 22, spot.y - 36, 0.8));
      }
      for (const [id, monster] of state.monsters) {
        const { full } = monster;
        const boss = monster.kind === "boss" || monster.kind === "archmage";
        const at = monster.hp < full || boss ? place(id) : null;
        const spot = at && toScreen(at.x, at.y + HEIGHTS[monster.kind as MonsterKind] + (boss ? 0.6 : 0.35), at.z);
        if (spot) { bar(bars, spot.x, spot.y, boss ? 150 : 44, boss ? 16 : 9, monster.hp / full, monster.shield > 0 ? ELEMENT_COLORS.s : 0xff6b2c); }
      }

      for (const [id, ally] of state.allies) {
        const { hp } = ALLIES[ally.kind as AllyKind];
        const at = ally.hp < hp ? place(id) : null;
        const spot = at && toScreen(at.x, at.y + 0.35, at.z);
        if (spot) { bar(bars, spot.x, spot.y, 44, 9, ally.hp / hp, 0x5dff8f); }
      }

      const me = state.players.get(selfId);
      waves = me?.waves ?? 0;
      known = me?.known ?? "";
      pouch = me?.pouch ?? "";
      const land = BIOMES[state.biome as Element] ?? null;
      const next = BIOMES[state.next as Element] ?? null;
      campaign = land !== null;
      landAge += dt;
      edges.scale.set(ui);
      edges.position.set(left, top);
      lines.clear();
      wave.position.set(w / 2, 26);
      const waveText = land ? `Land ${state.wave} of ${ELEMENTS.length}: ${land.name}` : `${state.wave === WAVES ? "Final wave" : `Wave ${state.wave} of ${WAVES}`}: ${THEMES[state.theme].title}`;
      wave.text = waveText;
      note.position.set(w / 2, 54);
      const facing = land && [...state.monsters.values()].some(({ kind }) => kind === "archmage");
      note.text = land ? (state.phase === "break" ? (next ? `off to ${next.name} in ${state.countdown}` : `home in ${state.countdown}`)
        : facing ? `Beat ${land.boss.name}!` : state.left === 0 ? "Somebody is coming…" : `${state.left} guard${state.left === 1 ? "" : "s"} left`) : state.phase === "break" ? `starts in ${state.countdown}` : `${state.left} monster${state.left === 1 ? "" : "s"} left`;
      potLabel.position.set(w / 2, 80);
      potLabel.text = land ? "Brew: every knock-out takes some" : "Cauldron";
      bar(lines, w / 2, 100, 300, 20, state.cauldron / CAULDRON_HP, state.cauldron > 100 ? 0x5dff8f : 0xff6b2c);

      hint.visible = land ? bannerAge > 2.2 && (state.phase === "break" ? next !== null : landAge < 10) : state.phase === "break";
      hint.text = land ? (state.phase === "break" && next ? `Next: ${next.name}\n${next.hint}` : `Beat the guards, open the chests\n${land.hint}`) : `Next: ${THEMES[state.theme].title}\n${THEMES[state.theme].hint}`;
      // clear of the combo helper on phones: under it upright, beside it sideways
      const sideways = touch && mixY === h - 63;
      hint.position.set(w / 2, touch && !sideways ? 292 : 145);
      hint.scale.set(Math.min(1, (sideways ? w - 440 : w - 24) / (hint.width / hint.scale.x)));
      chainAge += dt;
      streak.visible = chain >= 3 && chainAge < 1.5;
      streak.text = `${chain} in a row!`;
      streak.position.set(w / 2, 150);
      streak.scale.set((1 + Math.min(chain, 12) * 0.03) * (1 + Math.max(0, 0.2 - chainAge) * 2));
      streak.alpha = Math.min(1, (1.5 - chainAge) * 3);
      // docks that are about to be busy, at the edge of the screen when they're off it
      alarms.forEach((alarm, dock) => {
        const angle = (dock * Math.PI) / 2;
        const spot = (state.docks & (1 << dock)) !== 0 && toScreen(Math.cos(angle) * (DOCK_END - 2), 0.5, Math.sin(angle) * (DOCK_END - 2));
        alarm.visible = !!spot;
        if (!spot) { return; }
        const [dx, dy] = [(spot.x - left) / ui - w / 2, (spot.y - top) / ui - h / 2];
        const inside = Math.min(1, (w / 2 - 44) / Math.abs(dx), (h / 2 - (dy < 0 ? 170 : 130)) / Math.abs(dy));
        const [ax, ay] = [w / 2 + dx * inside, h / 2 + dy * inside];
        const beat = 1 + Math.sin(performance.now() / 90) * 0.1;
        const turn = Math.atan2(dy, dx);
        const tip = (far: number, off: number) => [ax + Math.cos(turn + off) * far * beat, ay + Math.sin(turn + off) * far * beat];
        if (inside < 1) { lines.poly([...tip(40, 0), ...tip(25, 0.8), ...tip(25, -0.8)]).fill(0xff3b2c).stroke({ color: INK, width: 4, join: "round" }); }
        lines.circle(ax, ay, 23 * beat).fill(0xff3b2c).stroke({ color: INK, width: 4 });
        alarm.position.set(ax, ay);
      });

      // the way to the nearest guard and the nearest chest, when they're off the screen
      const at = land && place(selfId);
      if (at && state.phase === "wave") {
        const nearest = <T extends { x: number; y: number }>(all: T[]) => all.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.z) - Math.hypot(b.x - at.x, b.y - at.z))[0];
        const point = (to: { x: number; y: number } | undefined, color: number, chest: boolean) => {
          const spot = to && toScreen(to.x, 0.5, to.y);
          if (!spot) { return; }
          const [dx, dy] = [(spot.x - left) / ui - w / 2, (spot.y - top) / ui - h / 2];
          const inside = Math.min((w / 2 - 40) / Math.abs(dx), (h / 2 - (dy < 0 ? 150 : 130)) / Math.abs(dy));
          if (Math.abs(dx) < w / 2 - 20 && Math.abs(dy) < h / 2 - 20) { return; }
          const [ax, ay] = [w / 2 + dx * inside, h / 2 + dy * inside];
          const turn = Math.atan2(dy, dx);
          const tip = (far: number, off: number) => [ax + Math.cos(turn + off) * far, ay + Math.sin(turn + off) * far];
          lines.poly([...tip(33, 0), ...tip(19, 0.8), ...tip(19, -0.8)]).fill(color).stroke({ color: INK, width: 4, join: "round" });
          lines.circle(ax, ay, 18).fill(color).stroke({ color: INK, width: 4 });
          if (chest) { lines.roundRect(ax - 9, ay - 7, 18, 14, 3).fill(0x9a5a34).stroke({ color: INK, width: 2.5 }).rect(ax - 2, ay - 3, 4, 5).fill(0xffc933); } else {
            lines.circle(ax - 6, ay - 1, 3.5).circle(ax + 6, ay - 1, 3.5).fill(INK);
          }
        };
        point(nearest([...state.props.values()].filter(({ kind }) => kind === "chest")), 0xffc933, true);
        point(nearest([...state.monsters.values()]), 0xff6b2c, false);
      }

      if (me) {
        const middle = touch ? w / 2 : 130;
        const healthY = touch ? mixY + 47 : h - 26;
        health.anchor.set(touch ? 0.5 : 0, 0.5);
        health.position.set(touch ? middle : 24, touch ? healthY : h - 52);
        health.text = me.shield === 0 ? `${me.hp} of ${me.maxHp} health` : touch ? `${me.hp} + ${me.shield} shield` : `${me.hp} health + ${me.shield} shield`;
        health.style.fill = me.shield > 0 ? ELEMENT_COLORS.s : 0xffffff;
        bar(lines, middle, healthY, touch ? 170 : 220, 24, me.hp / me.maxHp, me.hp > me.maxHp * 0.3 ? 0x5dff8f : 0xff6b2c);
        respawn.position.set(w / 2, h / 2);
        respawn.text = me.alive ? "" : `Back in ${me.respawn}`;
      }

      // our level, and the way to the bag
      const bag = bagAt(w, mixY === h - 63);
      const turn = ((me?.xp ?? 0) / 100) * Math.PI * 2;
      lines.circle(bag.x, bag.y, 25).fill({ color: INK, alpha: 0.85 }).stroke({ color: 0x4d3d70, width: 6 });
      if (turn > 0) { lines.moveTo(bag.x, bag.y - 25).arc(bag.x, bag.y, 25, -Math.PI / 2, -Math.PI / 2 + turn).stroke({ color: 0xffc933, width: 6 }); }
      bagLevel.position.set(bag.x, bag.y);
      bagLevel.text = `${me?.level ?? 1}`;
      bagKey.visible = !touch;
      bagKey.position.set(bag.x, bag.y + 38);
      bagNew.visible = fresh > 0;
      if (fresh > 0) {
        lines.circle(bag.x + 20, bag.y - 18, 12 + Math.sin(performance.now() / 160) * 1.2).fill(0xff5fa2).stroke({ color: INK, width: 3 });
        bagNew.position.set(bag.x + 20, bag.y - 18);
        bagNew.text = `${fresh}`;
      }
      toasts.forEach((toast, i) => {
        toast.age += dt;
        toast.text.visible = toast.age < 5;
        toast.text.alpha = Math.min(1, (5 - toast.age) * 2);
        toast.text.anchor.set(touch ? 0.5 : 0, 0.5);
        toast.text.position.set(touch ? w / 2 : bag.x + 44, (touch ? h * 0.42 : bag.y) + i * 25);
      });

      wild.visible = !!me && me.wild > 0;
      if (wild.visible) {
        wild.text = `Wild magic ${me.wild}`;
        wild.position.set(w / 2, mixY - 100);
        lines.roundRect(w / 2 - 92, mixY - 34, 184, 68, 20).fill({ color: 0xffc933, alpha: 0.5 + Math.sin(performance.now() / 80) * 0.25 }).stroke({ color: INK, width: 3 });
      }
      shake = Math.max(0, shake - dt * 4);
      const x = w / 2 + Math.sin(shake * 25) * shake * 8;
      for (let i = 0; i < MAX_MIX; i++) {
        const sx = x + (i - 1) * 56;
        lines.roundRect(sx - 25, mixY - 25, 50, 50, 14).fill({ color: INK, alpha: 0.75 }).stroke({ color: cooldown > 0 ? 0x6a5694 : CREAM, width: 3 });
        if (mix[i]) { sign(lines, mix[i], sx, mixY, 1.6); }
      }
      const resting = me?.grand ?? 0;
      const starX = w / 2 + STAR_X;
      const beat = resting === 0 ? 1 + Math.sin(performance.now() / 260) * 0.07 : 0.9;
      lines.star(starX, mixY, 5, 25 * beat, 12.5 * beat).fill(resting === 0 ? 0xffc933 : 0x4d3d70).stroke({ color: INK, width: 4, join: "round" });
      starText.position.set(starX, mixY + 1);
      starText.text = resting === 0 ? "" : `${resting}`;
      bookKey.visible = !touch;
      bookKey.position.set(starX, mixY + 34);
      if (cooldown > 0 && !touch) { bar(lines, w / 2, h - 28, 160, 10, 1 - cooldown / COOLDOWN, CREAM); }
      keys.forEach((key, i) => {
        key.visible = !touch;
        if (touch) { return; }
        const kx = w - 118;
        const ky = h - 31 - (ELEMENTS.length - 1 - i) * 27;
        const element = ELEMENTS[i];
        const loose = pouch.split(element).length - 1;
        const open = known.includes(element) || loose > 0;
        const left = ELEMENT_RULES[element].waves - waves;
        key.style.fill = loose > 0 ? 0xffc933 : CREAM;
        key.text = campaign ? `${ELEMENT_RULES[element].key}  ${ELEMENT_RULES[element].name}${loose > 0 ? ` x${loose}` : ""}` : `${ELEMENT_RULES[element].key}  ${open ? ELEMENT_RULES[element].name : `in ${left} wave${left === 1 ? "" : "s"}`}`;
        key.alpha = open ? 1 : campaign ? 0.45 : 0.6;
        sign(lines, element, kx - 18, ky, open ? 0.9 : 0.6);
        key.anchor.set(0, 0.5);
        key.position.set(kx, ky);
      });

      // the combo helper: every card has a fixed place, and so has everything on it
      const cardW = touch ? 205 : 340;
      const cardH = touch ? 34 : 48;
      const cardX = touch ? 10 : 20;
      const upright = touch && mixY !== h - 63;
      // on phones in a free corner at the top, else over the health, and over the mix's name too if that comes close
      const cardsY = touch ? (upright ? 146 : 34) : h - (w < 1060 ? 170 : 78) - CARDS * (cardH + 5);
      helper.position.set(cardX + 4, cardsY - 13);
      helper.text = mix ? "Your combo can become" : "Try a combo";
      helper.visible = mix.length < MAX_MIX;
      cardTexts.forEach((texts, i) => {
        const card = cards[i];
        const all = [texts.name, texts.does, ...texts.keys];
        for (const text of all) { text.visible = false; }
        if (!card) { return; }
        const top = cardsY + i * (cardH + 5);
        const rest = missing(card, mix);
        const started = mix !== "" && rest !== null;
        const grand = resting === 0 ? grandOf(card) : null;
        lines.roundRect(cardX, top, cardW, cardH, 12).fill({ color: grand ? 0x5a3a10 : INK, alpha: grand ? 0.9 : 0.75 })
          .stroke({ color: grand && rest !== "" ? 0xffc933 : started ? (rest === "" ? 0x5dff8f : 0xffc933) : 0x6a5694, width: 3 });
        let queued = started ? mix : "";
        [...card].forEach((element, j) => {
          const sx = cardX + 22 + j * 29;
          const done = queued.includes(element);
          if (done) {
            queued = queued.replace(element, "");
            lines.roundRect(sx - 14, top + 3, 28, cardH - 6, 9).fill({ color: 0xffc933, alpha: 0.55 });
          }
          sign(lines, element, sx, top + (touch ? cardH / 2 : 17), 0.9);
          const key = texts.keys[j];
          key.visible = !touch;
          key.text = ELEMENT_RULES[element as Element].key;
          key.position.set(sx, top + 36);
        });
        const textX = cardX + 24 + MAX_MIX * 29;
        // on phones a long name takes two lines, and there's no room for what it does
        const name = grand ? GRANDS[grand].name : nameOf(card);
        texts.name.style.fill = grand ? 0xffc933 : 0xffffff;
        const half = touch && name.length > 16 ? name.lastIndexOf(" ", name.length * 0.65) : -1;
        texts.name.text = half > 0 ? `${name.slice(0, half)}\n${name.slice(half + 1)}` : name;
        texts.name.style.fontSize = touch ? 14 : 17;
        texts.name.style.align = "left";
        texts.does.text = grand ? GRANDS[grand].does : describe(card);
        texts.name.visible = true;
        texts.does.visible = !touch;
        texts.name.position.set(textX, top + (touch ? cardH / 2 : 16));
        texts.does.position.set(textX, top + 35);
        for (const text of [texts.name, texts.does]) { text.scale.set(Math.min(1, (cardX + cardW - 4 - textX) / (text.width / text.scale.x))); }
      });
      spellName.position.set(w / 2, mixY - 71);
      spellText.position.set(w / 2, mixY - 46);
      const grand = resting === 0 ? grandOf(mix) : null;
      const whole = gear && mix ? carried(gear, mix) : mix;
      if (whole + grand !== shown) {
        shown = whole + grand;
        spellName.text = grand ? `${GRANDS[grand].name}!` : mix ? nameOf(whole) : "";
        spellName.style.fill = grand ? 0xffc933 : 0xffffff;
        const bite = biteOf(whole, me?.start ?? "");
        spellText.text = grand ? GRANDS[grand].does : mix ? [describe(whole), bite > 0 && `${bite} more to monsters`].filter(Boolean).join(", ") : "";
      }
      // on a phone held sideways, between the thumb buttons
      const room = touch && mixY === h - 63 ? w - 500 : w - 24;
      for (const text of [spellName, spellText]) { text.scale.set(Math.min(1, room / (text.width / text.scale.x))); }

      bannerAge += dt;
      banner.visible = bannerAge < 2.2;
      banner.position.set(w / 2, h * 0.3);
      banner.alpha = Math.min(1, (2.2 - bannerAge) * 2);
      banner.scale.set((w < 600 ? 0.7 : 1) * (1 + Math.max(0, 0.25 - bannerAge) * 2));
      status.position.set(w / 2, 140);
    },
  };
}
export type Hud = ReturnType<typeof createHud>;
