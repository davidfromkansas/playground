"use client";
import { useEffect, useState } from "react";
import posthog from "posthog-js";
import { KeyRound, Lock, RefreshCw, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CopyField } from "./copy-field";
import {
  decryptText,
  encryptText,
  fromHex,
  hex,
  password,
  toBase64,
  type LavaRand,
} from "./entropy";

type Props = { rand: LavaRand; seeded: boolean };

/** Turn the lava stream into things you can actually use. */
export function KeyTools({ rand, seeded }: Props) {
  const [key, setKey] = useState("");
  const [pass, setPass] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [message, setMessage] = useState("");
  const [result, setResult] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  async function newKey() {
    const k = hex(await rand.bytes(32));
    setKey(k);
    setKeyInput(k);
    posthog.capture("lava-lamp-wall_key_generated");
  }
  async function newPassword() {
    setPass(await password(rand, 24));
    posthog.capture("lava-lamp-wall_password_generated");
  }

  // Fill both outputs as soon as the first photo has seeded the generator.
  useEffect(() => {
    if (seeded && !key) {
      void newKey();
      void newPassword();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seeded]);

  async function run(mode: "encrypt" | "decrypt") {
    setProblem(null);
    try {
      const out =
        mode === "encrypt"
          ? await encryptText(rand, keyInput, message)
          : await decryptText(keyInput, message);
      setResult(out);
      posthog.capture(`lava-lamp-wall_message_${mode}ed`);
    } catch (e) {
      setResult("");
      setProblem(
        e instanceof Error && e.message.startsWith("Key")
          ? e.message
          : mode === "decrypt"
            ? "Couldn't decrypt. Check the key and that the text was copied whole."
            : "Couldn't encrypt that.",
      );
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Use the randomness</h2>
      <Tabs defaultValue="key" className="mt-3">
        <TabsList className="h-11! w-full sm:w-fit">
          <TabsTrigger value="key" className="min-h-9 flex-1">Key</TabsTrigger>
          <TabsTrigger value="password" className="min-h-9 flex-1">Password</TabsTrigger>
          <TabsTrigger value="encrypt" className="min-h-9 flex-1">Encrypt</TabsTrigger>
        </TabsList>

        <TabsContent value="key" className="mt-3 grid gap-4">
          <CopyField label="256-bit key (hex)" value={key} />
          <CopyField label="Same key (base64)" value={key ? toBase64(fromHex(key) ?? new Uint8Array()) : ""} />
          <Button onClick={newKey} disabled={!seeded} className="min-h-11 w-fit">
            <KeyRound /> New key
          </Button>
        </TabsContent>

        <TabsContent value="password" className="mt-3 grid gap-4">
          <CopyField label="24-character password" value={pass} />
          <Button onClick={newPassword} disabled={!seeded} className="min-h-11 w-fit">
            <RefreshCw /> New password
          </Button>
        </TabsContent>

        <TabsContent value="encrypt" className="mt-3 grid gap-3">
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted-foreground">Key (64 hex characters)</span>
            <Input
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              spellCheck={false}
              className="h-11 font-mono"
            />
          </label>
          <label className="grid gap-1.5 text-sm">
            <span className="text-muted-foreground">Message, or text to decrypt</span>
            <Textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder="Meet me by the lava lamps at noon."
            />
          </label>
          <div className="flex gap-2">
            <Button onClick={() => run("encrypt")} disabled={!seeded || !message} className="min-h-11">
              <Lock /> Encrypt
            </Button>
            <Button variant="outline" onClick={() => run("decrypt")} disabled={!message} className="min-h-11">
              <Unlock /> Decrypt
            </Button>
          </div>
          {problem && <p className="text-sm text-destructive">{problem}</p>}
          {result && <CopyField label="Result" value={result} />}
          <p className="text-xs text-muted-foreground">
            AES-256-GCM. The 12-byte nonce also comes from the lava stream and is stored at the front of the result.
          </p>
        </TabsContent>
      </Tabs>
    </section>
  );
}

