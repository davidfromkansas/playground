/// <reference lib="webworker" />
import { ATLAS, FluidSim } from "./fluid-sim";
import { LAMPS } from "./data";

/**
 * Runs the wax physics off the main thread and sends back a fresh density
 * volume ~20 times a second. Messages:
 *   in:  init {seed, heat, wax, speed, reduced} · params {heat, wax, speed}
 *        stir {lamp, strength} · advance {seconds}
 *   out: volume {data: Uint8Array} (transferred)
 */
type In =
  | { type: "init"; seed: number; heat: number; wax: number; speed: number; reduced: boolean }
  | { type: "params"; heat: number; wax: number; speed: number }
  | { type: "stir"; lamp: number; strength: number }
  | { type: "advance"; seconds: number };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let sim: FluidSim | null = null;
let speed = 5;
let last = 0;
const acc = new Float32Array(ATLAS.size);
const DT = 1 / 40;

/** Simulated seconds per real second: 1 → slow as a real lamp, 10 → fast. */
const timeScale = () => 0.3 + speed * 0.35;

function post() {
  if (!sim) return;
  const data = new Uint8Array(ATLAS.size);
  sim.splat(data, acc);
  ctx.postMessage({ type: "volume", data }, [data.buffer]);
}

function run(seconds: number) {
  if (!sim) return;
  for (let t = 0; t < seconds; t += DT) sim.step(DT);
}

ctx.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  if (m.type === "init") {
    sim = new FluidSim(m.seed);
    sim.setParams({ heat: m.heat, wax: m.wax });
    speed = m.speed;
    // Lamps were switched on at different times, so each is at its own phase.
    for (let l = 0; l < LAMPS; l++) sim.warm(l, 6 + ((l * 7919) % 97) / 4);
    post();
    if (!m.reduced) {
      last = performance.now();
      setInterval(() => {
        const now = performance.now();
        const real = Math.min(0.25, (now - last) / 1000);
        last = now;
        run(real * timeScale());
        post();
      }, 50);
    }
  } else if (!sim) {
    return;
  } else if (m.type === "params") {
    sim.setParams({ heat: m.heat, wax: m.wax });
    speed = m.speed;
  } else if (m.type === "stir") {
    sim.stir(m.lamp, m.strength);
  } else if (m.type === "advance") {
    run(m.seconds * timeScale());
    post();
  }
};
