import { money, totals } from "./pricing";
import type { SaleItem } from "./types";

/** Title and the sale at a glance: item count and totals. */
export function SaleHeader({ items }: { items: SaleItem[] }) {
  const sum = totals(items);
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
        David&apos;s stuff for sale
      </h1>
      <p className="text-muted-foreground">
        {items.length} items · {money(sum.price)} for everything{" "}
        <span className="whitespace-nowrap">
          (<span className="line-through">{money(sum.original)}</span> new)
        </span>
      </p>
    </header>
  );
}
