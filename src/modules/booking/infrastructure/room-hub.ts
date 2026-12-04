import "server-only";
import {
  INITIAL_ROOM_PLAYBACK,
  type RoomPlayback,
} from "@/modules/booking/domain/room-playback";

/**
 * Live state of every open session room, in this process's memory, plus
 * the open event streams to notify. Enough for one long-running server
 * (Railway, PENDING.md #14). Several instances would need a shared channel
 * (Postgres LISTEN/NOTIFY or Supabase Realtime) behind the same functions.
 * After a restart a room starts again paused at its first track, and the
 * browsers reconnect on their own.
 */
type Room = { state: RoomPlayback; listeners: Set<Listener> };
type Listener = (state: RoomPlayback) => void;

const rooms = new Map<number, Room>();

function roomFor(bookingId: number): Room {
  let room = rooms.get(bookingId);
  if (!room) {
    room = { state: INITIAL_ROOM_PLAYBACK, listeners: new Set() };
    rooms.set(bookingId, room);
  }
  return room;
}

export function getRoomPlayback(bookingId: number): RoomPlayback {
  return roomFor(bookingId).state;
}

/** Stores the new state and tells every open stream, if it changed. */
export function setRoomPlayback(bookingId: number, next: RoomPlayback): void {
  const room = roomFor(bookingId);
  if (room.state === next) return;
  room.state = next;
  for (const listener of room.listeners) listener(next);
}

export function subscribeToRoom(
  bookingId: number,
  listener: Listener,
): () => void {
  const room = roomFor(bookingId);
  room.listeners.add(listener);
  // The room itself is kept (a few bytes) so a client who reloads or
  // comes back finds the music where it was.
  return () => {
    room.listeners.delete(listener);
  };
}
