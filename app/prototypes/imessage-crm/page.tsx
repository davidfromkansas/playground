"use client";
import { useState } from "react";
import { ContactList } from "./contact-list";
import { ContactSheet } from "./contact-sheet";
import { FilterBar } from "./filter-bar";
import { SettingsPanel } from "./settings-panel";
import { useCrm } from "./use-crm";
import type { Filter } from "./types";

export default function IMessageCrm() {
  const crm = useCrm();
  const [filter, setFilter] = useState<Filter>("reply");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const open = crm.contacts.find((c) => c.id === openId) ?? null;

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-12">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">iMessage CRM</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Who to text back, and who to check in with.
          </p>
        </div>
        <SettingsPanel crm={crm} />
      </header>
      <FilterBar
        crm={crm}
        filter={filter}
        setFilter={setFilter}
        query={query}
        setQuery={setQuery}
      />
      <ContactList crm={crm} filter={filter} query={query} onOpen={setOpenId} />
      <ContactSheet crm={crm} contact={open} onClose={() => setOpenId(null)} />
    </main>
  );
}
