import "server-only";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  authorizeRoom,
  sendRoomCommand,
} from "@/modules/booking/application/session-room";
import type { RoomPlayback } from "@/modules/booking/domain/room-playback";
import {
  getRoomPlayback,
  subscribeToRoom,
} from "@/modules/booking/infrastructure/room-hub";
import { roomCommandSchema } from "@/modules/booking/schemas";

// HTTP side of the session room's live channel: one GET stream of state
// changes (Server-Sent Events) per open room page, and POSTed commands.

const HEARTBEAT_MS = 20_000;

function parseBookingId(raw: string): number | null {
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : null;
}

function json(status: number, body: unknown): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function authorize(request: Request, rawId: string) {
  const bookingId = parseBookingId(rawId);
  if (bookingId === null) return null;
  const token = new URL(request.url).searchParams.get("token");
  const role = await authorizeRoom({
    bookingId,
    token,
    headers: request.headers,
  });
  return role.ok ? { bookingId, role: role.value } : null;
}

/** Each message: the room state plus the server clock, to sync playback. */
function eventFor(state: RoomPlayback): string {
  return `data: ${JSON.stringify({ state, serverNow: Date.now() })}\n\n`;
}

export async function handleRoomEvents(
  request: Request,
  rawId: string,
): Promise<Response> {
  const access = await authorize(request, rawId);
  if (!access) return json(403, { error: "invalid_link" });

  const encoder = new TextEncoder();
  // Replaced in start(), once there is something to clean up.
  let cleanup: () => void = () => {
    /* nothing yet */
  };

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      send(eventFor(getRoomPlayback(access.bookingId)));
      const unsubscribe = subscribeToRoom(access.bookingId, (state) => {
        send(eventFor(state));
      });
      // Comment lines keep proxies from closing an idle connection.
      const heartbeat = setInterval(() => {
        send(": keep-alive\n\n");
      }, HEARTBEAT_MS);
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function handleRoomCommand(
  request: Request,
  rawId: string,
): Promise<Response> {
  const access = await authorize(request, rawId);
  if (!access) return json(403, { error: "invalid_link" });
  if (
    !checkRateLimit(`room:${String(access.bookingId)}:${access.role}`, {
      max: 30,
      windowMs: 10_000,
    })
  ) {
    return json(429, { error: "too_many_requests" });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "invalid" });
  }
  const command = roomCommandSchema.safeParse(body);
  if (!command.success) return json(400, { error: "invalid" });

  const result = await sendRoomCommand({
    bookingId: access.bookingId,
    role: access.role,
    command: command.data,
  });
  if (!result.ok) {
    const status = result.error === "forbidden" ? 403 : 409;
    return json(status, { error: result.error });
  }
  return json(200, { state: result.value });
}
