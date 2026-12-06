import { STAGES } from "./data";

/** The lifecycle zones a visitor can fly to inside the dome. */
export function StageList() {
  return (
    <ol className="grid gap-3">
      {STAGES.map((s, i) => (
        <li key={s.name} className="flex gap-3">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium">
            {i + 1}
          </span>
          <div>
            <div className="font-medium text-foreground">{s.name}</div>
            <div className="text-sm text-muted-foreground">{s.what}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
