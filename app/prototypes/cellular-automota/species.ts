import type { Species, Voxel } from "./types";

/** Half-width of a plant footprint in voxels. A cell is 12 voxels wide. */
export const REACH = 5;
type Put = (x: number, y: number, z: number, c: number) => void;

/** Builds a plant model in plant-local voxel units, rounding and de-duplicating. */
function build(make: (put: Put) => void) {
  const cells = new Map<string, Voxel>();
  make((x, y, z, c) => {
    const [rx, ry, rz] = [Math.round(x), Math.round(y), Math.round(z)];
    if (Math.abs(rx) > REACH || Math.abs(rz) > REACH || ry < 0) return;
    cells.set(rx + "," + ry + "," + rz, [rx, ry, rz, c]);
  });
  return [...cells.values()].sort((a, b) => a[1] - b[1]);
}
/** Stable pseudo-random value in 0..1 per position, so models look organic but never change. */
const noise = (x: number, y: number, z: number) =>
  (Math.abs((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) % 1000) / 1000;
const pick = (x: number, y: number, z: number, list: readonly number[]) =>
  list[Math.floor(noise(x, y, z) * list.length)];
/** Calls fn for every column inside radius r, with distance and angle. */
function disc(
  r: number,
  fn: (x: number, z: number, d: number, a: number) => void,
) {
  const n = Math.ceil(r);
  for (let x = -n; x <= n; x++)
    for (let z = -n; z <= n; z++) {
      const d = Math.hypot(x, z);
      if (d <= r) fn(x, z, d, Math.atan2(z, x));
    }
}
/** Straight voxel line between two points. */
function line(
  put: Put,
  a: number[],
  b: number[],
  c: number | ((t: number) => number),
) {
  const steps = Math.max(
    1,
    Math.ceil(Math.max(...a.map((v, i) => Math.abs(b[i] - v)))),
  );
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    put(
      a[0] + (b[0] - a[0]) * t,
      a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t,
      typeof c === "number" ? c : c(t),
    );
  }
}

const STEM = [0x3a8a2c, 0x347f27];
const LEAF = [0x4fa53a, 0x5cb845, 0x469a33];
/** A slightly bent stem with tapered leaves. */
function stem(
  put: Put,
  h: number,
  leaves: [angle: number, y: number, len: number][] = [
    [0.3, 2, 4],
    [3.6, 4, 4],
  ],
) {
  for (let y = 0; y < h; y++) {
    const bend = Math.sin((y / h) * 2.2) * 0.6;
    put(bend, y, 0, pick(0, y, 0, STEM));
  }
  for (const [ang, y0, len] of leaves) {
    const [dx, dz] = [Math.cos(ang), Math.sin(ang)];
    for (let t = 0; t <= len; t += 0.5) {
      const w = Math.sin((Math.PI * t) / len) * 1.1;
      const y = y0 + t * 0.7 - t * t * 0.06;
      for (let s = -w; s <= w; s += 0.5)
        put(
          dx * t - dz * s,
          y,
          dz * t + dx * s,
          pick(Math.round(t * 2), Math.round(y), Math.round(s * 2), LEAF),
        );
    }
  }
}

export const species: Species[] = [
  {
    name: "Sunflower",
    voxels: build((put) => {
      stem(put, 10, [
        [0.4, 3, 4.5],
        [3.5, 5, 4.5],
      ]);
      const petals = [0xffc61a, 0xffd43b, 0xf5b000, 0xffdf5e];
      disc(5.4, (x, z, d, a) => {
        if (d < 2.4) put(x, 10, z, (x + z) % 2 ? 0x5a3416 : 0x6e4420);
        else if (d < 3.1) put(x, 10, z, 0x3f2410);
        else if (Math.cos(a * 14) > -0.35 || d < 4)
          put(x, 10, z, pick(x, 10, z, petals));
        if (d >= 3.1 && d < 4.6 && Math.cos(a * 14 + Math.PI) > 0.2)
          put(x, 9, z, 0xe8a800);
      });
      disc(1.6, (x, z) => put(x, 11, z, (x * 3 + z) % 2 ? 0x4a2a12 : 0x5e3a1a));
    }),
  },
  {
    name: "Tulip",
    voxels: build((put) => {
      stem(put, 8, [
        [0.2, 0, 5],
        [3.4, 1, 5.5],
      ]);
      const profile = [2, 2.7, 3.1, 3.3, 3.2, 3, 2.7];
      profile.forEach((r, i) => {
        const y = 8 + i;
        disc(r, (x, z, d, a) => {
          const top = i === profile.length - 1;
          if (i === 0) return put(x, y, z, 0xb3125e);
          if (d < r - 1.1) return i === 1 && put(x, y, z, 0xffd84a);
          if (top && Math.cos(a * 3) < 0.2) return;
          put(
            x,
            y,
            z,
            pick(x, y, z, i > 3 ? [0xff4fa3, 0xff63ad] : [0xe0287f, 0xd41f76]),
          );
        });
      });
      for (let k = 0; k < 3; k++) {
        const a = (k * Math.PI * 2) / 3;
        put(Math.cos(a) * 2.2, 15, Math.sin(a) * 2.2, 0xff86c0);
      }
    }),
  },
  {
    name: "Rose",
    voxels: build((put) => {
      stem(put, 8, [
        [0.6, 3, 4],
        [3.8, 5, 4],
      ]);
      disc(
        3.2,
        (x, z, d, a) =>
          Math.cos(a * 5) > 0.3 && d > 1.5 && put(x, 8, z, 0x2f7a2a),
      );
      const reds = [0xc8102e, 0xd61a3a, 0xa80a24];
      const layers = [4.6, 4.3, 3.7, 3, 2.2, 1.2];
      layers.forEach((r, i) => {
        const y = 9 + i;
        disc(r, (x, z, d, a) => {
          if (i < 3 && d < r - 1.4) return;
          // Spiral bands read as rolled petals.
          const band = (a / (Math.PI * 2) + d * 0.45 + i * 0.13) % 1;
          put(
            x,
            y,
            z,
            band < 0.22
              ? 0x7a0618
              : band < 0.5
                ? 0xff3355
                : pick(x, y, z, reds),
          );
        });
      });
    }),
  },
  {
    name: "Forget-me-not",
    voxels: build((put) => {
      const blues = [0x4aa8ff, 0x6bbaff, 0x3b8fea];
      const heads: [number, number, number][] = [
        [-2.5, -2, 8],
        [2, -1, 10],
        [-1, 2.5, 7],
        [3, 3, 6],
        [0, -4, 6],
        [-4, 1, 5],
      ];
      stem(put, 2, [
        [0.8, 0, 4],
        [2.5, 0, 4],
        [4.4, 0, 4],
      ]);
      for (const [hx, hz, h] of heads) {
        line(put, [0, 1, 0], [hx, h, hz], (t) => (t < 0.5 ? STEM[0] : STEM[1]));
        put(hx, h, hz, 0xffe14d);
        for (let k = 0; k < 5; k++) {
          const a = (k * Math.PI * 2) / 5 + hx;
          for (const r of [1, 1.8])
            put(
              hx + Math.cos(a) * r,
              h,
              hz + Math.sin(a) * r,
              pick(k, h, Math.round(r), blues),
            );
        }
      }
    }),
  },
  {
    name: "Lavender",
    voxels: build((put) => {
      disc(2.5, (x, z) => put(x, 0, z, pick(x, 0, z, [0x6f9a5a, 0x7da868])));
      const purples = [0x9b5de5, 0xb57cf0, 0x8447d6, 0xc499f5];
      const spikes: [number, number, number][] = [
        [-2, -1, 8],
        [1, -3, 10],
        [3, 1, 7],
        [0, 3, 9],
        [-3, 3, 6],
        [-1, -4, 7],
        [2, -1, 11],
      ];
      for (const [x, z, h] of spikes) {
        line(put, [x * 0.3, 1, z * 0.3], [x, h, z], 0x5f8a4a);
        for (let y = h; y < h + 6; y++) {
          put(x, y, z, pick(x, y, z, purples));
          if ((y - h) % 2 === 0 && y < h + 5)
            for (const [dx, dz] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ])
              put(x + dx, y, z + dz, pick(x + dx, y, z + dz, purples));
        }
      }
    }),
  },
  {
    name: "Daisy",
    voxels: build((put) => {
      stem(put, 8, [
        [0.3, 1, 4],
        [3.3, 3, 4],
      ]);
      const whites = [0xffffff, 0xf6f3ec, 0xfdfbff];
      disc(5.3, (x, z, d, a) => {
        if (d < 1.8) put(x, 8, z, 0xf2a900);
        else if (Math.cos(a * 16) > -0.1 && d > 1.8)
          put(x, 8 + (d > 4.5 ? -1 : 0), z, pick(x, 8, z, whites));
      });
      disc(1.5, (x, z) => put(x, 9, z, (x + z) % 2 ? 0xffc21a : 0xffd54a));
    }),
  },
  {
    name: "Poppy",
    voxels: build((put) => {
      stem(put, 9, [
        [0.5, 1, 4],
        [3.6, 2, 4],
      ]);
      const reds = [0xff4a1c, 0xf23a10, 0xff6a2e];
      [3, 3.9, 4.6, 5].forEach((r, i) => {
        const y = 9 + i;
        disc(r, (x, z, d, a) => {
          if (i > 0 && d < r - 1.2) return;
          if (i === 3 && Math.cos(a * 4) < 0) return;
          put(x, y, z, i === 0 && d < 1.8 ? 0x1d1a24 : pick(x, y, z, reds));
        });
      });
      disc(1.5, (x, z, d) => put(x, 10, z, d < 0.8 ? 0x3d5a2a : 0x1d1a24));
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4;
        put(Math.cos(a) * 1.8, 11, Math.sin(a) * 1.8, 0x2b2733);
      }
    }),
  },
  {
    name: "Lily",
    voxels: build((put) => {
      stem(put, 8, [
        [0.2, 0, 5],
        [3.2, 2, 5],
      ]);
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3 + 0.3;
        const [dx, dz] = [Math.cos(a), Math.sin(a)];
        for (let r = 0.5; r <= 5.2; r += 0.5) {
          const y = 8 + (r / 5) ** 2 * 3.5;
          const w = Math.sin((Math.PI * r) / 5.6) * 1.2;
          for (let s = -w; s <= w; s += 0.5) {
            const edge = Math.abs(s) > w - 0.6;
            put(
              dx * r - dz * s,
              y,
              dz * r + dx * s,
              edge ? 0xfff0f7 : r < 2.5 ? 0xe0457b : 0xff9cc9,
            );
          }
        }
      }
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        line(
          put,
          [0, 8, 0],
          [Math.cos(a) * 1.8, 12, Math.sin(a) * 1.8],
          0xd9f0b0,
        );
        put(Math.cos(a) * 2, 13, Math.sin(a) * 2, 0xff8a1c);
      }
    }),
  },
  {
    name: "Hydrangea",
    voxels: build((put) => {
      stem(put, 5, [
        [0.7, 1, 5],
        [2.8, 1, 5],
        [4.9, 2, 4.5],
      ]);
      const tones = [0x7b8cff, 0x9aa6ff, 0x6a7bf0, 0xb3a0ff, 0xc6b8ff];
      for (let y = 4; y <= 13; y++)
        disc(5, (x, z) => {
          const d = Math.hypot(x, (y - 8.5) * 1.1, z);
          if (d > 5 || d < 3.8) return;
          if (noise(x, y, z) < 0.12) return;
          // Florets: each 2x2x2 block shares a tone so the ball looks clustered.
          const tone =
            tones[Math.floor(noise(x >> 1, y >> 1, z >> 1) * tones.length)];
          put(x, y, z, (x + y + z) % 3 === 0 ? 0xeee8ff : tone);
        });
    }),
  },
  {
    name: "Marigold",
    voxels: build((put) => {
      stem(put, 8, [
        [0.4, 1, 4],
        [3.4, 3, 4],
      ]);
      const golds = [0xff9800, 0xffb300, 0xf57c00];
      for (let y = 8; y <= 13; y++)
        disc(4.8, (x, z, d) => {
          const dome = Math.hypot(d, (y - 8) * 1.3);
          if (dome > 4.8 || (dome < 3.4 && y < 11)) return;
          if (noise(x, y, z) < 0.1) return;
          const ruffle = Math.floor(dome * 2 + noise(x, y, z) * 1.5) % 3;
          put(
            x,
            y,
            z,
            ruffle === 0
              ? 0xc65a00
              : ruffle === 1
                ? pick(x, y, z, golds)
                : 0xffc93c,
          );
        });
    }),
  },
];
export const maxVoxels = Math.max(...species.map((s) => s.voxels.length));
