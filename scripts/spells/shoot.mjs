// Draws spells into .smoke/spells.png, to look at them without playing: node scripts/spells/shoot.mjs ffw@0.2 hail@1.5
// A name is a mix, a grand spell, a burst or a zone, then the seconds since it began. s0.2 is a fireball on its way, p0.2 a cast the
// server hasn't answered yet, and
// a mix with a minus is cast on yourself. Needs Chrome or Chromium.
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium"; // preinstalled where Valeryia works
const BROWSER = existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM } : { channel: "chrome" };
const shots = process.argv.slice(2);

const server = await createServer({ configFile: false, server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ ...BROWSER, args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: Math.ceil(shots.length / 4) * 340 } });
  page.on("pageerror", (err) => console.error(err.message));
  page.on("console", (msg) => { if (["error", "warning"].includes(msg.type())) { console.error(msg.text().slice(0, 3000)); } });
  await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/spells/index.html?shots=${shots.join(",")}`);
  await page.waitForSelector("html[data-ready=true]", { state: "attached", timeout: 280_000 });
  mkdirSync(".smoke", { recursive: true });
  await page.screenshot({ path: ".smoke/spells.png" });
  console.log("Saved .smoke/spells.png");
} finally {
  await browser.close();
  await server.close();
}
