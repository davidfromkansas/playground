"use client";
import { useRef, useState } from "react";
import { Clapperboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ClayGlobe } from "./clay-globe";
import type { DioramaScene } from "./diorama-scene";
import type { CityGroup } from "./reel";
import { sceneFor } from "./scene-data";
import { defaults } from "./data";
import type { Run } from "./types";

/**
 * The demo video (David, Dec 1): opens with a New York run, then back to
 * the globe, over to Amsterdam, San Francisco and finally Kyoto, each with
 * its opening shot and a slow push in on the details. It drives the real
 * page and films this tab, pausing the recording while each diorama loads,
 * then saves an MP4. Shown only with ?demo in the address.
 */

/** Where each stop is, and the run there that shows it off best. */
const STOPS = [
  { name: "New York", lat: 40.74, lng: -73.98, run: "11623291129" },
  { name: "Amsterdam", lat: 52.37, lng: 4.9, run: "9927290051" },
  { name: "San Francisco", lat: 37.77, lng: -122.43, run: "8736953595" },
  { name: "Kyoto", lat: 35.01, lng: 135.77, run: "16538310846" },
];

/** Seconds of each part of a stop: drone chase, pull back, push in on details. */
const SHOTS = [
  { chase: 3.6, pull: 1.1, detail: 1.6, depth: 2.4, turn: 14 },
  { chase: 2.4, pull: 0.9, detail: 1.0, depth: 2.2, turn: -10 },
  { chase: 2.4, pull: 0.9, detail: 1.0, depth: 2.2, turn: 10 },
  { chase: 3.8, pull: 1.3, detail: 2.4, depth: 2.6, turn: 18 },
];

export type DemoApi = {
  cities: CityGroup[];
  globe: ClayGlobe | null;
  open: (city: CityGroup, run: Run) => void;
  closeAll: () => void;
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function nearest(cities: CityGroup[], lat: number, lng: number) {
  let best: CityGroup | null = null,
    far = Infinity;
  for (const c of cities) {
    const d = Math.hypot(
      c.lat - lat,
      (c.lng - lng) * Math.cos((lat * Math.PI) / 180),
    );
    if (d < far) {
      far = d;
      best = c;
    }
  }
  // About 60 km.
  return far < 0.55 ? best : null;
}

/**
 * The run to film in a place: the favourite if it's near the front of the
 * gallery (so turning to it is quick), else the newest.
 */
function pickRun(city: CityGroup, id: string) {
  const i = city.runs.findIndex((r) => r.id === id);
  return city.runs[i >= 0 && i <= 4 ? i : 0];
}

/** In a place's gallery: turns the ring to the run, then picks its card. */
async function chooseCard(run: Run, pointer: Pointer) {
  await wait(350);
  const cards = [...document.querySelectorAll<HTMLElement>("[data-run]")];
  const i = cards.findIndex((c) => c.dataset.run === run.id);
  for (let n = 0; n < i; n++) {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }));
    await wait(90);
  }
  await wait(i > 0 ? 520 : 150);
  const card = cards[Math.max(0, i)];
  if (!card) return;
  await pointer.toEl(card, 380);
  pointer.tap();
  await wait(120);
  card.click();
}

/** A pretend mouse pointer, so the video shows where each click lands. */
class Pointer {
  el: HTMLDivElement;
  x = innerWidth * 0.6;
  y = innerHeight * 0.7;
  constructor() {
    this.el = document.createElement("div");
    this.el.setAttribute("aria-hidden", "true");
    this.el.style.cssText =
      "position:fixed;left:0;top:0;z-index:300;pointer-events:none;width:26px;height:26px;transition:opacity .2s";
    this.el.innerHTML = `<svg width="26" height="26" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M4 2l15 9.5-6.6 1.4 3.9 7.2-2.7 1.4-3.9-7.2L4 19z" fill="#fff" stroke="#1d1d1f" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
    document.body.append(this.el);
    this.place();
  }
  private place() {
    this.el.style.transform = `translate(${this.x - 4}px,${this.y - 2}px)`;
  }
  /** Glides to a point over `ms`. */
  async to(x: number, y: number, ms: number) {
    const x0 = this.x,
      y0 = this.y,
      t0 = performance.now();
    await new Promise<void>((done) => {
      const step = () => {
        const now = performance.now();
        const k = Math.min(1, (now - t0) / ms);
        const e = 1 - (1 - k) ** 3;
        this.x = x0 + (x - x0) * e;
        this.y = y0 + (y - y0) * e;
        this.place();
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
  }
  async toEl(el: Element, ms: number) {
    const r = el.getBoundingClientRect();
    await this.to(r.left + r.width / 2, r.top + r.height / 2, ms);
  }
  /** A soft ring where the click lands. */
  tap() {
    const ring = document.createElement("div");
    ring.style.cssText = `position:fixed;left:${this.x - 18}px;top:${this.y - 18}px;width:36px;height:36px;border-radius:50%;border:3px solid #fc4c02;z-index:299;pointer-events:none`;
    document.body.append(ring);
    ring
      .animate(
        [
          { transform: "scale(.4)", opacity: 1 },
          { transform: "scale(1.4)", opacity: 0 },
        ],
        { duration: 450, easing: "ease-out" },
      )
      .finished.then(() => ring.remove());
  }
  show(on: boolean) {
    this.el.style.opacity = on ? "1" : "0";
  }
  remove() {
    this.el.remove();
  }
}

/** Films this tab; pauses while a diorama loads. */
class Recorder {
  private chunks: Blob[] = [];
  private rec: MediaRecorder | null;
  private stream: MediaStream | null;
  private since = 0;
  /** Seconds recorded so far. */
  total = 0;
  readonly type: string;

  private constructor(stream: MediaStream | null) {
    this.stream = stream;
    const types = [
      "video/mp4;codecs=avc1.640028",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm",
    ];
    this.type = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? "";
    this.rec =
      stream &&
      new MediaRecorder(stream, {
        mimeType: this.type || undefined,
        videoBitsPerSecond: 16_000_000,
      });
    if (this.rec)
      this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
  }

  /** ?demo=dry plays the tour without filming, for testing. */
  static dry() {
    return new Recorder(null);
  }

  private get state() {
    return this.rec?.state ?? this.fake;
  }
  private _fake: RecordingState = "inactive";
  private get fake() {
    return this._fake;
  }
  /** Mirrored on window for scripted, frame-by-frame filming. */
  private set fake(v: RecordingState) {
    this._fake = v;
    (window as unknown as { __demoRec?: string }).__demoRec = v;
  }

  static async create() {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: 60,
        width: { ideal: 3840 },
        height: { ideal: 2160 },
        // Chrome: leave the real mouse pointer out.
        cursor: "never",
      },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: "include",
    } as DisplayMediaStreamOptions);
    return new Recorder(stream);
  }

  start() {
    this.rec?.start(250);
    this.rec?.pause();
    this.fake = "paused";
  }
  resume() {
    if (this.state !== "paused") return;
    this.rec?.resume();
    this.fake = "recording";
    this.since = performance.now();
  }
  pause() {
    if (this.state !== "recording") return;
    this.rec?.pause();
    this.fake = "paused";
    this.total += (performance.now() - this.since) / 1000;
  }
  async finish() {
    this.pause();
    this.fake = "inactive";
    const rec = this.rec;
    if (!rec) return null;
    const stopped = new Promise((r) => (rec.onstop = r));
    rec.stop();
    await stopped;
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    return new Blob(this.chunks, { type: this.type.split(";")[0] });
  }
  cancel() {
    if (this.rec && this.rec.state !== "inactive") this.rec.stop();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
  }
}

/** Resolves when the next diorama appears on screen, with its scene. */
function nextReveal() {
  return new Promise<DioramaScene>((done) => {
    const on = () => {
      window.removeEventListener("run-diorama:revealed", on);
      done((window as unknown as { __diorama: DioramaScene }).__diorama);
    };
    window.addEventListener("run-diorama:revealed", on);
  });
}

/** Plays one stop's diorama: opening shot, then a slow push in. */
function film(
  scene: DioramaScene,
  shot: (typeof SHOTS)[number],
  rec: Recorder,
) {
  scene.introTiming = { chase: shot.chase * 1000, pull: shot.pull * 1000 };
  rec.resume();
  return new Promise<void>((done) => {
    const detail = () => {
      const t0 = performance.now();
      const step = () => {
        const now = performance.now();
        const k = Math.min(1, (now - t0) / (shot.detail * 1000));
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        scene.detailShot(e, shot.depth, shot.turn * e);
        if (k < 1) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    };
    scene.onIntroEnd = detail;
  });
}

export function DemoButton({
  api,
  hidden,
}: {
  api: () => DemoApi;
  hidden: boolean;
}) {
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const busy = useRef(false);

  async function go() {
    if (busy.current) return;
    const { cities } = api();
    const stops = STOPS.map((s) => {
      const city = nearest(cities, s.lat, s.lng);
      return city && { ...s, city, run: pickRun(city, s.run) };
    });
    const missing = STOPS.filter((_, i) => !stops[i]).map((s) => s.name);
    if (missing.length) {
      setState(`No runs found in ${missing.join(", ")} yet.`);
      return;
    }
    let rec: Recorder;
    try {
      rec =
        new URLSearchParams(location.search).get("demo") === "dry"
          ? Recorder.dry()
          : await Recorder.create();
    } catch {
      setState("Recording needs permission to film this tab.");
      return;
    }
    busy.current = true;
    setState("busy");
    const pointer = new Pointer();
    pointer.show(false);
    rec.start();
    try {
      // Every diorama starts loading now, so the pauses are short.
      for (const s of stops)
        void sceneFor(s!.run, defaults.padding).full.catch(() => {});
      for (const [i, s] of stops.entries()) {
        const stop = s!;
        console.log(`Run Diorama: demo stop ${stop.name}, run ${stop.run.id}`);
        let revealed: Promise<DioramaScene>;
        if (i === 0) {
          revealed = nextReveal();
          api().open(stop.city, stop.run);
        } else {
          // Back to the globe, turn to the next place and pick it.
          const back = document.querySelector(
            '[aria-label="Back to the globe"]',
          );
          pointer.show(true);
          if (back) await pointer.toEl(back, 450);
          pointer.tap();
          await wait(120);
          const g = api().globe;
          g?.spinTo(stops[i - 1]!.city, 1);
          api().closeAll();
          await wait(60);
          await Promise.all([
            g?.spinTo(stop.city, 1000),
            pointer.to(innerWidth * 0.55, innerHeight * 0.45, 700),
          ]);
          const pin = g?.screenOf(stop.city);
          const canvas = g?.renderer.domElement;
          if (pin && canvas) {
            await pointer.to(pin.x, pin.y, 260);
            canvas.dispatchEvent(
              new PointerEvent("pointermove", {
                clientX: pin.x,
                clientY: pin.y,
              }),
            );
            await wait(220);
            pointer.tap();
          }
          revealed = nextReveal();
          if (!pin || !canvas) api().open(stop.city, stop.run);
          else {
            canvas.dispatchEvent(
              new MouseEvent("click", { clientX: pin.x, clientY: pin.y }),
            );
            if (stop.city.runs.length > 1) await chooseCard(stop.run, pointer);
          }
        }
        // The loading screen stays out of the video.
        await wait(30);
        rec.pause();
        pointer.show(false);
        const scene = await revealed;
        await film(scene, SHOTS[i], rec);
      }
      await wait(500);
      setState("Saving the video…");
      const blob = await rec.finish();
      console.log(`Run Diorama: demo filmed ${rec.total.toFixed(1)} s`);
      if (!blob) {
        setState(`Done (${rec.total.toFixed(1)} s, not filmed).`);
        return;
      }
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `run-diorama-demo.${rec.type.includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setState(`Saved (${rec.total.toFixed(1)} s).`);
    } catch (e) {
      console.warn("Run Diorama: demo failed:", e);
      rec.cancel();
      setState("The demo stopped early.");
    } finally {
      pointer.remove();
      busy.current = false;
    }
  }

  if (state === "busy" || hidden) return null;
  return (
    <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1">
      <Button className="min-h-11" onClick={go}>
        <Clapperboard /> Record demo video
      </Button>
      {state !== "idle" && (
        <p className="rounded bg-card/90 px-2 py-1 text-xs text-muted-foreground">
          {state}
        </p>
      )}
    </div>
  );
}
