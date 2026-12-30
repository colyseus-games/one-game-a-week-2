// Draws the lands of the campaign with their wizards into .smoke/lands.png: node scripts/lands/shoot.mjs f w i
// Without letters, all ten. Needs Chrome or Chromium.
import { existsSync, mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium"; // preinstalled where Valeryia works
const BROWSER = existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM } : { channel: "chrome" };
const lands = process.argv.length > 2 ? process.argv.slice(2) : [..."fwilsdvteo"];

const server = await createServer({ configFile: false, server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({ ...BROWSER, args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1520, height: Math.ceil(lands.length / 2) * 480 } });
  page.on("pageerror", (err) => console.error(err.message));
  page.on("console", (msg) => { if (["error", "warning"].includes(msg.type())) { console.error(msg.text().slice(0, 3000)); } });
  await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/lands/index.html?lands=${lands.join(",")}`);
  await page.waitForSelector("html[data-ready=true]", { state: "attached", timeout: 280_000 });
  mkdirSync(".smoke", { recursive: true });
  await page.screenshot({ path: ".smoke/lands.png" });
  console.log("Saved .smoke/lands.png");
} finally {
  await browser.close();
  await server.close();
}
