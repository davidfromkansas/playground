import type { Circle, Contact, CrmRecord, Settings, Stored } from "./types";

export const storageKey = "playground:imessage-crm:v1";
export const circles: Circle[] = ["Work", "Friends", "Family", "Other"];
export const cadences = [
  { days: 7, label: "Every week" },
  { days: 14, label: "Every 2 weeks" },
  { days: 30, label: "Every month" },
  { days: 90, label: "Every 3 months" },
  { days: 0, label: "Never" },
];
export const defaults: Settings = { replyHours: 12, checkInDays: 30 };
export const controls = [
  { key: "replyHours", label: "Remind me to reply after", unit: "h", min: 1, max: 48 },
  { key: "checkInDays", label: "Default check-in", unit: "d", min: 7, max: 90 },
] as const;

const H = 3_600_000;
type Seed = [string, string, Circle, number | null, [string, boolean, number][]];
// Each text: [body, fromMe, hours ago]. Newest last.
const seeds: Seed[] = [
  ["Maya Chen", "+1 (415) 555-0142", "Work", 14, [
    ["Loved the demo yesterday, can you send the deck?", false, 30],
    ["Yes! Sending tonight", true, 29],
    ["Also, would Thursday work to meet the team?", false, 20],
  ]],
  ["Jordan Ellis", "+1 (816) 555-0199", "Friends", null, [
    ["Bbq Saturday at mine, you in?", false, 50],
  ]],
  ["Mom", "+1 (913) 555-0107", "Family", 7, [
    ["Call me when you get a sec ❤️", false, 3],
  ]],
  ["Priya Raman", "priya.raman@icloud.com", "Work", 30, [
    ["Congrats on the launch!", false, 1100],
    ["Thank you!! Let's grab coffee soon", true, 1090],
  ]],
  ["Sam Okafor", "+1 (312) 555-0164", "Friends", 30, [
    ["Did you finish the book?", false, 1250],
    ["Halfway, no spoilers", true, 1240],
    ["😂 deal", false, 1239],
  ]],
  ["Leo Martins", "+1 (646) 555-0123", "Work", 14, [
    ["Here's the contract draft, take a look when you can", false, 75],
  ]],
  ["Grandpa Joe", "+1 (785) 555-0181", "Family", 14, [
    ["Happy birthday Joe!", true, 500],
    ["Thanks kiddo", false, 498],
  ]],
  ["Ava Nguyen", "ava.n@icloud.com", "Friends", 90, [
    ["Running the half in March?", true, 120],
    ["Signed up! Training plan incoming", false, 118],
    ["Let's do long runs together", true, 117],
  ]],
  ["Chris Patel", "+1 (206) 555-0175", "Work", 30, [
    ["Intro: meet Dana, she's hiring designers", true, 900],
    ["Thanks for the intro!", false, 880],
  ]],
  ["Nora Kim", "+1 (510) 555-0158", "Other", 0, [
    ["Your package was left at the front desk", false, 400],
    ["Thank you!", true, 399],
  ]],
  ["Ben Walsh", "+1 (720) 555-0133", "Friends", 14, [
    ["Fantasy draft is tonight", false, 6],
    ["I'll be there", true, 5],
  ]],
];

export function demoContacts(now: number): Contact[] {
  return seeds.map(([name, handle, , , texts], i) => ({
    id: `c${i}`,
    name,
    handle,
    texts: texts.map(([body, fromMe, ago]) => ({ body, fromMe, at: now - ago * H })),
  }));
}

export function demoRecords(): Record<string, CrmRecord> {
  return Object.fromEntries(
    seeds.map(([, , circle, cadence], i) => [
      `c${i}`,
      { circle, cadence, notes: "", doneAt: null, snoozedUntil: null },
    ]),
  );
}

const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const numOrNull = (v: unknown) => v === null || num(v);

export function isSettings(v: unknown): v is Settings {
  if (!v || typeof v !== "object") return false;
  const s = v as Settings;
  return controls.every(
    (c) => Number.isInteger(s[c.key]) && s[c.key] >= c.min && s[c.key] <= c.max,
  );
}

function isRecord(v: unknown): v is CrmRecord {
  if (!v || typeof v !== "object") return false;
  const r = v as CrmRecord;
  return (
    circles.includes(r.circle) &&
    numOrNull(r.cadence) &&
    typeof r.notes === "string" &&
    numOrNull(r.doneAt) &&
    numOrNull(r.snoozedUntil)
  );
}

export function isStored(v: unknown): v is Stored {
  if (!v || typeof v !== "object") return false;
  const s = v as Stored;
  return (
    isSettings(s.settings) &&
    !!s.records &&
    typeof s.records === "object" &&
    Object.values(s.records).every(isRecord)
  );
}
