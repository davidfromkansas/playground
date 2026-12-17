import { duration, eras, keys } from "./data";

export function sample(day: number) {
  const index = keys.findIndex(([at]) => at > day);
  const b = index < 0 ? keys.length - 1 : index;
  const a = keys[b - 1];
  const t = (day - a[0]) / (keys[b][0] - a[0]);
  const blend = t * t * (3 - 2 * t);
  const [, temperature, first, second, third, distance] = a.map(
    (value, i) => value + (keys[b][i] - value) * blend,
  );
  const phase = (day / duration) * Math.PI * 2;
  return {
    era: eras.findLastIndex((era) => day >= era.start),
    temperature,
    distance,
    phase,
    // Positions in the rotating planet frame, before the shared orbit.
    suns: [
      [
        -2.8 + Math.sin(phase * 2) * 0.55 - first * 0.28,
        1.25 + first * 0.06 + Math.cos(phase) * 0.65,
        -first,
      ],
      [
        0.8 + Math.sin(phase * 3) * 1.35,
        2.05 + second * 0.19 + Math.sin(phase) * 0.36,
        -second,
      ],
      [
        2.5 + third * 0.31 + Math.cos(phase * 2) * 0.7,
        0.7 + Math.sin(phase * 2) + third * 0.04,
        -third,
      ],
    ],
  };
}
