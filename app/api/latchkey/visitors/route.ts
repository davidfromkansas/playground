import { NextResponse, type NextRequest } from "next/server";
import { upgradeWebSocket } from "@vercel/functions";
import { getPostHogServer } from "@/lib/posthog-server";
import { Room } from "./room";

export const dynamic = "force-dynamic";
/** Pages reconnect by themselves when the connection reaches this age. */
export const maxDuration = 300;

const CHECK_MS = 20_000;
const room = new Room();

/** WebSockets skip the browser's same-origin rule, so check it here. */
function sameOrigin(req: NextRequest) {
  try {
    return (
      new URL(req.headers.get("origin") ?? "").host === req.headers.get("host")
    );
  } catch {
    return false;
  }
}

/** middleware.ts decides who may connect. */
export async function GET(req: NextRequest) {
  if (req.headers.get("upgrade")?.toLowerCase() !== "websocket")
    return NextResponse.json(
      { error: "Expected a WebSocket connection" },
      { status: 426 },
    );
  if (!sameOrigin(req))
    return NextResponse.json({ error: "Wrong origin" }, { status: 403 });
  try {
    return await upgradeWebSocket(
      (socket) => {
        const visitor = room.join({
          send: (text) => {
            if (socket.readyState === socket.OPEN) socket.send(text);
          },
          close: (code, reason) => socket.close(code, reason),
        });
        if (!visitor) return;
        // A phone that loses signal never says goodbye.
        let alive = true;
        const check = setInterval(() => {
          if (!alive) return socket.terminate();
          alive = false;
          socket.ping();
        }, CHECK_MS);
        socket.on("pong", () => (alive = true));
        socket.on("message", (data) => visitor.receive(data.toString()));
        socket.on("error", () => socket.terminate());
        socket.on("close", () => {
          clearInterval(check);
          visitor.leave();
        });
      },
      { maxPayload: 256 },
    );
  } catch (error) {
    getPostHogServer()?.captureException(error);
    return NextResponse.json(
      { error: "Live visitors are not available here" },
      { status: 503 },
    );
  }
}
