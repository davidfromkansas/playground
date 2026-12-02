import type { Capture } from "./google-samples";
import type { SceneData } from "./types";
import { lowMemory } from "./device";

/**
 * Keeps finished map data in the browser (IndexedDB) so a diorama opens
 * straight away the next time. Only open data is stored: elevation, map
 * features, land cover and bridge parts. Bump VERSION when their shape
 * changes, so old entries are ignored.
 */
const DB = "run-diorama";
const STORE = "scenes";
const VERSION = 4;
/** Map data changes slowly; refetch after a month. */
const MAX_AGE = 30 * 24 * 3600 * 1000;

let opening: Promise<IDBDatabase | null> | null = null;

function db() {
  opening ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

type Entry = { version: number; at: number; data: SceneData };

export async function readScene(key: string): Promise<SceneData | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(key);
      req.onsuccess = () => {
        const e = req.result as Entry | undefined;
        resolve(
          e && e.version === VERSION && Date.now() - e.at < MAX_AGE
            ? e.data
            : null,
        );
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeScene(key: string, data: SceneData) {
  const d = await db();
  if (!d) return;
  try {
    const entry: Entry = { version: VERSION, at: Date.now(), data };
    d.transaction(STORE, "readwrite").objectStore(STORE).put(entry, key);
  } catch (e) {
    // Full storage or an unclonable value: the diorama still works.
    console.warn("Run Diorama: couldn't cache this diorama:", e);
  }
}

export async function dropScene(key: string) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).delete(key);
  } catch {
    // Nothing to drop.
  }
}

/**
 * Google's scan measurements, kept only in memory for this visit (Google's
 * terms don't allow storing them), so switching back to a run skips the
 * sculpting step.
 */
const scans = new Map<string, { capture: Capture; credits: string }>();

export const scanKey = (lat: number, lng: number, size: number) =>
  `${lat.toFixed(6)},${lng.toFixed(6)},${Math.round(size)}`;

export function rememberScan(key: string, capture: Capture, credits: string) {
  scans.set(key, { capture, credits });
  // A handful of runs at most: each scan is a few tens of megabytes, so
  // phones keep only the last two.
  while (scans.size > (lowMemory ? 2 : 4)) scans.delete(scans.keys().next().value!);
}

export function recallScan(key: string) {
  return scans.get(key);
}

/**
 * The last run list and map key this browser received, so the page can
 * start building straight away while Strava is asked for the latest list.
 * Stays in this browser only, like the map data.
 */
const CONFIG_KEY = "config";

export async function readSaved<T>(): Promise<T | null> {
  const d = await db();
  if (!d) return null;
  return new Promise((resolve) => {
    try {
      const req = d.transaction(STORE).objectStore(STORE).get(CONFIG_KEY);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeSaved<T>(value: T) {
  const d = await db();
  if (!d) return;
  try {
    d.transaction(STORE, "readwrite").objectStore(STORE).put(value, CONFIG_KEY);
  } catch {
    // The page still works; it just waits for the list next time.
  }
}
