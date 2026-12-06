import { EnterFarm } from "./enter-farm";
import { FarmPreview } from "./farm-preview";
import { StageList } from "./stage-list";

/** FarmSim: the front door to RoboFarm One, a live robot farm simulation running on a server. */
export default function FarmSim() {
  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-8 px-4 py-10 text-foreground">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">FarmSim</h1>
        <p className="text-muted-foreground">
          Step inside RoboFarm One, an indoor farm of the future under a glass dome. Robots seed, grow, care for,
          harvest and pack the crop in a live physics simulation. Nothing is pre-recorded.
        </p>
      </header>
      <FarmPreview />
      <EnterFarm />
      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-medium">What you can watch</h2>
        <StageList />
      </section>
    </main>
  );
}
