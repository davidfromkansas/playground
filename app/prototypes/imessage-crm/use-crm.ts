"use client";
import { useEffect, useState } from "react";
import { defaults, demoContacts, demoRecords, isStored, storageKey } from "./data";
import type { Contact, CrmRecord, Settings, Stored } from "./types";

/** Owns demo conversations, CRM records and settings, saved per browser. */
export function useCrm() {
  const [now, setNow] = useState<number | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [stored, setStored] = useState<Stored>({
    settings: defaults,
    records: demoRecords(),
  });

  useEffect(() => {
    const t = Date.now();
    setNow(t);
    setContacts(demoContacts(t));
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (isStored(saved))
        setStored({ ...saved, records: { ...demoRecords(), ...saved.records } });
    } catch {
      /* Demo records still work with restricted storage. */
    }
  }, []);

  function save(next: Stored) {
    setStored(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      /* Changes remain in memory. */
    }
  }

  return {
    now,
    contacts,
    settings: stored.settings,
    records: stored.records,
    setSettings: (settings: Settings) => save({ ...stored, settings }),
    setRecord: (id: string, patch: Partial<CrmRecord>) =>
      save({
        ...stored,
        records: { ...stored.records, [id]: { ...stored.records[id], ...patch } },
      }),
    resetAll: () => save({ settings: defaults, records: demoRecords() }),
  };
}
