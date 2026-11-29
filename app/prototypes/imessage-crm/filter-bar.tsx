"use client";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { statusOf } from "./crm";
import type { Filter } from "./types";
import type { useCrm } from "./use-crm";

const tabs: { value: Filter; label: string }[] = [
  { value: "reply", label: "Reply" },
  { value: "followUp", label: "Check in" },
  { value: "all", label: "Everyone" },
];

type Props = {
  crm: ReturnType<typeof useCrm>;
  filter: Filter;
  setFilter: (f: Filter) => void;
  query: string;
  setQuery: (q: string) => void;
};

export function FilterBar({ crm, filter, setFilter, query, setQuery }: Props) {
  const { now, contacts, records, settings } = crm;
  const count = (f: Filter) =>
    f === "all"
      ? contacts.length
      : now === null
        ? 0
        : contacts.filter((c) => statusOf(c, records[c.id], settings, now).kind === f)
            .length;

  return (
    <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <ToggleGroup
        type="single"
        variant="outline"
        value={filter}
        onValueChange={(v) => v && setFilter(v as Filter)}
        className="w-full sm:w-auto"
      >
        {tabs.map((t) => (
          <ToggleGroupItem
            key={t.value}
            value={t.value}
            className="min-h-11 flex-1 gap-1.5 px-3 sm:flex-none"
          >
            {t.label}
            <span className="font-mono text-xs text-muted-foreground">
              {count(t.value)}
            </span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search names, notes, circles"
          aria-label="Search contacts"
          className="h-11 pl-9"
        />
      </div>
    </div>
  );
}
