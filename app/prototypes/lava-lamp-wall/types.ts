export type Settings = {
  speed: number;
  heat: number;
  blobs: number;
  interval: number;
};

/** One photo of the wall and what it did to the random number generator. */
export type Capture = {
  count: number;
  /** SHA-256 of the photo's pixels, hex. */
  frameHash: string;
  /** The new seed, hex. Shown shortened; never sent anywhere. */
  seed: string;
  /** How many bytes went into the mix (pixels + pointer timings + system bytes). */
  bytesMixed: number;
  at: number;
};

export type Frame = { pixels: Uint8Array<ArrayBuffer>; width: number; height: number };
