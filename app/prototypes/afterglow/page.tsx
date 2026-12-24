"use client";
import { useCallback, useEffect, useState } from "react";
import { Brain } from "./Brain";
import { Chat } from "./Chat";
import { Timeline } from "./Timeline";
import { sample } from "./data";
import type { Turn } from "./types";
import "./style.css";
export default function Afterglow() {
  const [turns, save] = useState<Turn[]>([sample]),
    [index, select] = useState(0),
    [time, seek] = useState(8100),
    [playing, play] = useState(false),
    [manual, pick] = useState(-1),
    [busy, lock] = useState(false);
  const turn = turns[index];
  const cue = turn.cues.filter((c) => c.at <= time).at(-1);
  const inspect = useCallback((id: number) => {
    play(false);
    pick(id);
  }, []);
  function jump(t: number) {
    inspect(-1);
    seek(t);
  }
  function open(i: number) {
    select(i);
    jump(turns[i].duration);
  }
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      seek((t) => Math.min(turn.duration, t + dt));
    }, 32);
    return () => clearInterval(timer);
  }, [playing, turn.duration]);
  useEffect(() => {
    if (time >= turn.duration) play(false);
  }, [time, turn.duration]);
  return (
    <main className="shell ag">
      <div className="mb-5 flex items-center gap-4 justify-between">
        <h1 className="text-3xl font-semibold tracking-tight">Afterglow</h1>
        <span className="text-muted-foreground text-xs font-mono">
          MRI ATLAS / 10 REGIONS
        </span>
      </div>
      <div className="ag-grid">
        <div className="rounded-2xl border overflow-hidden min-w-0 bg-card">
          <Brain
            region={manual >= 0 ? manual : (cue?.region ?? 2)}
            manual={manual >= 0}
            time={time - (cue?.at ?? 0)}
            onPick={inspect}
          />
          <Timeline
            {...{ turn, time, playing, play, jump, manual, busy, cue }}
          />
        </div>
        <Chat
          {...{ turns, index, open, busy, lock, time }}
          update={(next) => {
            save([...turns, next]);
            select(turns.length);
            jump(next.latency !== undefined ? 0 : next.duration);
            if (next.latency !== undefined) play(true);
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground mt-4 leading-relaxed">
        Regions are visual analogies. Sample and Codex replays use illustrative
        timing. API replays show received events and token probabilities.{" "}
        <a
          className="underline"
          href="https://www.hopkinsmedicine.org/health/conditions-and-diseases/anatomy-of-the-brain"
        >
          Anatomy guide
        </a>{" "}
        ·{" "}
        <a
          className="underline"
          href="https://cs221m.github.io/notebooks/behavioral-analysis"
        >
          Stanford CS 221M
        </a>
      </p>
    </main>
  );
}
