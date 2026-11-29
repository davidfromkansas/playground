"use client";
import { MessageCircleHeart } from "lucide-react";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { matches, rank, search, statusOf } from "./crm";
import { ContactRow } from "./contact-row";
import type { Filter } from "./types";
import type { useCrm } from "./use-crm";

const emptyCopy: Record<Filter, string> = {
  reply: "Nobody is waiting on a reply.",
  followUp: "You're caught up with everyone.",
  all: "No conversations match.",
};

type Props = {
  crm: ReturnType<typeof useCrm>;
  filter: Filter;
  query: string;
  onOpen: (id: string) => void;
};

export function ContactList({ crm, filter, query, onOpen }: Props) {
  const { now, contacts, records, settings } = crm;
  if (now === null) return null;
  const rows = contacts
    .map((c) => [c, statusOf(c, records[c.id], settings, now)] as const)
    .sort((a, b) => rank([a[0], a[1]], [b[0], b[1]]));
  const visible = new Set(
    rows
      .filter(([c, st]) => matches(filter, st) && search(c, records[c.id], query))
      .map(([c]) => c.id),
  );

  return (
    <div data-thumbnail className="mt-4">
      <div
        className={
          visible.size
            ? "overflow-hidden rounded-xl border border-border bg-card"
            : "hidden"
        }
      >
      <ul className="-mb-px">
        {rows.map(([c, st]) => (
          <ContactRow
            key={c.id}
            contact={c}
            record={records[c.id]}
            status={st}
            now={now}
            shown={visible.has(c.id)}
            onOpen={() => onOpen(c.id)}
          />
        ))}
      </ul>
      </div>
      {visible.size === 0 && (
        <Empty className="mt-4 border border-dashed border-border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <MessageCircleHeart />
            </EmptyMedia>
            <EmptyTitle>All clear</EmptyTitle>
            <EmptyDescription>{query ? emptyCopy.all : emptyCopy[filter]}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
    </div>
  );
}
