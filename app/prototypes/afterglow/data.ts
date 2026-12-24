import type { Turn } from "./types";
export const regions = [
  ["Frontal lobe", "Language and movement", "Express"],
  ["Parietal lobe", "Spatial and sensory integration", "Relate"],
  ["Temporal lobe", "Hearing and language", "Interpret"],
  ["Occipital lobe", "Visual processing", "Visualize"],
  ["Cerebellum", "Coordination and timing", "Sequence"],
  ["Brain stem", "Breathing and arousal", "Monitor"],
  ["Hippocampus", "Memory formation", "Recall"],
  ["Amygdala", "Emotional significance", "Assess tone"],
  ["Prefrontal cortex", "Planning and decisions", "Plan"],
  ["Corpus callosum", "Communication between hemispheres", "Connect"],
];
export const deep = [6, 7, 9];
export const sample: Turn = {
  sample: true,
  question: "Why can a song take me back to a specific moment?",
  duration: 12000,
  cues: [
    { at: 0, region: 2, label: "Interpret the question" },
    { at: 1800, region: 6, label: "Recall a memory" },
    { at: 3700, region: 7, label: "Connect emotion" },
    { at: 5400, region: 2, label: "Recognize a melody" },
    { at: 8800, region: 8, label: "Connect the ideas" },
    { at: 10400, region: 0, label: "Explain the link" },
  ],
  chunks:
    "A song can act like a key to a memory. When you first heard it, your brain linked the sound with other details, like where you were and how you felt.\n\nHearing a few notes again can bring those details back together. That’s why a chorus can suddenly put you in the passenger seat of a car you haven’t ridden in for years."
      .split(/(?<=\s)/)
      .map((text, i) => ({ text, at: 2400 + i * 138 })),
};
