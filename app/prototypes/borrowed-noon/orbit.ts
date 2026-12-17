import { duration, eras, keys } from "./data";

export function smooth(x: number) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

function interpolate(time: number) {
  const index = keys.findIndex(([at]) => at > time);
  const b = keys[index < 0 ? keys.length - 1 : index];
  const a = keys[index < 0 ? keys.length - 2 : index - 1];
  const blend = smooth((time - a[0]) / (b[0] - a[0]));
  return a.map((value, i) =>
    i === 5
      ? 1 + (value - 1) * Math.pow((b[i] - 1) / (value - 1), blend)
      : value + (b[i] - value) * blend,
  );
}

export function sample(time: number) {
  const [, temperature, first, second, third, distance] = interpolate(time);
  const phase = (time / duration) * Math.PI * 2;
  const pulse = (at: number, width: number) =>
    smooth(1 - Math.abs(time - at) / width);
  const alignment = pulse(55, 16);
  const eclipse = pulse(55, 3);
  const night = pulse(125, 34);
  const dawn = smooth((time - 254) / 12) * smooth((306 - time) / 13);
  const tide = pulse(351, 13);
  const sling = smooth((time - 223) / 30);
  const orbit = phase + 0.22 * Math.sin(phase * 2) + Math.PI * 2 * sling;
  const center = [
    3 * Math.cos(phase) + 5 * pulse(240, 22),
    0.45 * Math.sin(phase * 2),
    2 * Math.sin(phase) + 3 * Math.sin(sling * Math.PI * 2),
  ];
  const suns = [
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
  ].map(([x, y, z], i) => {
    const depth = -z;
    const elevation = (time - 275 - i * 2.2) * 0.039;
    const horizontal = x * (1 - dawn) + dawn * (i - 1) * depth * 0.44;
    const vertical = y * (1 - dawn) + dawn * (1 + depth * elevation);
    return [
      horizontal * (1 - alignment),
      vertical * (1 - alignment) +
        (1.009 + depth * 0.22) * alignment -
        depth * night * 0.62,
      z,
    ];
  });
  const radiation =
    (1 - eclipse * 0.97) *
    suns.reduce(
      (sum, v, i) => sum + [35, 19, 14][i] / Math.hypot(...v) ** 2,
      0,
    );
  // Thermal inertia is sampled from history, never integrated from the last frame.
  const history = interpolate((time + duration - 19) % duration)[1];
  const ice = smooth((18 - temperature * 0.35 - history * 0.65) / 72);
  const heat = smooth((temperature - 42) / 97);
  const life =
    smooth((history + 17) / 35) *
    (1 - smooth((history - 31) / 51)) *
    (1 - heat);
  return {
    time,
    era: eras.findLastIndex((e) => time >= e.start),
    phase,
    temperature,
    distance,
    orbit,
    center,
    suns,
    radiation,
    ice,
    heat,
    life,
    tide,
    eclipse,
    night,
  };
}
