import "server-only";
export { prototypes, published } from "./registry.generated";
export interface Prototype {
  title: string;
  description: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  hidden: boolean;
  public: boolean;
  slug: string;
  preview: boolean;
  platform: "web" | "ios";
  /** iOS only: number of light/dark simulator screenshot pairs. */
  screens?: number;
  /** iOS only: a demo recording exists. */
  video?: boolean;
  /** Web only: public/thumbnails/<slug>.mp4 plays as the gallery card hero. */
  heroVideo?: boolean;
  /** Web only: public/thumbnails/<slug>-poster.webp is the card video's still. */
  heroPoster?: boolean;
  /** iOS only: TestFlight invite link, if shared. */
  testflight?: string;
}
