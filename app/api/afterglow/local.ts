import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { regions } from "@/app/prototypes/afterglow/data";
let running = false;
export async function local(req: Request, history: unknown[]) {
  const origin = req.headers.get("origin");
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.AFTERGLOW_LOCAL !== "1" ||
    !origin ||
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) ||
    origin !== "http://" + req.headers.get("host") ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403 });
  if (running) return new Response(null, { status: 429 });
  running = true;
  try {
    const start = Date.now();
    const child = spawn(
      "codex",
      [
        "exec",
        "--json",
        "--ignore-user-config",
        "--no-subagents",
        "--no-read-memories",
        "--web-search",
        "disabled",
        "--disable",
        "apps",
        "--disable",
        "shell_tool",
        "--sandbox",
        "read-only",
        "--ephemeral",
        "--skip-git-repo-check",
        "--effort",
        "low",
        "--reasoning-summary",
        "none",
        "--cd",
        "/private/var/empty",
        "-",
      ],
      {
        cwd: "/private/var/empty",
        stdio: ["pipe", "pipe", "ignore"],
        signal: req.signal,
        timeout: 90000,
        env: {
          NODE_ENV: "development",
          HOME: process.env.HOME,
          PATH: process.env.PATH,
        },
      },
    );
    const closed = new Promise<number | null>((resolve) => {
      child.once("error", () => resolve(null));
      child.once("close", resolve);
    });
    child.stdin.on("error", () => {});
    child.stdin.end(
      "Act only as a conversational assistant. No tools, no file access, no commands. Answer the last user message in under 160 words, split into 2-4 short paragraphs. Start EACH paragraph with @region followed by a single digit and a space (example: @region2 Music can evoke memories.) representing an illustrative analogy for the paragraph. Use a variety when relevant. Do not include reasoning or claim to measure activations. Region key: " +
        regions
          .map(([name, , verb], i) => i + " " + name + " " + verb)
          .join(", ") +
        ". Conversation JSON follows: " +
        JSON.stringify(history.slice(-11)),
    );
    let answer = "";
    for await (const line of createInterface({ input: child.stdout })) {
      const event = JSON.parse(line);
      if (
        event.type === "item.completed" &&
        event.item.type === "agent_message" &&
        event.item.phase !== "commentary"
      )
        answer = event.item.text;
    }
    if ((await closed) !== 0 || !answer) throw Error("Local chat unavailable");
    const parts = answer
      .trim()
      .split(/(?=@region\s*[0-9]\b)/)
      .slice(0, 12)
      .map((part) => {
        const tag = part.match(/^@region\s*(\d)\b\s*[:–-]?\s*/);
        return {
          region: tag ? Number(tag[1]) : 0,
          text: part.slice(tag?.[0].length ?? 0).trim(),
        };
      })
      .filter((p) => p.text);
    return Response.json({ parts, latency: Date.now() - start });
  } catch {
    return new Response(null, { status: 502 });
  } finally {
    running = false;
  }
}
