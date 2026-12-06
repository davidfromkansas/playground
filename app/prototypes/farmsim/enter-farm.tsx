"use client";
import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FARM_URL, PHONE_FARM_URL } from "./data";
import { isPhone } from "./device";

/** The one action on the page: open the live farm in its own tab (the phone edition on phones). */
export function EnterFarm() {
  const [phone, setPhone] = useState(false);
  useEffect(() => setPhone(isPhone(window)), []);
  const href = phone ? PHONE_FARM_URL : FARM_URL;
  return (
    <div className="flex flex-col gap-2">
      <Button asChild size="lg" className="h-11 w-full sm:w-auto">
        <a
          href={href}
          target="_blank"
          rel="noopener"
          onClick={() => posthog.capture("farmsim_farm_opened", { edition: phone ? "phone" : "full" })}
        >
          Enter the live farm
          <ArrowUpRight aria-hidden />
        </a>
      </Button>
      <p className="text-sm text-muted-foreground">
        If nobody has visited in a while, the farm takes about a minute to wake up. Visitors share the running farm,
        and one at a time can take the controls.
        {phone ? " On phones you get a lighter version of the same farm." : ""}
      </p>
    </div>
  );
}
