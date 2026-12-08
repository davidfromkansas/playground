import { installSteps } from "./data";

/** How to get `/splat` in each coding agent. */
export function InstallGuide() {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-medium text-foreground">Make your own</h2>
      <p className="text-muted-foreground">
        Install the plugin, then type{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">
          /splat ~/Pictures/room.jpg
        </code>
        . It runs on your own computer and opens a page like the one above.
      </p>
      <ul className="space-y-3">
        {installSteps.map((step) => (
          <li key={step.agent} className="rounded-xl border border-border bg-card p-4">
            <div className="mb-2 text-sm text-muted-foreground">{step.agent}</div>
            <pre className="text-sm text-foreground">
              <code>{step.code}</code>
            </pre>
          </li>
        ))}
      </ul>
    </section>
  );
}
