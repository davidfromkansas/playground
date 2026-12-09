import type { SaleItem } from "./types";

// From David's "Stuff for Sale" list (2026-12-09). The PDF linked the Aeron
// to the Jarvis desk page and the Dell monitor to the mattress page, so those
// two point at the manufacturers' own product pages instead.
export const items: SaleItem[] = [
  {
    id: "desk",
    name: "Jarvis Bamboo Standing Desk",
    price: 700,
    originalPrice: 1445,
    store: "Design Within Reach",
    url: "https://www.dwr.com/office-desks/jarvis-bamboo-standing-desk-rectangle/100439447.html?lang=en_US&sku=100439447",
    specs: [
      "Natural bamboo top",
      "Top size 60 × 30 in",
      "Electric up and down height adjustment",
      "White 3-stage frame",
    ],
  },
  {
    id: "chair",
    name: "Herman Miller Aeron Desk Chair",
    price: 400,
    originalPrice: 2285,
    store: "Herman Miller",
    url: "https://www.hermanmiller.com/products/seating/office-chairs/aeron-chairs/",
    specs: [
      "Size B, medium (the most common size)",
      "Black / Onyx Ultra Matte",
      "Adjustable lumbar back support",
      "Fully adjustable arms: pivot, slide forward and back, raise and lower",
    ],
  },
  {
    id: "dining",
    name: "Wooden Kitchen Table + 4 Chairs",
    price: 100,
    originalPrice: 259.99,
    store: "IKEA",
    url: "https://www.ikea.com/us/en/p/haegernaes-table-and-4-chairs-antique-stain-pine-70575947/",
    specs: ["1 wooden table", "4 wooden chairs"],
  },
  {
    id: "trashcan",
    name: "simplehuman Trash Can (15.9 gal)",
    price: 50,
    originalPrice: 149.98,
    store: "Amazon",
    url: "https://www.amazon.com/dp/B072F47VCV",
    specs: [
      "Semi-round step can",
      "60 L / 15.9 gal kitchen capacity",
      "Liner rim, brushed stainless steel",
      "Silent step pedal opens the lid",
    ],
  },
  {
    id: "lamp-single",
    name: "Single Light Arc Floor Lamp",
    price: 50,
    originalPrice: 149.99,
    store: "Amazon",
    url: "https://www.amazon.com/dp/B074QH891N",
    specs: ["Heavy, sturdy solid marble base"],
  },
  {
    id: "lamp-triple",
    name: "Triple Light Arc Floor Lamp",
    price: 60,
    originalPrice: 169.99,
    store: "Amazon",
    url: "https://www.amazon.com/dp/B079G7V8HS",
    specs: ["Three arcing lights", "Marble base"],
  },
  {
    id: "mattress",
    name: 'Beautyrest BR800 13.5" Plush Pillow Top Mattress',
    price: 200,
    originalPrice: 509,
    store: "Mattress Firm",
    url: "https://www.mattressfirm.com/br800-greenwood-135-plush-pillow-top-mattress/5637591589.p?variantid=5637592413",
    specs: ["Full size, 54 × 75 in", "13.5 in plush pillow top"],
  },
  {
    id: "monitor",
    name: "Dell UltraSharp U3225QE 31.5\" 4K Monitor",
    price: 200,
    originalPrice: 799,
    store: "Dell",
    url: "https://www.dell.com/en-us/shop/dell-ultrasharp-32-4k-thunderbolt-hub-monitor-u3225qe/apd/210-bndp/monitors-monitor-accessories",
    specs: ["31.5 in 16:9 IPS", "4K at 120 Hz", "Thunderbolt hub"],
  },
];
