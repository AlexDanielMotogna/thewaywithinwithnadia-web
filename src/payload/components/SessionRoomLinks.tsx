import type { UIFieldServerProps } from "payload";
import { hostRoomUrl, sessionRoomUrl } from "@/modules/booking";
import { roomClosesAt } from "@/modules/booking/pure";

const box = {
  border: "1px solid var(--theme-elevation-150)",
  borderRadius: "4px",
  padding: "1rem 1.25rem",
  marginBottom: "1.5rem",
  display: "flex",
  flexDirection: "column",
  gap: "0.75rem",
} as const;

/** Read at request time: this admin field is rendered per request. */
function hasPassed(moment: Date): boolean {
  return moment.getTime() <= Date.now();
}

/**
 * On each booking: open the session room as host, and the client's own
 * link (the same one the confirmation email contains) to copy if needed.
 */
export async function SessionRoomLinks({ id, payload }: UIFieldServerProps) {
  const bookingId = Number(id);
  if (!Number.isInteger(bookingId) || bookingId <= 0) {
    return (
      <div style={box}>
        <p style={{ margin: 0 }}>
          Save the booking first: the session room is created with it.
        </p>
      </div>
    );
  }

  const booking = await payload.findByID({
    collection: "bookings",
    id: bookingId,
    depth: 0,
  });
  const startsAt = new Date(booking.startsAt);
  const closesAt = roomClosesAt({
    startsAt,
    durationMin: booking.durationMin,
  });
  const closed = hasPassed(closesAt);
  const clientUrl = sessionRoomUrl(
    {
      id: booking.id,
      startsAt,
      durationMin: booking.durationMin,
      locale: booking.locale,
    },
    payload.secret,
  );

  return (
    <div style={box}>
      <p style={{ margin: 0 }}>
        Every booking has its own session room with your notes and music. You
        control the music; a pause by you or the client pauses it for both.
      </p>
      {closed ? (
        <p style={{ margin: 0, fontWeight: 600 }}>
          This session is over: the client&apos;s link stopped working on{" "}
          {closesAt.toUTCString()} (2 hours after the session ended). You can
          still open the room yourself.
        </p>
      ) : null}
      <div>
        <a
          className="btn btn--style-primary btn--size-small"
          href={hostRoomUrl(booking.id, booking.locale)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open session room
        </a>
      </div>
      <label
        style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}
      >
        <span>Client&apos;s link (already in the confirmation email):</span>
        <input
          readOnly
          value={clientUrl}
          style={{ width: "100%", fontFamily: "monospace", fontSize: "0.8rem" }}
        />
      </label>
    </div>
  );
}
