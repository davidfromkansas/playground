"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Read-only monospace value with a copy button. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* Clipboard blocked: the value is still selectable. */
    }
  }
  return (
    <div className="grid gap-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex items-start gap-2">
        <code className="min-h-11 flex-1 rounded-md border border-border bg-muted px-3 py-2.5 font-mono text-sm break-all select-all">
          {value || "—"}
        </code>
        <Button
          variant="outline"
          size="icon"
          className="size-11 shrink-0"
          onClick={copy}
          disabled={!value}
          aria-label={copied ? `${label} copied` : `Copy ${label}`}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}
