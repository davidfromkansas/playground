import type { Contact, CrmRecord, Filter, Settings, Status } from "./types";

const H = 3_600_000;
const D = 24 * H;

const closers = /\b(thanks?|thank you|thx|ty|ok(ay)?|kk?|lol|haha+|deal|cool|nice|sounds good|got it|will do|np)\b/;

/** Short sign-offs like "thanks!" or "😂 deal" end a conversation. */
export function isCloser(body: string) {
  const words = body.toLowerCase().replace(/[^a-z\s']/g, " ").trim();
  if (!words) return true;
  return words.split(/\s+/).length <= 4 && closers.test(words);
}

/** Older unanswered texts become check-ins rather than replies. */
export const replyWindowDays = 14;

export function lastText(c: Contact) {
  return c.texts[c.texts.length - 1];
}

/** Where a conversation stands: waiting on you, due a check-in, or fine. */
export function statusOf(
  c: Contact,
  r: CrmRecord,
  s: Settings,
  now: number,
): Status {
  if (r.snoozedUntil && r.snoozedUntil > now)
    return { kind: "snoozed", until: r.snoozedUntil };
  const last = lastText(c);
  const touched = Math.max(last.at, r.doneAt ?? 0);
  const age = now - last.at;
  if (
    !last.fromMe &&
    !isCloser(last.body) &&
    last.at > (r.doneAt ?? 0) &&
    age >= s.replyHours * H &&
    age < replyWindowDays * D
  )
    return { kind: "reply", since: last.at };
  const cadence = r.cadence ?? s.checkInDays;
  if (cadence > 0 && now - touched >= cadence * D)
    return { kind: "followUp", since: touched };
  return { kind: "ok" };
}

export function matches(f: Filter, st: Status) {
  if (f === "all") return true;
  return st.kind === f;
}

export function search(c: Contact, r: CrmRecord, q: string) {
  const t = q.trim().toLowerCase();
  if (!t) return true;
  return [c.name, c.handle, r.circle, r.notes].some((v) =>
    v.toLowerCase().includes(t),
  );
}

export function ago(at: number, now: number) {
  const h = Math.max(0, Math.round((now - at) / H));
  if (h < 1) return "now";
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  if (d < 14) return `${d}d`;
  if (d < 60) return `${Math.round(d / 7)}w`;
  return `${Math.round(d / 30)}mo`;
}

export function statusLabel(st: Status, now: number) {
  switch (st.kind) {
    case "reply":
      return `Waiting on you · ${ago(st.since, now)}`;
    case "followUp":
      return `Quiet for ${ago(st.since, now)}`;
    case "snoozed":
      return `Snoozed for ${ago(now, st.until)}`;
    default:
      return null;
  }
}

/** Contacts needing attention first, then most recent conversation. */
export function rank(a: [Contact, Status], b: [Contact, Status]) {
  const w = (s: Status) => (s.kind === "reply" ? 0 : s.kind === "followUp" ? 1 : 2);
  return w(a[1]) - w(b[1]) || lastText(b[0]).at - lastText(a[0]).at;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/** Opens the conversation in Messages on iPhone and Mac. */
export function messagesUrl(handle: string) {
  const h = handle.includes("@") ? handle : handle.replace(/[^\d+]/g, "");
  return `sms:${h}`;
}
