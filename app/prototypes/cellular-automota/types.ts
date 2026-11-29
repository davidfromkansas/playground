export type Settings = {
  speed: number;
  cellSize: number;
  density: number;
  reseed: boolean;
  /** Indices into flowerNames of the species allowed to grow. */
  flowers: number[];
};
export type Stats = { generation: number; population: number };
