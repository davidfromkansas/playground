import { useState, useRef, useEffect } from "react";
import { ArrowUp, GitBranch, Activity, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";
import posthog from "posthog-js";
import type { Turn } from "./types";
import { regions } from "./data";
function answer(t: Turn) {
  return t.chunks.map((c) => c.text).join("");
}
function difference(before: string, after: string) {
  const a = before.trim().split(/\s+/),
    b = after.trim().split(/\s+/);
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return i === a.length && i === b.length
    ? "Same wording"
    : "First change at word " +
        (i + 1) +
        " · " +
        (a[i] ?? "end") +
        " → " +
        (b[i] ?? "end");
}
export function Chat({
  turns,
  index,
  open,
  busy,
  lock,
  time,
  update,
}: {
  turns: Turn[];
  index: number;
  open: (i: number) => void;
  busy: boolean;
  lock: (b: boolean) => void;
  time: number;
  update: (next: Turn) => void;
}) {
  const [draft, write] = useState(""),
    [mode, setMode] = useState<"chat" | "edit" | "new">("chat");
  const turn = turns[index],
    chunks = turn.chunks.filter((c) => c.at <= time),
    last = chunks.at(-1),
    original = turn.variant === undefined ? undefined : turns[turn.variant];
  const input = useRef<HTMLTextAreaElement>(null),
    article = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (article.current)
      article.current.scrollTop = article.current.scrollHeight;
  }, [chunks.length, index]);
  async function send() {
    if (busy || !draft.trim()) return;
    const parent =
      mode === "new"
        ? undefined
        : mode === "edit" || turn.error
          ? turn.parent
          : turn.sample
            ? undefined
            : index;
    const next: Turn = {
      question: draft.trim(),
      parent,
      variant: mode === "edit" ? index : undefined,
      duration: 0,
      chunks: [],
      cues: [],
    };
    const messages = [{ role: "user", content: next.question }];
    for (
      let i = parent;
      i !== undefined && messages.length < 11;
      i = turns[i].parent
    )
      messages.unshift(
        { role: "user", content: turns[i].question },
        { role: "assistant", content: answer(turns[i]).slice(0, 6000) },
      );
    lock(true);
    write("");
    setMode("chat");
    update(next);
    const start = performance.now();
    const timer = setInterval(flush, 80);
    function flush() {
      if (next.latency === undefined)
        next.duration = Math.round(performance.now() - start);
      update({ ...next, chunks: [...next.chunks], cues: [...next.cues] });
    }
    try {
      const response = await fetch("/api/afterglow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(messages),
      });
      if (!response.ok) {
        next.error =
          response.status === 503
            ? "This preview has no server key. Live chat is available in the local app."
            : "Chat unavailable. Check your session and try again.";
        return;
      }
      if (response.headers.get("content-type")?.includes("application/json")) {
        const result = await response.json();
        clearInterval(timer);
        next.latency = result.latency;
        let clock = 0;
        for (const part of result.parts) {
          next.cues.push({
            region: part.region,
            at: clock,
            label: regions[part.region][2],
          });
          const text = (clock ? "\n\n" : "") + part.text;
          for (const word of text.split(/(?<=\s)/)) {
            next.chunks.push({ at: clock, text: word });
            clock += 105;
          }
          clock += 350;
        }
        next.duration = clock;
        posthog.capture("afterglow_answer_received", { local: true });
        return;
      }
      const reader = response
        .body!.pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "",
        complete = false;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const e = JSON.parse(line),
            at = Math.round(performance.now() - start);
          if (e.error) next.error = e.error;
          if (e.done) complete = true;
          if (regions[e.region])
            next.cues.push({ at, region: e.region, label: e.label });
          if (e.text) {
            if (
              e.tokens?.map((t: { token: string }) => t.token).join("") ===
              e.text
            )
              for (const t of e.tokens)
                next.chunks.push({ at, text: t.token, prob: t.prob });
            else next.chunks.push({ at, text: e.text });
          }
        }
        flush();
      }
      if (!complete && !next.error) throw Error("Interrupted stream");
      if (complete)
        posthog.capture("afterglow_answer_received", {
          variant: next.variant !== undefined,
        });
    } catch (e) {
      posthog.captureException(e);
      next.error = "Connection interrupted. Try again.";
    } finally {
      clearInterval(timer);
      flush();
      lock(false);
      if (next.error) write(next.question);
    }
  }
  return (
    <section className="ag-chat ph-no-capture ph-mask rounded-2xl border bg-card flex flex-col min-w-0">
      <div className="flex items-center justify-between border-b p-3 gap-2">
        <NativeSelect
          aria-label="Answer history"
          className="h-11"
          value={index}
          disabled={busy}
          onChange={(e) => {
            open(+e.target.value);
            setMode("chat");
            write("");
          }}
        >
          {turns.map((t, i) => (
            <NativeSelectOption value={i} key={i}>
              {i
                ? "Answer " + i + " · " + t.question.slice(0, 14)
                : "Sample replay"}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          variant="ghost"
          className="size-11"
          aria-label="New chat"
          title="New chat"
          disabled={busy}
          onClick={() => {
            setMode("new");
            write("");
            input.current?.focus();
          }}
        >
          <Plus />
        </Button>
      </div>
      <div className="p-5 flex-1 overflow-auto text-sm leading-relaxed">
        {mode === "new" ? (
          <b>New conversation</b>
        ) : (
          <>
            <div className="bg-muted rounded-2xl rounded-br-sm p-3 ml-6">
              {turn.question}
            </div>
            <div className="flex gap-2 items-center mt-5 mb-3 font-medium">
              <Activity className="text-ring size-4" />
              {turn.sample
                ? "Example answer"
                : turn.latency !== undefined
                  ? "Codex · " +
                    (turn.latency / 1000).toFixed(2) +
                    "s · illustrative replay"
                  : busy || turn.error
                    ? "OpenAI"
                    : "GPT-4.1 mini"}
            </div>
            <div
              ref={article}
              className="whitespace-pre-wrap overflow-auto max-h-52"
            >
              {chunks.map((c) => c.text).join("") ||
                (!turn.error &&
                  (busy
                    ? "Waiting for OpenAI…"
                    : "Press play to reveal the answer."))}
            </div>
            {turn.error && <p role="alert">{turn.error}</p>}
            {last?.prob !== undefined && (
              <p className="mt-2 text-xs font-mono text-muted-foreground">
                P({JSON.stringify(last.text)}) = {(last.prob * 100).toFixed(2)}%
                · output token
              </p>
            )}
            {original && !turn.error && (
              <details className="my-3">
                <summary className="cursor-pointer">
                  Compare with{" "}
                  {original.sample ? "scripted sample" : "original"}
                </summary>
                <b>{original.question}</b>
                <p className="text-ring">
                  {difference(answer(original), answer(turn))}
                </p>
                <p>{answer(original)}</p>
                <p>
                  {original.cues.map((c) => regions[c.region][0]).join(" → ")}
                </p>
              </details>
            )}
            {!busy && !turn.error && (
              <Button
                variant="ghost"
                className="mt-3 text-xs h-11"
                onClick={() => {
                  setMode("edit");
                  write(turn.question);
                  input.current?.focus();
                }}
              >
                <GitBranch />
                Edit and compare
              </Button>
            )}
          </>
        )}
      </div>
      <form
        className="m-3 mt-auto rounded-xl border bg-background p-2"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        {mode !== "chat" && (
          <div className="flex items-center justify-between text-xs pl-2">
            {mode === "edit" ? "Same context · change one detail" : "New chat"}
            <Button
              type="button"
              variant="ghost"
              className="h-11"
              onClick={() => {
                setMode("chat");
                write("");
              }}
            >
              Cancel
            </Button>
          </div>
        )}
        <Textarea
          aria-label="Message"
          ref={input}
          disabled={busy}
          maxLength={3000}
          className="border-0 shadow-none bg-transparent! resize-none max-h-32"
          placeholder={turn.sample ? "Ask a question…" : "Send a message…"}
          value={draft}
          onChange={(e) => write(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="flex items-center justify-between pl-3 text-xs text-muted-foreground">
          Direct OpenAI
          <Button
            disabled={busy || !draft.trim()}
            className="size-11 rounded-full"
            aria-label="Send"
          >
            <ArrowUp />
          </Button>
        </div>
      </form>
    </section>
  );
}
