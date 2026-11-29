export type Circle = "Work" | "Friends" | "Family" | "Other";

export type Text = { body: string; fromMe: boolean; at: number };

export type Contact = {
  id: string;
  name: string;
  handle: string;
  texts: Text[];
};

/** What the CRM adds on top of a conversation. Stored locally. */
export type CrmRecord = {
  circle: Circle;
  /** Days between check-ins; 0 means never remind. Null uses the default. */
  cadence: number | null;
  notes: string;
  doneAt: number | null;
  snoozedUntil: number | null;
};

export type Settings = { replyHours: number; checkInDays: number };

export type Stored = {
  settings: Settings;
  records: Record<string, CrmRecord>;
};

export type Status =
  | { kind: "reply"; since: number }
  | { kind: "followUp"; since: number }
  | { kind: "snoozed"; until: number }
  | { kind: "ok" };

export type Filter = "reply" | "followUp" | "all";
