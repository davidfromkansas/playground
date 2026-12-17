import type { sample } from "./orbit";

export function createScore() {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  const voices = [55, 82.41, 110, 164.81, 220, 329.63].map((frequency, i) => {
    const tone = context.createOscillator();
    const pan = context.createStereoPanner();
    const gain = context.createGain();
    tone.type = i < 3 ? "sine" : "triangle";
    tone.frequency.value = frequency;
    tone.connect(gain).connect(pan).connect(master);
    tone.start();
    return { tone, pan, gain };
  });
  return {
    start: () => context.resume(),
    stop: () => context.close(),
    play(s: ReturnType<typeof sample>, stereo: number[], playing: boolean) {
      const now = context.currentTime;
      master.gain.setTargetAtTime(playing ? 0.09 : 0, now, 0.14);
      voices.forEach(({ tone, pan, gain }, i) => {
        const swell = Math.sin(s.phase * (i + 2) + i) ** 4;
        gain.gain.setTargetAtTime(
          (0.12 + swell * 0.45) *
            (i < 3 ? 1 : 0.2 + s.heat * 0.5) *
            (1 - s.eclipse * 0.9),
          now,
          0.18,
        );
        tone.detune.setTargetAtTime(
          -s.ice * 100 + s.heat * (i % 2 ? 100 : 0) + s.tide * 12 * Math.sin(i),
          now,
          0.19,
        );
        pan.pan.setTargetAtTime(stereo[i % 3], now, 0.12);
      });
    },
  };
}
