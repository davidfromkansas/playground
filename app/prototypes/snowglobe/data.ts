import type { Scene } from "./types";

/** Sample rooms, each generated from one photo with `/splat`. */
export const scenes: Scene[] = [
  { id: "kitchen", label: "Kitchen" },
  { id: "living", label: "Living room" },
  { id: "bedroom", label: "Bedroom" },
  { id: "dining", label: "Dining" },
  { id: "lab", label: "Lab" },
];

export const storageKey = "playground:snowglobe:v1";

export const isSceneId = (v: unknown): v is string =>
  typeof v === "string" && scenes.some((s) => s.id === v);

export const sceneUrl = (id: string) => `/snowglobe/${id}/index.html`;

export const installSteps = [
  {
    agent: "Claude Code",
    code: "/plugin marketplace add davidfromkansas/playground\n/plugin install snowglobe@playground",
  },
  {
    agent: "Codex",
    code: "codex plugin marketplace add davidfromkansas/playground",
  },
  {
    agent: "Antigravity and others",
    code: "npx skills@latest add davidfromkansas/playground --skill splat -g",
  },
];
