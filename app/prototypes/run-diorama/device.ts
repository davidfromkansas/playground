import type { Texture } from "three";

/**
 * Phones and small-memory devices. Mobile browsers close a tab that holds
 * too much image or GPU memory (iOS Safari is strictest), so these get
 * smaller maps, a smaller scan cache and lighter shadows. What you see at
 * phone size looks the same; only detail you couldn't see there is cut.
 */
export const lowMemory = (() => {
  if (typeof window === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const touch = matchMedia("(pointer: coarse)").matches;
  const small = Math.min(screen.width, screen.height) < 900;
  return (touch && small) || (mem !== undefined && mem <= 4);
})();

/** Frees a canvas's pixels once the GPU has its copy. */
export function freeAfterUpload(texture: Texture) {
  texture.onUpdate = () => {
    const c = texture.image as HTMLCanvasElement | OffscreenCanvas;
    // A 1×1 canvas keeps the texture valid; the big backing store goes.
    if (c && "width" in c) c.width = c.height = 1;
    texture.onUpdate = null;
  };
}
