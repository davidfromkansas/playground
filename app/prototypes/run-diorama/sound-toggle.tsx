"use client";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Mutes or unmutes the diorama's ambient sound. */
export function SoundToggle({
  on,
  onToggle,
}: {
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <Button
      variant="secondary"
      size="icon-lg"
      className="min-h-11 min-w-11 rounded-full bg-card/80 shadow-sm backdrop-blur"
      onClick={onToggle}
      aria-pressed={on}
      aria-label={on ? "Mute sound" : "Turn sound on"}
      title={on ? "Mute sound" : "Turn sound on"}
    >
      {on ? <Volume2 /> : <VolumeX />}
    </Button>
  );
}
