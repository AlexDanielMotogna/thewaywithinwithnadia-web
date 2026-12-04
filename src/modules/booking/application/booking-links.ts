import "server-only";
import { getPathname } from "@/i18n/navigation";
import { env } from "@/lib/env";
import { createManageToken } from "@/modules/booking/application/manage-token";
import { createRoomToken } from "@/modules/booking/application/room-token";
import type { EmailLocale } from "@/modules/booking/application/booking-emails";

// Absolute links for emails, built from the localized pathnames (no
// string-concatenated routes, ENGINEERING.md §3).

function absolute(pathname: string): URL {
  return new URL(pathname, env.NEXT_PUBLIC_SITE_URL);
}

export function manageBookingUrl(booking: {
  id: number;
  startsAt: Date;
  locale: EmailLocale;
}): string {
  const url = absolute(
    getPathname({ href: "/book/manage", locale: booking.locale }),
  );
  url.searchParams.set("token", createManageToken(booking));
  return url.toString();
}

export function bookUrl(locale: EmailLocale): string {
  return absolute(getPathname({ href: "/book", locale })).toString();
}

export function adminBookingUrl(bookingId: number): string {
  return absolute(
    `/admin/collections/bookings/${String(bookingId)}`,
  ).toString();
}

/** The client's private session-room link (Phase 11). */
export function sessionRoomUrl(
  booking: {
    id: number;
    startsAt: Date;
    durationMin: number;
    locale: EmailLocale;
  },
  secret: string,
): string {
  const url = absolute(
    getPathname({ href: "/session", locale: booking.locale }),
  );
  url.searchParams.set("token", createRoomToken(booking, secret));
  return url.toString();
}

/** Nadia's side of the same room; only works while logged in to the admin. */
export function hostRoomUrl(bookingId: number, locale: EmailLocale): string {
  const url = absolute(getPathname({ href: "/session", locale }));
  url.searchParams.set("booking", String(bookingId));
  return url.toString();
}
