/* eslint-disable @next/next/no-img-element */
/** A still from the live farm, as a visitor sees it in the browser. */
export function FarmPreview() {
  return (
    <figure data-thumbnail className="overflow-hidden rounded-xl border border-border bg-muted">
      <img
        src="/farmsim/preview.jpg"
        alt="Inside the RoboFarm One glass dome: zone signs, The Loop walkway and grow racks"
        className="aspect-video w-full object-cover"
        width={1600}
        height={900}
      />
    </figure>
  );
}
