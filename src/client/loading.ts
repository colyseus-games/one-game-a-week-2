const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** What the cauldron is up to, from each share of the loading on. */
const LINES: [number, string][] = [[0, "Filling the swamp…"], [0.3, "Adding a pinch of doom…"], [0.6, "Stirring the wrong way…"], [0.85, "Is it meant to do that?"]];

/** The cauldron in index.html, which is drawn and animated there so it shows before any script has loaded. */
export function createLoading() {
  const box = document.getElementById("loading");
  const words = box.querySelector(".say");
  const say = (text: string) => { if (words.textContent !== text) { words.textContent = text; } };

  return {
    /** From 0 to 1. */
    progress(share: number) {
      box.style.setProperty("--p", String(share));
      say(LINES.findLast(([from]) => share >= from)[1]);
    },
    /** The pot swells and explodes. Resolves when the blast covers the screen, and opens up by itself after that. */
    async explode(onBoom: () => void) {
      say("Uh oh…");
      box.classList.add("boil");
      await wait(650);
      box.classList.add("boom");
      onBoom();
      await wait(380);
      box.classList.add("open");
      setTimeout(() => box.remove(), 800);
    },
    fail(text: string) {
      box.classList.add("failed");
      say(text);
    },
  };
}
