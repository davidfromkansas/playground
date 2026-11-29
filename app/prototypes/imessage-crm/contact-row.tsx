"use client";
import { ChevronRight } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { ago, initials, lastText, statusLabel } from "./crm";
import type { Contact, CrmRecord, Status } from "./types";

type Props = {
  contact: Contact;
  record: CrmRecord;
  status: Status;
  now: number;
  shown: boolean;
  onOpen: () => void;
};

export function ContactRow({ contact, record, status, now, shown, onOpen }: Props) {
  const last = lastText(contact);
  const label = statusLabel(status, now);
  return (
    <li
      inert={!shown}
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
        shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
      )}
    >
      <div className="min-h-0 overflow-hidden">
        <button
          type="button"
          onClick={onOpen}
          className="flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none"
        >
          <Avatar size="lg">
            <AvatarFallback>{initials(contact.name)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate font-medium">{contact.name}</span>
              <Badge variant="outline" className="hidden sm:inline-flex">
                {record.circle}
              </Badge>
              <span className="ml-auto shrink-0 font-mono text-xs text-muted-foreground">
                {ago(last.at, now)}
              </span>
            </div>
            <p className="truncate text-sm text-muted-foreground">
              {last.fromMe && "You: "}
              {last.body}
            </p>
            {label && (
              <p
                className={cn(
                  "mt-1 flex items-center gap-1.5 text-xs font-medium",
                  status.kind === "reply" ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {status.kind === "reply" && (
                  <span className="size-2 rounded-full bg-primary" aria-hidden />
                )}
                {label}
              </p>
            )}
          </div>
          <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </div>
    </li>
  );
}
