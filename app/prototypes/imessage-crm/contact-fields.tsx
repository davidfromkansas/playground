"use client";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { cadences, circles } from "./data";
import type { Circle, CrmRecord } from "./types";

type Props = {
  record: CrmRecord;
  defaultDays: number;
  change: (patch: Partial<CrmRecord>) => void;
};

export function ContactFields({ record, defaultDays, change }: Props) {
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor="crm-circle">Circle</Label>
          <NativeSelect
            id="crm-circle"
            className="h-11"
            value={record.circle}
            onChange={(e) => change({ circle: e.target.value as Circle })}
          >
            {circles.map((c) => (
              <NativeSelectOption key={c} value={c}>
                {c}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="crm-cadence">Check in</Label>
          <NativeSelect
            id="crm-cadence"
            className="h-11"
            value={record.cadence === null ? "default" : String(record.cadence)}
            onChange={(e) =>
              change({
                cadence: e.target.value === "default" ? null : Number(e.target.value),
              })
            }
          >
            <NativeSelectOption value="default">
              Default ({defaultDays}d)
            </NativeSelectOption>
            {cadences.map((c) => (
              <NativeSelectOption key={c.days} value={String(c.days)}>
                {c.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="crm-notes">Notes</Label>
        <Textarea
          id="crm-notes"
          rows={4}
          value={record.notes}
          placeholder="Kids' names, what they're working on, last coffee spot…"
          onChange={(e) => change({ notes: e.target.value })}
        />
      </div>
    </div>
  );
}
