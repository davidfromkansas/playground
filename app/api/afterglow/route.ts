import { readFile } from "node:fs/promises";
import { join } from "node:path";
import OpenAI from "openai";
import { OpenAI as Traced } from "@posthog/ai";
import { getPostHogServer } from "@/lib/posthog-server";
import { regions } from "@/app/prototypes/afterglow/data";
export const maxDuration = 60;
export async function GET() {
  try {
    return new Response(
      new Uint8Array(
        await readFile(
          join(process.cwd(), "app/prototypes/afterglow/atlas.bin"),
        ),
      ),
      { headers: { "Content-Type": "application/octet-stream" } },
    );
  } catch (e) {
    getPostHogServer()?.captureException(e);
    return new Response(null, { status: 500 });
  }
}
export async function POST(req: Request) {
  const ph = getPostHogServer();
  try {
    const body = await req.json().catch(() => null);
    if (
      !Array.isArray(body) ||
      !body.length ||
      body.length > 12 ||
      body.some(
        (m) =>
          !m ||
          !["user", "assistant"].includes(m.role) ||
          typeof m.content !== "string" ||
          m.content.length > 6000,
      ) ||
      body.at(-1).role !== "user"
    )
      return new Response("Invalid conversation.", { status: 400 });
    if (
      process.env.NODE_ENV === "development" &&
      process.env.AFTERGLOW_LOCAL === "1"
    ) {
      const { local } = await import("./local");
      return local(req, body);
    }
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey)
      return new Response(
        "Live chat needs OPENAI_API_KEY on the server. Sample replay is available.",
        { status: 503 },
      );
    const config = {
      apiKey,
      baseURL: "https://api.openai.com/v1",
      maxRetries: 0,
      timeout: 25000,
    };
    const client = ph
      ? (new Traced({ ...config, posthog: ph }) as unknown as OpenAI)
      : new OpenAI(config);
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      {
        role: "system",
        content:
          "Answer conversationally in plain text under 180 words. Before answering, call activate_region 1-3 times to illustrate public themes in the question. These are metaphors only. Never describe hidden reasoning or claim these measure neural activity. " +
          regions.map(([name, , verb]) => name + " = " + verb).join(", "),
      },
      ...body.map(({ role, content }) => ({ role, content })),
    ];
    const names = regions.map((r) => r[0]);
    const common = {
      model: "gpt-4.1-mini",
      messages,
      temperature: 0,
      ...(ph
        ? {
            posthogProperties: { prototype: "afterglow" },
            posthogPrivacyMode: true,
          }
        : {}),
    };
    const options = { signal: req.signal };
    return new Response(
      new ReadableStream({
        async start(controller) {
          const emit = (event: object) =>
            controller.enqueue(
              new TextEncoder().encode(JSON.stringify(event) + "\n"),
            );
          try {
            const calls = new Map<number, { id: string; args: string }>();
            const stream = await client.chat.completions.create(
              {
                ...common,
                stream: true,
                max_completion_tokens: 300,
                tool_choice: "required",
                tools: [
                  {
                    type: "function",
                    function: {
                      name: "activate_region",
                      description: "Highlight a region as a visual analogy",
                      strict: true,
                      parameters: {
                        type: "object",
                        properties: { region: { type: "string", enum: names } },
                        required: ["region"],
                        additionalProperties: false,
                      },
                    },
                  },
                ],
              },
              options,
            );
            for await (const chunk of stream) {
              for (const c of chunk.choices[0]?.delta.tool_calls ?? []) {
                const item = calls.get(c.index) ?? { id: c.id || "", args: "" };
                item.args += c.function?.arguments ?? "";
                calls.set(c.index, item);
                if (item.args.trim().endsWith("}") && item.id) {
                  const region = names.indexOf(JSON.parse(item.args).region);
                  if (region < 0) throw Error("Unknown region");
                  emit({ region, label: regions[region][2] });
                  messages.push(
                    {
                      role: "assistant",
                      content: null,
                      tool_calls: [
                        {
                          type: "function",
                          id: item.id,
                          function: {
                            name: "activate_region",
                            arguments: item.args,
                          },
                        },
                      ],
                    },
                    {
                      role: "tool",
                      tool_call_id: item.id,
                      content: "Highlighted " + names[region],
                    },
                  );
                  item.id = "";
                }
              }
            }
            if (!calls.size || [...calls.values()].some((c) => c.id))
              throw Error("Incomplete activation");
            const answer = await client.chat.completions.create(
              {
                ...common,
                stream: true,
                logprobs: true,
                max_completion_tokens: 650,
              },
              options,
            );
            let started = false;
            for await (const chunk of answer) {
              const choice = chunk.choices[0],
                text = choice?.delta.content;
              if (text) {
                if (!started) emit({ region: 0, label: "Streaming answer" });
                started = true;
                emit({
                  text,
                  tokens: choice.logprobs?.content?.map((t) => ({
                    token: t.token,
                    prob: Math.exp(t.logprob),
                  })),
                });
              }
            }
            if (!started) throw Error("Empty answer");
            emit({ done: true });
          } catch (e) {
            if (!req.signal.aborted) {
              ph?.captureException(e);
              emit({
                error:
                  "The model stream stopped. Check OpenAI access and retry.",
              });
            }
          } finally {
            if (!req.signal.aborted) controller.close();
          }
        },
      }),
      {
        headers: {
          "Content-Type": "application/x-ndjson",
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (e) {
    ph?.captureException(e);
    return new Response("Model connection failed.", { status: 502 });
  }
}
