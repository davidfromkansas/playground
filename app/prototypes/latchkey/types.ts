/** What the walkthrough page (public/latchkey) exposes on its own window. */
export interface WalkthroughWindow extends Window {
  /** Set once every room has loaded. */
  apartment?: unknown;
}
/** Sent on every tap in the 3D view; item is empty for walls and floors. */
export type PickEvent = CustomEvent<{ item?: string | null }>;
