/** Same test MuJoCo Studio's web client uses to call a device memory-constrained: touch-first and small. */
export function isPhone(w: Window): boolean {
  const coarse = w.matchMedia("(pointer: coarse)").matches || !w.matchMedia("(hover: hover)").matches;
  const minDim = Math.min(w.screen?.width || w.innerWidth || 0, w.screen?.height || w.innerHeight || 0);
  return coarse && minDim > 0 && minDim < 768;
}
