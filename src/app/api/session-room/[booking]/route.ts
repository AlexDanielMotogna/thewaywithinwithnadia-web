import { handleRoomCommand, handleRoomEvents } from "@/modules/booking";

// Session room live channel (Phase 11). GET: event stream of the shared
// music state. POST: a play/pause/track command. Both in one route so they
// share the same in-memory room hub. Reading `request` keeps them dynamic.

export async function GET(
  request: Request,
  { params }: RouteContext<"/api/session-room/[booking]">,
) {
  const { booking } = await params;
  return handleRoomEvents(request, booking);
}

export async function POST(
  request: Request,
  { params }: RouteContext<"/api/session-room/[booking]">,
) {
  const { booking } = await params;
  return handleRoomCommand(request, booking);
}
