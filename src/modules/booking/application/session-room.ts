import "server-only";
import config from "@payload-config";
import { getPayload } from "payload";
import type { Result } from "@/lib/result";
import { serviceIdOf } from "@/modules/booking/application/booking-email-facts";
import {
  createRoomToken,
  readRoomToken,
} from "@/modules/booking/application/room-token";
import {
  applyRoomCommand,
  type RoomCommand,
  type RoomCommandError,
  type RoomPlayback,
  type RoomRole,
} from "@/modules/booking/domain/room-playback";
import { isActiveBooking } from "@/modules/booking/domain/state-machine";
import { getBookingSettings } from "@/modules/booking/infrastructure/get-booking-settings";
import { getServiceById } from "@/modules/booking/infrastructure/get-service";
import {
  getRoomPlayback,
  setRoomPlayback,
} from "@/modules/booking/infrastructure/room-hub";
import type { Booking, Track } from "@/payload-types";

// Session room (Phase 11): the page a client opens from the confirmation
// email, and Nadia opens from the booking in the admin. Who is asking is
// checked on every request: the admin login makes you the host, the signed
// link a guest of exactly one booking.

export type RoomAccessError = "invalid_link" | "not_active";

export interface RoomTrack {
  title: string;
  artist: string | null;
  /** Includes the room token: track files are not public. */
  url: string;
}

export interface SessionRoomView {
  bookingId: number;
  role: RoomRole;
  /** Room token for the music and the live channel. */
  token: string;
  clientName: string;
  serviceName: string;
  startsAt: string;
  durationMin: number;
  timezone: string;
  mode: "online" | "in_person";
  meetingUrl: string | null;
  welcome: string | null;
  notes: string | null;
  tracks: RoomTrack[];
}

async function payloadInstance() {
  return getPayload({ config });
}

async function findBooking(id: number): Promise<Booking | null> {
  const payload = await payloadInstance();
  try {
    return await payload.findByID({ collection: "bookings", id, depth: 1 });
  } catch {
    return null;
  }
}

/** Host if logged in to the admin, guest if the link names this booking. */
export async function authorizeRoom(input: {
  bookingId: number;
  token: string | null;
  headers: Headers;
}): Promise<Result<RoomRole, RoomAccessError>> {
  const payload = await payloadInstance();
  const { user } = await payload.auth({ headers: input.headers });
  if (user) return { ok: true, value: "host" };
  if (!input.token) return { ok: false, error: "invalid_link" };
  const id = readRoomToken(input.token, payload.secret, new Date());
  if (!id.ok || id.value !== input.bookingId) {
    return { ok: false, error: "invalid_link" };
  }
  return { ok: true, value: "guest" };
}

/**
 * Who opens the room page: a client with the link from the email
 * (`?token=`), or Nadia from the admin (`?booking=`, needs her login).
 */
export async function enterSessionRoom(input: {
  token: string | null;
  bookingParam: string | null;
  headers: Headers;
}): Promise<
  Result<{ bookingId: number; role: RoomRole; token: string }, RoomAccessError>
> {
  const payload = await payloadInstance();
  if (input.token) {
    const id = readRoomToken(input.token, payload.secret, new Date());
    if (!id.ok) return { ok: false, error: "invalid_link" };
    const role = await authorizeRoom({
      bookingId: id.value,
      token: input.token,
      headers: input.headers,
    });
    if (!role.ok) return role;
    return {
      ok: true,
      value: { bookingId: id.value, role: role.value, token: input.token },
    };
  }

  const bookingId = Number(input.bookingParam);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return { ok: false, error: "invalid_link" };
  }
  const { user } = await payload.auth({ headers: input.headers });
  if (!user) return { ok: false, error: "invalid_link" };
  const booking = await findBooking(bookingId);
  if (!booking) return { ok: false, error: "invalid_link" };
  return {
    ok: true,
    value: {
      bookingId,
      role: "host",
      token: createRoomToken(
        {
          id: bookingId,
          startsAt: new Date(booking.startsAt),
          durationMin: booking.durationMin,
        },
        payload.secret,
      ),
    },
  };
}

function isTrack(value: number | Track | null | undefined): value is Track {
  return typeof value === "object" && value !== null;
}

async function playlistOf(booking: Booking): Promise<Track[]> {
  const playable = (list: (number | Track)[] | null | undefined) =>
    (list ?? []).filter(isTrack).filter((track) => Boolean(track.url));
  const own = playable(booking.roomPlaylist);
  if (own.length > 0) return own;
  const payload = await payloadInstance();
  const settings = await payload.findGlobal({
    slug: "session-room-settings",
    depth: 1,
  });
  return playable(settings.defaultPlaylist);
}

async function welcomeText(locale: "en" | "de"): Promise<string | null> {
  const payload = await payloadInstance();
  const settings = await payload.findGlobal({
    slug: "session-room-settings",
    depth: 0,
    locale,
  });
  return settings.welcome ?? null;
}

/**
 * Everything the room page shows. `token` is the guest's link token, or
 * for the host a fresh one (the music URLs need it either way).
 */
export async function loadSessionRoom(input: {
  bookingId: number;
  role: RoomRole;
  token: string;
  locale: "en" | "de";
}): Promise<Result<SessionRoomView, RoomAccessError>> {
  const booking = await findBooking(input.bookingId);
  if (!booking) return { ok: false, error: "invalid_link" };
  if (!isActiveBooking(booking.status)) {
    return { ok: false, error: "not_active" };
  }

  const [service, settings, tracks, welcome] = await Promise.all([
    getServiceById(serviceIdOf(booking)),
    getBookingSettings(),
    playlistOf(booking),
    welcomeText(input.locale),
  ]);

  const query = `room=${encodeURIComponent(input.token)}`;
  return {
    ok: true,
    value: {
      bookingId: booking.id,
      role: input.role,
      token: input.token,
      clientName: booking.clientName,
      serviceName: service?.name ?? "",
      startsAt: booking.startsAt,
      durationMin: booking.durationMin,
      timezone: settings.timezone,
      mode: booking.mode,
      meetingUrl: booking.meetingUrl ?? null,
      welcome,
      notes: booking.roomNotes ?? null,
      tracks: tracks.map((track) => ({
        title: track.title,
        artist: track.artist ?? null,
        url: `${track.url ?? ""}${track.url?.includes("?") ? "&" : "?"}${query}`,
      })),
    },
  };
}

/** Applies a play/pause/track command and notifies everyone in the room. */
export async function sendRoomCommand(input: {
  bookingId: number;
  role: RoomRole;
  command: RoomCommand;
}): Promise<Result<RoomPlayback, RoomCommandError | RoomAccessError>> {
  const booking = await findBooking(input.bookingId);
  if (!booking) return { ok: false, error: "invalid_link" };
  if (!isActiveBooking(booking.status)) {
    return { ok: false, error: "not_active" };
  }
  const tracks = await playlistOf(booking);
  const next = applyRoomCommand(
    getRoomPlayback(input.bookingId),
    input.command,
    {
      role: input.role,
      trackCount: tracks.length,
      now: Date.now(),
    },
  );
  if (!next.ok) return next;
  setRoomPlayback(input.bookingId, next.value);
  return next;
}
