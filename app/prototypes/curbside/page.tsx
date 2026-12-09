import { items } from "./data";
import { ItemCard } from "./item-card";
import { SaleHeader } from "./sale-header";

/** Curbside: David's moving sale, one item per card. */
export default function Curbside() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10 sm:py-16">
      <SaleHeader items={items} />
      <div className="flex flex-col gap-8">
        {items.map((item, i) => (
          <ItemCard key={item.id} item={item} thumbnail={i === 0} />
        ))}
      </div>
    </main>
  );
}
