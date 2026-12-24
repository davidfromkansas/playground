export type Cue = { at: number; region: number; label: string };
export type Turn = {
  question: string;
  cues: Cue[];
  chunks: { at: number; text: string; prob?: number }[];
  duration: number;
  latency?: number;
  sample?: boolean;
  error?: string;
  parent?: number;
  variant?: number;
};
