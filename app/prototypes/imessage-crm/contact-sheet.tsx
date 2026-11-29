"use client";
import posthog from "posthog-js";
import { AlarmClock, Check, MessageCircle } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { ago, initials, messagesUrl, statusLabel, statusOf } from "./crm";
import { ContactFields } from "./contact-fields";
import type { Contact } from "./types";
import type { useCrm } from "./use-crm";

const WEEK = 7 * 24 * 3_600_000;

type Props = {
  crm: ReturnType<typeof useCrm>;
  contact: Contact | null;
  onClose: () => void;
};

export function ContactSheet({ crm, contact, onClose }: Props) {
  const { now, records, settings, setRecord } = crm;
  const record = contact && records[contact.id];
  const status =
    contact && record && now !== null ? statusOf(contact, record, settings, now) : null;
  const label = status && now !== null ? statusLabel(status, now) : null;

  function act(kind: "done" | "snoozed") {
    if (!contact || now === null) return;
    setRecord(
      contact.id,
      kind === "done"
        ? { doneAt: Date.now(), snoozedUntil: null }
        : { snoozedUntil: now + WEEK },
    );
    posthog.capture(`imessage-crm_contact_${kind}`, { circle: record?.circle });
    onClose();
  }

  return (
    <Sheet open={!!contact} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        {contact && record && now !== null && (
          <>
            <SheetHeader className="flex-row items-center gap-3 border-b border-border pr-12">
              <Avatar size="lg">
                <AvatarFallback>{initials(contact.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <SheetTitle className="truncate">{contact.name}</SheetTitle>
                <SheetDescription className="truncate">{contact.handle}</SheetDescription>
              </div>
            </SheetHeader>
            <div className="flex flex-col gap-2 p-4">
              {label && (
                <Badge variant={status?.kind === "reply" ? "default" : "secondary"}>
                  {label}
                </Badge>
              )}
              {contact.texts.slice(-4).map((t, i) => (
                <Bubble
                  key={i}
                  align={t.fromMe ? "end" : "start"}
                  variant={t.fromMe ? "default" : "muted"}
                >
                  <BubbleContent>{t.body}</BubbleContent>
                  <span className="px-1 font-mono text-[10px] text-muted-foreground group-data-[align=end]/bubble:self-end">
                    {ago(t.at, now)}
                  </span>
                </Bubble>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 px-4">
              <Button asChild className="min-h-11" aria-label="Open in Messages">
                <a href={messagesUrl(contact.handle)}>
                  <MessageCircle />
                  <span className="hidden sm:inline">Text</span>
                </a>
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => act("done")}>
                <Check />
                Done
              </Button>
              <Button variant="outline" className="min-h-11" onClick={() => act("snoozed")}>
                <AlarmClock />
                <span className="hidden sm:inline">Snooze 1w</span>
                <span className="sm:hidden">1w</span>
              </Button>
            </div>
            <ContactFields
              record={record}
              defaultDays={settings.checkInDays}
              change={(patch) => setRecord(contact.id, patch)}
            />
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
