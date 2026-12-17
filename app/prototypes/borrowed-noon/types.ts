import type { shots } from "./data";
export type Shot = (typeof shots)[number];
export type Playback = {
  time: number;
  playing: boolean;
  speed: number;
  reverse: boolean;
  shot: Shot;
};
