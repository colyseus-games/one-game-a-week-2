// Renders scripts/logo/index.html into public/assets/logo.webp. Needs Chrome or Chromium.
import { existsSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const SANDBOX_CHROMIUM = "/opt/pw-browsers/chromium"; // preinstalled where Valeryia works
const BROWSER = existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM } : { channel: "chrome" };

const server = await createServer({ configFile: false, server: { port: 0 } });
await server.listen();
const browser = await chromium.launch(BROWSER);
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 560 } });
  page.on("pageerror", (err) => console.error(err.message));
  await page.goto(`http://localhost:${server.httpServer.address().port}/scripts/logo/index.html`);
  await page.waitForSelector("html[data-ready=true]", { state: "attached" });
  const png = (await page.screenshot({ omitBackground: true })).toString("base64");
  const webp = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return canvas.toDataURL("image/webp", 0.92).split(",")[1];
  }, png);
  writeFileSync("public/assets/logo.webp", Buffer.from(webp, "base64"));
  console.log("Saved public/assets/logo.webp");
} finally {
  await browser.close();
  await server.close();
}
