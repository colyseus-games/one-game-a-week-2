import { device } from "./device.js";
import { inDiscord } from "./discord.js";
import { SIDES, pickInsets, type Insets } from "./layout.js";

/** What Discord's phone app covers of the game. All 0 outside of Discord. */
export const safeArea: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

if (inDiscord) {
  const probe = document.createElement("div");
  probe.style.cssText = `position: fixed; visibility: hidden; pointer-events: none; ${SIDES.map((side) => `padding-${side}: env(safe-area-inset-${side}, 0px)`).join("; ")}`;
  document.body.append(probe);

  const reported = (page: Window) => {
    const style = getComputedStyle(page.document.documentElement);
    return SIDES.map((side) => style.getPropertyValue(`--discord-safe-area-inset-${side}`));
  };
  const read = () => {
    const sources = [reported(window)];
    // Discord sets them on the page it opened, and the game is in a frame of that
    try { sources.push(reported(parent)); } catch { /* another origin */ }
    const padding = getComputedStyle(probe);
    const env = SIDES.map((side) => padding.getPropertyValue(`padding-${side}`));
    if (env.some((length) => parseFloat(length) > 0)) { sources.push(env); }
    Object.assign(safeArea, pickInsets(sources, device.touch ? { sideways: innerWidth > innerHeight } : null));
    for (const side of SIDES) { document.documentElement.style.setProperty(`--safe-${side}`, `${safeArea[side]}px`); }
  };
  read();
  addEventListener("resize", read);
  setInterval(read, 500); // they can change without an event
}
