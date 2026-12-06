"use client";
import posthog from "posthog-js";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FARM_URL } from "./data";

/** The one action on the page: open the live farm in its own tab. */
export function EnterFarm() {
  return (
    <div className="flex flex-col gap-2">
      <Button asChild size="lg" className="h-11 w-full sm:w-auto">
        <a
          href={FARM_URL}
          target="_blank"
          rel="noopener"
          onClick={() => posthog.capture("farmsim_farm_opened")}
        >
          Enter the live farm
          <ArrowUpRight aria-hidden />
        </a>
      </Button>
      <p className="text-sm text-muted-foreground">
        If nobody has visited in a while, the farm takes about a minute to wake up. Everyone watches the same farm,
        and one visitor at a time can take the controls.
      </p>
    </div>
  );
}
