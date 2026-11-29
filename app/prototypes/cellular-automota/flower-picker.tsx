"use client";
import { Checkbox } from "@/components/ui/checkbox";
import { flowerNames } from "./data";

type Props = { value: number[]; change: (flowers: number[]) => void };

/** Checklist of flower species; only checked ones grow. At least one stays on. */
export function FlowerPicker({ value, change }: Props) {
  const on = new Set(value);
  const all = on.size === flowerNames.length;
  function toggle(k: number, checked: boolean) {
    const next = new Set(on);
    if (checked) next.add(k);
    else if (next.size > 1) next.delete(k);
    change([...next].sort((a, b) => a - b));
  }
  return (
    <fieldset className="mt-5">
      <div className="flex items-center justify-between">
        <legend className="text-sm font-medium">
          Flowers{" "}
          <span className="font-mono text-muted-foreground">
            {on.size}/{flowerNames.length}
          </span>
        </legend>
        <button
          type="button"
          className="min-h-9 px-1 text-sm text-muted-foreground underline-offset-4 hover:underline disabled:opacity-50"
          disabled={all}
          onClick={() => change(flowerNames.map((_, i) => i))}
        >
          Select all
        </button>
      </div>
      <div className="mt-1 grid grid-cols-2 gap-x-3">
        {flowerNames.map((name, k) => (
          <label
            key={name}
            className="mt-0! flex! min-h-9 cursor-pointer items-center gap-2 text-sm"
          >
            <Checkbox
              checked={on.has(k)}
              disabled={on.has(k) && on.size === 1}
              onCheckedChange={(c) => toggle(k, c === true)}
            />
            {name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
