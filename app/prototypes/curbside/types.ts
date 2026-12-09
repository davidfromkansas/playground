export type ModelId =
  | "desk"
  | "chair"
  | "dining"
  | "trashcan"
  | "lamp-single"
  | "lamp-triple"
  | "mattress"
  | "monitor";

export type SaleItem = {
  id: ModelId;
  name: string;
  price: number;
  originalPrice: number;
  store: string;
  url: string;
  specs: string[];
};
