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
  /** Web only: a looping card video exists at /thumbnails/<slug>.mp4. */
  hero?: boolean;
  /** iOS only: number of light/dark simulator screenshot pairs. */
  screens?: number;
  /** iOS only: a demo recording exists. */
  video?: boolean;
  /** iOS only: TestFlight invite link, if shared. */
  testflight?: string;
}
