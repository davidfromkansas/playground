/**
 * Everyone walking through Latchkey right now. Positions live in memory only
 * and are gone when the visitor leaves; nothing identifies who they are.
 */

/** x and y in metres on the floor plan, then the view direction in radians. */
export type Pose = [x: number, y: number, yaw: number, pitch: number];

/** The part of a WebSocket this module needs, so it can be tested without one. */
export interface Connection {
  send(text: string): void;
  close(code?: number, reason?: string): void;
}

interface Visitor {
  id: number;
  connection: Connection;
  /** null while the visitor is looking at the building from outside. */
  pose: Pose | null;
  changed: boolean;
  received: number;
}

const TICK_MS = 100;
const MAX_VISITORS = 60;
/** The page sends 10 a second; far more than that is not the page. */
const MAX_MESSAGES_PER_SECOND = 40;

const within = (value: number, low: number, high: number) =>
  value >= low && value <= high;

/** undefined when the message is not a position the page could have sent. */
export function parsePose(text: string): Pose | null | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (value === null) return null;
  if (
    !Array.isArray(value) ||
    value.length !== 4 ||
    !value.every((part) => typeof part === "number" && Number.isFinite(part))
  )
    return undefined;
  const [x, y, yaw, pitch] = value as Pose;
  if (!within(x, -3, 5) || !within(y, -1, 8) || !within(pitch, -1.6, 1.6))
    return undefined;
  const round = (part: number) => Math.round(part * 1000) / 1000;
  return [round(x), round(y), round(yaw % (2 * Math.PI)), round(pitch)];
}

export class Room {
  private visitors = new Map<number, Visitor>();
  private left: number[] = [];
  private nextId = 1;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;

  /** Returns null when the room is full. */
  join(connection: Connection) {
    if (this.visitors.size >= MAX_VISITORS) {
      connection.close(1013, "Room is full");
      return null;
    }
    const visitor: Visitor = {
      id: this.nextId++,
      connection,
      pose: null,
      changed: false,
      received: 0,
    };
    const here = [...this.visitors.values()].flatMap(({ id, pose }) =>
      pose ? [[id, ...pose]] : [],
    );
    this.visitors.set(visitor.id, visitor);
    // The first message is everyone, so a page that reconnects starts clean.
    connection.send(JSON.stringify({ all: here }));
    this.timer ??= setInterval(() => this.tick(), TICK_MS);
    return {
      receive: (text: string) => {
        if (++visitor.received > MAX_MESSAGES_PER_SECOND) {
          connection.close(1008, "Too many messages");
          this.leave(visitor.id);
          return;
        }
        const pose = parsePose(text);
        if (pose === undefined || !this.visitors.has(visitor.id)) return;
        visitor.pose = pose;
        visitor.changed = true;
      },
      leave: () => this.leave(visitor.id),
    };
  }

  private leave(id: number) {
    if (!this.visitors.delete(id)) return;
    this.left.push(id);
    if (this.visitors.size) return;
    this.left = [];
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Sends everything that changed since the last tick in one message. */
  private tick() {
    const everyone = [...this.visitors.values()];
    if (++this.ticks % (1000 / TICK_MS) === 0)
      for (const visitor of everyone) visitor.received = 0;
    const changed = everyone.filter((visitor) => visitor.changed);
    const gone = this.left;
    this.left = [];
    for (const visitor of changed) visitor.changed = false;
    if (!changed.length && !gone.length) return;
    for (const { id, connection } of everyone) {
      const others = changed.filter((visitor) => visitor.id !== id);
      const moved = others.flatMap((v) => (v.pose ? [[v.id, ...v.pose]] : []));
      const away = gone.concat(others.filter((v) => !v.pose).map((v) => v.id));
      if (!moved.length && !away.length) continue;
      connection.send(
        JSON.stringify({
          ...(moved.length && { moved }),
          ...(away.length && { gone: away }),
        }),
      );
    }
  }
}
