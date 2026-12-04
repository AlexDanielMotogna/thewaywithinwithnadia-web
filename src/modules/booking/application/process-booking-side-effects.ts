import "server-only";
import { getMailer } from "@/integrations/email/container";
import { loadCalendar } from "@/modules/calendar";
import {
  clientConfirmationEmail,
  ownerMeetingLinkMissingEmail,
  ownerNewBookingEmail,
  type BookingEmailFacts,
} from "@/modules/booking/application/booking-emails";
import { loadBookingEmailFacts } from "@/modules/booking/application/booking-email-facts";
import {
  adminBookingUrl,
  manageBookingUrl,
  sessionRoomUrl,
} from "@/modules/booking/application/booking-links";
import { confirmationTiming } from "@/modules/booking/domain/confirmation-timing";
import { isActiveBooking } from "@/modules/booking/domain/state-machine";
import { calendarEventKey } from "@/modules/booking/infrastructure/calendar-event-key";
import { getBookingById } from "@/modules/booking/infrastructure/get-booking";
import { getBookingSettings } from "@/modules/booking/infrastructure/get-booking-settings";
import { getOwnerEmail } from "@/modules/booking/infrastructure/get-owner-email";
import { getTokenSecret } from "@/modules/booking/infrastructure/get-token-secret";
import {
  markCalendarSynced,
  markConfirmationSent,
  markOwnerNotified,
} from "@/modules/booking/infrastructure/update-booking-side-effects";
import type { Booking } from "@/payload-types";

/**
 * The booking write itself already committed (ENGINEERING.md §5.5) — this
 * runs afterwards, as a Payload job (see `src/payload/jobs`), never inline
 * in the request that created the booking. Idempotent: each step checks
 * its own stored marker (`calendarEventId`, `meetingUrl`,
 * `confirmationSentAt`, `ownerNotifiedAt`) and skips if already done, so a
 * retry can never create a duplicate calendar event or send a duplicate
 * email. Throws when a step failed or is still waiting, so the job is
 * retried; steps that already succeeded are skipped.
 * `notifyOwner` is false when Nadia created the booking herself in the
 * admin: she gets no "new booking" email about her own action.
 */
export async function processBookingSideEffects(input: {
  bookingId: number;
  notifyOwner: boolean;
}): Promise<void> {
  const booking = await getBookingById(input.bookingId);
  if (!booking) return;
  // Cancelled before the job ran: no calendar event, no emails.
  if (!isActiveBooking(booking.status)) return;

  const settings = await getBookingSettings();
  const facts = await loadBookingEmailFacts(booking, settings.timezone);
  const failures: string[] = [];

  // An online event without its Meet link is asked for again: the event id
  // is fixed per booking, so the adapter finds the existing event (HTTP
  // 409) and returns its link once Google has provisioned it.
  const missingMeet = booking.mode === "online" && !booking.meetingUrl;
  if (!booking.calendarEventId || missingMeet) {
    const calendar = await loadCalendar();
    const result = await calendar.createEvent({
      eventKey: calendarEventKey(booking.id),
      timezone: settings.timezone,
      title: `${facts.serviceName} — ${booking.clientName}`,
      description: [
        booking.clientEmail,
        booking.clientPhone ?? "",
        booking.notes ?? "",
      ]
        .filter(Boolean)
        .join("\n"),
      start: facts.startsAt,
      end: new Date(facts.startsAt.getTime() + booking.durationMin * 60_000),
      attendeeEmail: booking.clientEmail,
      withMeet: booking.mode === "online",
    });

    if (result.ok) {
      facts.meetingUrl = result.value.meetUrl;
      await markCalendarSynced(booking.id, {
        calendarEventId: result.value.eventId,
        meetingUrl: result.value.meetUrl,
      });
    } else {
      // The emails below still run; the retry only redoes this step.
      failures.push("calendar");
    }
  }

  const ownerEmail = await getOwnerEmail();

  if (!booking.confirmationSentAt) {
    const failure = await confirmClient({
      booking,
      facts,
      ownerEmail,
      changeNoticeHours: settings.clientChangeNoticeHours,
    });
    if (failure) failures.push(failure);
  }

  if (input.notifyOwner && !booking.ownerNotifiedAt) {
    if (ownerEmail) {
      const sent = await getMailer().send(
        ownerNewBookingEmail({
          facts,
          ownerEmail,
          adminUrl: adminBookingUrl(booking.id),
        }),
      );
      if (sent.ok) await markOwnerNotified(booking.id, new Date());
      else failures.push("owner notification");
    } else {
      // Not a failure worth retrying: there is nobody to notify until an
      // email is set in Site Settings. The booking is in the admin anyway.
      console.warn("No Site Settings email, owner not notified", booking.id);
    }
  }

  if (failures.length > 0) {
    throw new Error(
      `Booking ${String(booking.id)} side effects failed: ${failures.join(", ")}`,
    );
  }
}

/**
 * Sends the client's confirmation once it may go out (confirmation-timing.ts):
 * an online session waits a bounded time for its video link. Returns what
 * is still outstanding, or null when the confirmation was sent.
 */
async function confirmClient(input: {
  booking: Booking;
  facts: BookingEmailFacts;
  ownerEmail: string | null;
  changeNoticeHours: number;
}): Promise<string | null> {
  const { booking, facts, ownerEmail } = input;
  const mailer = getMailer();
  const timing = confirmationTiming({
    mode: booking.mode,
    hasMeetingUrl: Boolean(facts.meetingUrl),
    bookedAt: new Date(booking.createdAt),
    now: new Date(),
  });

  switch (timing) {
    case "wait_for_meeting_link":
      return "confirmation waiting for the video link";
    case "send_without_meeting_link":
      // Nadia first, the client last: if her alert fails, the retry
      // repeats it before the client's email, never the client's email.
      // Sent even for bookings she made herself: she has to act on it.
      if (ownerEmail) {
        const alerted = await mailer.send(
          ownerMeetingLinkMissingEmail({
            facts,
            ownerEmail,
            adminUrl: adminBookingUrl(booking.id),
          }),
        );
        if (!alerted.ok) return "owner video-link alert";
      }
      break;
    case "send":
      break;
    default: {
      const unhandled: never = timing;
      return String(unhandled);
    }
  }

  const sent = await mailer.send(
    clientConfirmationEmail({
      facts,
      manageUrl: manageBookingUrl({
        id: booking.id,
        startsAt: facts.startsAt,
        locale: booking.locale,
      }),
      roomUrl: sessionRoomUrl(
        {
          id: booking.id,
          startsAt: facts.startsAt,
          durationMin: booking.durationMin,
          locale: booking.locale,
        },
        await getTokenSecret(),
      ),
      changeNoticeHours: input.changeNoticeHours,
      ownerEmail,
    }),
  );
  if (!sent.ok) return "confirmation email";
  await markConfirmationSent(booking.id, new Date());
  return null;
}
