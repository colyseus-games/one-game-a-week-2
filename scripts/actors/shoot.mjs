// Draws creatures moving, eight frames each, into .smoke/actors.png: node scripts/actors/shoot.mjs wizard.walk bogling.hit boss.walk.15
// A name is wizard, a monster or a friend. What it does is walk, away or side (wizards), hit, stand, climb (monsters), cheer, glum, dizzy or out, and the
// last number is the hundredths of a second between two frames. A wizard in other clothes is their look, as in 1-4-1-0-2.walk.
// Needs Chrome or Chromium.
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
  const page = await browser.newPage({ viewport: { width: 1920, height: shots.length * 240 } });
  page.on("pageerror", (err) => console.error(err.message));
  page.on("console", (msg) => { if (["error", "warning"].includes(msg.type())) { console.error(msg.text().slice(0, 3000)); } });
  await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/actors/index.html?shots=${shots.join(",")}`);
  await page.waitForSelector("html[data-ready=true]", { state: "attached", timeout: 280_000 });
  mkdirSync(".smoke", { recursive: true });
  await page.screenshot({ path: ".smoke/actors.png" });
  console.log("Saved .smoke/actors.png");
} finally {
  await browser.close();
  await server.close();
}
