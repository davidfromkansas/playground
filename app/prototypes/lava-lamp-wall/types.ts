export type Settings = {
  speed: number;
  heat: number;
  wax: number;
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

export type Sky = "clear" | "cloudy" | "fog" | "rain" | "snow" | "storm";

/** Current conditions at the office, as the scene needs them. */
export type Conditions = {
  /** Sun direction in compass terms, degrees. */
  sunAzimuth: number;
  sunElevation: number;
  /** 0..1 */
  cloud: number;
  sky: Sky;
  /** 0..1 strength of rain or snow. */
  precip: number;
  /** Visibility in metres. */
  visibility: number;
  windMph: number;
  /** Direction the wind blows from, compass degrees. */
  windFrom: number;
  temperatureF: number | null;
  label: string;
  /** Local wall-clock time at the office, e.g. "10:03 AM". */
  localTime: string;
  live: boolean;
};

/** Normalised response of /api/lava-lamp-wall/weather. */
export type Weather = {
  temperatureF: number;
  cloudCover: number;
  code: number;
  precipitationMm: number;
  snowfallCm: number;
  windMph: number;
  windFrom: number;
  visibilityM: number;
  fetchedAt: string;
};
