import type { SaleItem } from "./types";

export function money(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** Whole-number percentage saved against the original price. */
export function percentOff(item: Pick<SaleItem, "price" | "originalPrice">) {
  if (item.originalPrice <= 0) return 0;
  return Math.round((1 - item.price / item.originalPrice) * 100);
}

export function totals(list: SaleItem[]) {
  const price = list.reduce((sum, i) => sum + i.price, 0);
  const original = list.reduce((sum, i) => sum + i.originalPrice, 0);
  return { price, original, saved: original - price };
}
