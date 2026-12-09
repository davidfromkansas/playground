import { ExternalLink } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ItemVisual } from "./item-visual";
import { money, percentOff } from "./pricing";
import type { SaleItem } from "./types";

type Props = { item: SaleItem; thumbnail?: boolean };

/** One item for sale: visual, prices, specs and the original listing. */
export function ItemCard({ item, thumbnail }: Props) {
  return (
    <article
      aria-labelledby={`item-${item.id}`}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground"
    >
      <ItemVisual item={item} thumbnail={thumbnail} />
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <h2 id={`item-${item.id}`} className="text-lg font-semibold text-balance">
          {item.name}
        </h2>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-4xl font-semibold tracking-tight">
            {money(item.price)}
          </span>
          <span className="text-muted-foreground line-through">
            <span className="sr-only">Originally </span>
            {money(item.originalPrice)}
          </span>
          <Badge className="self-center">{percentOff(item)}% off</Badge>
        </div>
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          {item.specs.map((spec) => (
            <li key={spec}>{spec}</li>
          ))}
        </ul>
        <Button
          asChild
          variant="outline"
          className="h-11 w-full whitespace-normal sm:h-9 sm:w-fit"
        >
          <a href={item.url} target="_blank" rel="noopener noreferrer">
            View original at {item.store}
            <ExternalLink aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        </Button>
      </div>
    </article>
  );
}
