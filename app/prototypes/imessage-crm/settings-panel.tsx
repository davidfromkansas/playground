"use client";
import posthog from "posthog-js";
import { Dices, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Slider } from "@/components/ui/slider";
import { useIsMobile } from "@/hooks/use-mobile";
import { controls, defaults } from "./data";
import type { Settings } from "./types";
import type { useCrm } from "./use-crm";

const rand = (min: number, max: number) => min + Math.floor(Math.random() * (1 + max - min));

export function SettingsPanel({ crm }: { crm: ReturnType<typeof useCrm> }) {
  const { settings, setSettings } = crm;
  const mobile = useIsMobile();
  const fields = (
    <div className="flex flex-col gap-6 px-4 pb-6">
      {controls.map((c) => (
        <div key={c.key} className="flex flex-col gap-3">
          <div className="flex items-center justify-between text-sm">
            <Label htmlFor={`crm-${c.key}`}>{c.label}</Label>
            <output className="font-mono text-muted-foreground">
              {settings[c.key]}
              {c.unit}
            </output>
          </div>
          <Slider
            id={`crm-${c.key}`}
            className="py-3"
            min={c.min}
            max={c.max}
            value={[settings[c.key]]}
            onValueChange={([v]) => setSettings({ ...settings, [c.key]: v })}
          />
        </div>
      ))}
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="min-h-11 flex-1"
          onClick={() =>
            setSettings(
              Object.fromEntries(controls.map((c) => [c.key, rand(c.min, c.max)])) as Settings,
            )
          }
        >
          <Dices />
          Randomize
        </Button>
        <Button
          variant="outline"
          className="min-h-11 flex-1"
          onClick={() => {
            crm.resetAll();
            posthog.capture("imessage-crm_reset");
          }}
        >
          <RotateCcw />
          Reset
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Reset restores the defaults ({defaults.replyHours}h, {defaults.checkInDays}d) and
        clears notes, snoozes and done marks.
      </p>
    </div>
  );
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button variant="outline" className="min-h-11 min-w-11" aria-label="Settings">
          <SlidersHorizontal />
          <span className="hidden sm:inline">Settings</span>
        </Button>
      </SheetTrigger>
      <SheetContent side={mobile ? "bottom" : "right"} className="rounded-t-xl md:rounded-none">
        <SheetHeader>
          <SheetTitle>Settings</SheetTitle>
          <SheetDescription>When people show up in Reply and Check in.</SheetDescription>
        </SheetHeader>
        {fields}
      </SheetContent>
    </Sheet>
  );
}
