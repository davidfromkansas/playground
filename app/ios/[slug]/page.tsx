import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Code2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { prototypes } from "@/lib/prototypes";

const REPO = "https://github.com/davidfromkansas/playground/tree/main/ios/";

// Native iOS apps can't run in a browser, so this page shows their simulator media.
export default async function IosApp({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const app = prototypes.find((p) => p.platform === "ios" && p.slug === slug);
  if (!app) notFound();
  const media = "/ios-media/" + slug + "/";
  const screens = Array.from({ length: app.screens ?? 0 }, (_, i) => i + 1);
  return (
    <main className="mx-auto max-w-2xl space-y-8 px-4 py-10">
      <Link
        href="/"
        className="inline-flex items-center gap-2 text-sm text-muted-foreground"
      >
        <ArrowLeft size={16} /> All prototypes
      </Link>
      <header className="space-y-3">
        <p className="text-sm text-muted-foreground">iOS app</p>
        <h1 className="text-3xl font-semibold">{app.title}</h1>
        <p className="text-muted-foreground">{app.description}</p>
        <div className="flex flex-wrap gap-2">
          {app.testflight && (
            <Button asChild>
              <a href={app.testflight} target="_blank" rel="noreferrer">
                Install with TestFlight <ArrowUpRight />
              </a>
            </Button>
          )}
          <Button asChild variant="outline">
            <a href={REPO + slug} target="_blank" rel="noreferrer">
              <Code2 /> Source and docs
            </a>
          </Button>
        </div>
      </header>
      {app.video && (
        <video
          className="mx-auto max-h-[640px] rounded-[2rem] border border-border"
          src={media + "demo.mp4"}
          controls
          muted
          playsInline
        />
      )}
      {screens.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {screens.map((n) =>
            ["light", "dark"].map((theme) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={n + theme}
                src={media + "screen-" + n + "-" + theme + ".png"}
                alt={app.title + " screen " + n}
                className={
                  "w-full rounded-[1.5rem] border border-border " +
                  (theme === "dark" ? "hidden dark:block" : "block dark:hidden")
                }
              />
            )),
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">No screenshots yet.</p>
      )}
    </main>
  );
}
