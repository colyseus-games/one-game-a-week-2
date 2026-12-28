/** Whether fingers play the game: a guess at first, then whatever was used last, as some laptops have both. */
export const device = { touch: matchMedia("(hover: none) and (pointer: coarse)").matches };

for (const type of ["pointerdown", "pointermove"] as const) {
  addEventListener(type, (e) => { device.touch = e.pointerType === "touch"; }, { capture: true });
}
