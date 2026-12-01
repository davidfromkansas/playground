import type { Place } from "./reel";

/**
 * The place name, top middle over the diorama: the city in tracked
 * capitals, with state and country in small type under a thin orange rule.
 */
export function PlaceLabel({ place }: { place: Place }) {
  const top = place.city || place.area || place.state || place.country;
  const sub = [
    place.state !== top && place.state,
    place.country !== top && place.country,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="pointer-events-none absolute left-1/2 top-[4.25rem] z-10 max-w-[calc(100vw-8.5rem)] -translate-x-1/2 sm:top-4">
      <div
        data-place-label
        className="flex flex-col items-center rounded-2xl bg-black/35 px-5 py-2 text-white shadow-lg ring-1 ring-white/15 backdrop-blur-md"
      >
        <p className="max-w-full truncate text-sm font-semibold uppercase tracking-[0.28em] sm:text-base">
          {top || "Somewhere"}
        </p>
        {sub && (
          <>
            <span aria-hidden className="my-1 h-px w-6 bg-[#fc4c02]" />
            <p className="max-w-full truncate text-[10px] uppercase tracking-[0.2em] text-white/70 sm:text-[11px]">
              {sub}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
