import { Container, Graphics, Text, type Application, type FederatedPointerEvent, type Point } from "pixi.js";
import { CAULDRON_HP, MONSTERS, WAVES, WIZARD_HP, type MonsterKind } from "../shared/constants.js";
import { COOLDOWN, ELEMENTS, MAX_MIX, describe, nameOf } from "../shared/spells.js";
import type { MyRoomState } from "../rooms/schema/MyRoomState.js";
import { ELEMENT_COLORS, INK, ROBES } from "./models.js";

const FONT = "Lilita One";
const CREAM = 0xf4f1e8;
const NAMES: Record<string, string> = { f: "Fire", w: "Water", i: "Frost", l: "Life" };

export const loadFont = async () => {
  const font = new FontFace(FONT, "url(assets/lilita-one.woff2)");
  document.fonts.add(await font.load());
};

/** White letters with an ink outline, so they read on anything. */
function label(size: number, fill = 0xffffff, text = "") {
  return new Text({
    text, anchor: 0.5, resolution: Math.min(devicePixelRatio, 2) * 1.5,
    style: { fontFamily: FONT, fontSize: size, fill, stroke: { color: INK, width: Math.max(4, size * 0.2), join: "round" }, align: "center", padding: 8 },
  });
}

/** An element's sign, about 20 pixels tall. Each has its own shape, so color isn't the only way to tell. */
function sign(g: Graphics, element: string, x: number, y: number, s: number) {
  const color = ELEMENT_COLORS[element];
  const ink = { color: INK, width: 2.5 * Math.max(0.7, s), join: "round" as const };
  if (element === "f") {
    g.poly([0, -11, 4, -5, 7, -7, 9, 3, 5, 9, -5, 9, -9, 3, -6, -3, -3, -1].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "w") {
    g.poly([0, -11, 5, -3, 8, 3, 6, 8, 0, 11, -6, 8, -8, 3, -5, -3].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  } else if (element === "i") {
    g.star(x, y, 6, 11 * s, 5 * s).fill(color).stroke(ink);
  } else {
    g.poly([-3.5, -10, 3.5, -10, 3.5, -3.5, 10, -3.5, 10, 3.5, 3.5, 3.5, 3.5, 10, -3.5, 10, -3.5, 3.5, -10, 3.5, -10, -3.5, -3.5, -3.5].map((n, i) => n * s + (i % 2 ? y : x))).fill(color).stroke(ink);
  }
}

function bar(g: Graphics, x: number, y: number, w: number, h: number, share: number, color: number) {
  g.roundRect(x - w / 2, y - h / 2, w, h, h / 2).fill(INK);
  const inner = (w - 6) * Math.max(0, Math.min(1, share));
  if (inner > 1) { g.roundRect(x - w / 2 + 3, y - h / 2 + 3, inner, h - 6, Math.min(inner, h - 6) / 2).fill(color); }
}

function button(text: string, color: number, onClick: () => void) {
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

interface Float { text: Text; age: number; x: number; y: number; z: number; aside: number; }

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
  edges.addChild(lines, wave, note, potLabel, health, spellName, spellText, banner, status, respawn);
  const keys = ELEMENTS.map((element, i) => {
    const key = label(15, CREAM, `${i + 1} ${NAMES[element]}`);
    edges.addChild(key);
    return key;
  });
  const overlay = new Container();
  app.stage.addChild(world, edges, overlay);
  edges.visible = false;

  const names = new Map<string, Text>();
  const floats: Float[] = [];
  let bannerAge = 9;
  let shake = 0;
  let shown = "";
  /** Laid out around 0,0, and scaled down to fit. */
  let panel: Container = null;
  let panelW = 0;
  let panelH = 0;

  function show(content: Container, w: number, h: number) {
    overlay.removeChildren().forEach((child) => child.destroy({ children: true }));
    panel = content;
    panelW = w;
    panelH = h;
    if (content) { overlay.addChild(content); }
  }
  const board = (w: number, h: number) =>
    new Graphics().roundRect(-w / 2, -h / 2, w, h, 26).fill({ color: INK, alpha: 0.94 }).stroke({ color: 0xffc933, width: 4 });

  return {
    showMenu(message: string, onPlay: () => void) {
      const menu = new Container();
      const title = label(78, 0xffc933, "Oops, All Wizards");
      title.y = -205;
      title.rotation = -0.03;
      const tagline = label(23, 0xffffff, message || "Protect the cauldron. Try not to hit your friends. You will.");
      tagline.y = -135;
      const back = board(700, 260);
      back.y = 20;
      const rows = new Graphics();
      ELEMENTS.forEach((element, i) => {
        const x = -255 + i * 170;
        sign(rows, element, x, -62, 1.7);
        const name = label(20, ELEMENT_COLORS[element], `${i + 1}  ${NAMES[element]}`);
        name.position.set(x, -28);
        const does = label(15, CREAM, { f: "burns", w: "pushes", i: "slows", l: "heals" }[element]);
        does.position.set(x, -4);
        menu.addChild(name, does);
      });
      const how = label(18, 0xffffff,
        "Mix 1 to 3 elements, then left click to cast. Spells hit everyone.\nRight click casts on yourself: water makes it a dash!\nWASD to move, mouse to aim, Q to drop your mix");
      how.y = 80;
      const play = button("Play", 0x8e44ec, onPlay);
      play.y = 200;
      menu.addChildAt(back, 0);
      menu.addChildAt(rows, 1);
      menu.addChild(title, tagline, how, play);
      show(menu, 760, 520);
    },
    showMessage(text: string, action?: string, onClick?: () => void) {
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
    },
    showResults(state: MyRoomState, onAgain: () => void) {
      const won = state.phase === "won";
      const count = state.awards.length;
      const h = 200 + count * 62;
      const box = new Container();
      const title = label(56, won ? 0x5dff8f : 0xff6b2c, won ? "The cauldron lives!" : "The cauldron broke!");
      title.y = -h / 2 + 10;
      const sub = label(19, CREAM, won ? "All five waves, and only some of the damage was yours" : `You got to wave ${state.wave} of ${WAVES}. Nobody saw who did it`);
      sub.y = -h / 2 + 62;
      box.addChild(board(680, h), title, sub);
      [...state.awards].forEach((award, i) => {
        const y = -h / 2 + 116 + i * 62;
        const hat = new Graphics().poly([-24, 14, 24, 14, 12, 8, 3, -22, -12, 8]).fill(ROBES[award.robe]).stroke({ color: INK, width: 3, join: "round" });
        hat.position.set(-290, y);
        const what = label(22, 0xffc933, award.title);
        what.anchor.set(0, 0.5);
        what.position.set(-250, y - 11);
        const detail = label(15, CREAM, award.detail);
        detail.anchor.set(0, 0.5);
        detail.position.set(-250, y + 14);
        const who = label(22, 0xffffff, award.name);
        who.anchor.set(1, 0.5);
        who.scale.set(Math.min(1, 220 / who.width));
        who.position.set(300, y);
        box.addChild(hat, what, detail, who);
      });
      const again = button("Again!", 0x8e44ec, onAgain);
      again.y = h / 2 - 8;
      box.addChild(again);
      show(box, 720, h + 80);
    },
    hidePanel() { show(null, 0, 0); },
    banner(text: string, color = 0xffffff) {
      banner.text = text;
      banner.style.fill = color;
      bannerAge = 0;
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
    update(dt: number, state: MyRoomState | null, selfId: string, mix: string, cooldown: number, place: (id: string) => { x: number; y: number; z: number } | null) {
      const { width, height } = app.screen;
      const ui = Math.max(0.6, Math.min(1.25, Math.min(width / 1280, height / 720)));
      if (panel) {
        const fit = Math.min(1.3, width / panelW, height / panelH);
        panel.position.set(width / 2, height / 2);
        panel.scale.set(fit);
      }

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
      edges.visible = playing;
      for (const name of names.values()) { name.visible = false; }
      if (!playing) { return; }

      for (const [id, player] of state.players) {
        const at = place(id);
        const spot = at && toScreen(at.x, at.y + 2.35, at.z);
        const name = names.get(id);
        name.visible = !!spot && player.alive;
        if (!name.visible) { continue; }
        name.position.set(spot.x, spot.y - 12);
        if (id !== selfId) { bar(bars, spot.x, spot.y + 6, 54, 10, player.hp / WIZARD_HP, 0x5dff8f); }
        const holds = id === selfId ? mix : player.mix;
        [...holds].forEach((element, i) => sign(bars, element, spot.x + (i - (holds.length - 1) / 2) * 22, spot.y - 36, 0.8));
      }
      for (const [id, monster] of state.monsters) {
        const full = MONSTERS[monster.kind as MonsterKind].hp;
        const at = monster.hp < full || monster.kind === "boss" ? place(id) : null;
        const spot = at && toScreen(at.x, at.y + { bogling: 1.4, shellback: 2, boss: 5.6 }[monster.kind as MonsterKind], at.z);
        if (spot) { bar(bars, spot.x, spot.y, monster.kind === "boss" ? 150 : 44, monster.kind === "boss" ? 16 : 9, monster.hp / full, 0xff6b2c); }
      }

      const me = state.players.get(selfId);
      edges.scale.set(ui);
      const w = width / ui;
      const h = height / ui;
      lines.clear();
      wave.position.set(w / 2, 26);
      const waveText = state.wave === WAVES ? "Final wave" : `Wave ${state.wave} of ${WAVES}`;
      wave.text = waveText;
      note.position.set(w / 2, 54);
      note.text = state.phase === "break" ? `starts in ${state.countdown}` : `${state.left} monster${state.left === 1 ? "" : "s"} left`;
      potLabel.position.set(w / 2, 80);
      bar(lines, w / 2, 100, 300, 20, state.cauldron / CAULDRON_HP, state.cauldron > 100 ? 0x5dff8f : 0xff6b2c);

      if (me) {
        health.position.set(100, h - 52);
        health.text = `${me.hp} health`;
        bar(lines, 130, h - 26, 220, 24, me.hp / WIZARD_HP, me.hp > 30 ? 0x5dff8f : 0xff6b2c);
        respawn.position.set(w / 2, h / 2);
        respawn.text = me.alive ? "" : `Back in ${me.respawn}`;
      }

      shake = Math.max(0, shake - dt * 4);
      const x = w / 2 + Math.sin(shake * 25) * shake * 8;
      for (let i = 0; i < MAX_MIX; i++) {
        const sx = x + (i - 1) * 56;
        lines.roundRect(sx - 25, h - 88, 50, 50, 14).fill({ color: INK, alpha: 0.75 }).stroke({ color: cooldown > 0 ? 0x6a5694 : CREAM, width: 3 });
        if (mix[i]) { sign(lines, mix[i], sx, h - 63, 1.6); }
      }
      if (cooldown > 0) { bar(lines, w / 2, h - 28, 160, 10, 1 - cooldown / COOLDOWN, CREAM); }
      keys.forEach((key, i) => {
        const kx = w - 118;
        const ky = h - 112 + i * 27;
        sign(lines, ELEMENTS[i], kx - 18, ky, 0.9);
        key.anchor.set(0, 0.5);
        key.position.set(kx, ky);
      });
      spellName.position.set(w / 2, h - 134);
      spellText.position.set(w / 2, h - 109);
      if (mix !== shown) {
        shown = mix;
        spellName.text = mix ? nameOf(mix) : "";
        spellText.text = mix ? describe(mix) : "";
      }

      bannerAge += dt;
      banner.visible = bannerAge < 2.2;
      banner.position.set(w / 2, h * 0.3);
      banner.alpha = Math.min(1, (2.2 - bannerAge) * 2);
      banner.scale.set(1 + Math.max(0, 0.25 - bannerAge) * 2);
      status.position.set(w / 2, 140);
    },
  };
}
export type Hud = ReturnType<typeof createHud>;
