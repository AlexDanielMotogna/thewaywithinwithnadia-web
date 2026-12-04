import type { CollectionConfig, Validate } from "payload";
import { checkStartTime } from "@/modules/booking/pure";
import { enforceBookingStatus } from "@/payload/hooks/enforce-booking-status";
import {
  queueBookingJobsAfterChange,
  queueBookingJobsAfterDelete,
} from "@/payload/hooks/queue-booking-jobs";

function toDate(value: Date | string | null | undefined): Date | null {
  return value ? new Date(value) : null;
}

// Runs on every write, admin and website alike (the website only offers
// future slots, so it never trips).
const validateStartsAt: Validate<Date | string> = (
  value,
  { previousValue },
) => {
  const startsAt = toDate(value);
  if (!startsAt) return "Choose a date and time.";
  const checked = checkStartTime({
    startsAt,
    previous: toDate(previousValue),
    now: new Date(),
  });
  if (checked.ok) return true;
  switch (checked.error) {
    case "in_the_past":
      return "This time has already passed. Choose a time in the future.";
    case "invalid":
      return "Choose a valid date and time.";
    default: {
      const unhandled: never = checked.error;
      return String(unhandled);
    }
  }
};

// Status set matches the state machine in ENGINEERING.md §5.4. The
// `beforeChange` guard runs the same state machine on every write, admin
// edits included. The exclusion constraint preventing double-booking lives
// in a hand-written migration (ENGINEERING.md §5.3).
export const Bookings: CollectionConfig = {
  slug: "bookings",
  admin: {
    useAsTitle: "clientName",
    defaultColumns: ["clientName", "service", "startsAt", "status"],
  },
  access: {
    // No public create/read: the real booking flow (Phase 5) goes through a
    // validated Server Action using Payload's Local API, which bypasses
    // `access` by default — this only governs direct REST/GraphQL/admin use.
    read: ({ req }) => Boolean(req.user),
    create: ({ req }) => Boolean(req.user),
    update: ({ req }) => Boolean(req.user),
    delete: ({ req }) => Boolean(req.user),
  },
  hooks: {
    beforeChange: [enforceBookingStatus],
    afterChange: [queueBookingJobsAfterChange],
    afterDelete: [queueBookingJobsAfterDelete],
  },
  fields: [
    { name: "clientName", type: "text", required: true },
    { name: "clientEmail", type: "email", required: true },
    { name: "clientPhone", type: "text" },
    {
      name: "service",
      type: "relationship",
      relationTo: "services",
      required: true,
    },
    {
      name: "startsAt",
      type: "date",
      required: true,
      validate: validateStartsAt,
      admin: {
        // Payload's default picker is day-only: the time could not be set.
        date: {
          pickerAppearance: "dayAndTime",
          timeIntervals: 15,
          displayFormat: "d MMM yyyy, HH:mm",
        },
        description:
          "Shown in your browser's timezone. Cannot be set to a time that " +
          "has already passed.",
      },
    },
    {
      name: "durationMin",
      type: "number",
      required: true,
      admin: {
        description: "Snapshot of the service duration at booking time.",
      },
    },
    {
      name: "bufferMin",
      type: "number",
      required: true,
      defaultValue: 15,
      admin: {
        description:
          "Snapshot of BookingSettings.bufferMin at booking time. A DB " +
          "trigger uses it to maintain 'blocked_until', which backs the " +
          "double-booking exclusion constraint (ENGINEERING.md §5.3) — do " +
          "not rename without updating that migration.",
      },
    },
    {
      name: "mode",
      type: "select",
      required: true,
      options: [
        { label: "Online", value: "online" },
        { label: "In person", value: "in_person" },
      ],
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "pending",
      options: [
        { label: "Pending", value: "pending" },
        { label: "Confirmed", value: "confirmed" },
        { label: "Rescheduled", value: "rescheduled" },
        { label: "Cancelled", value: "cancelled" },
        { label: "Completed", value: "completed" },
        { label: "No-show", value: "no_show" },
      ],
    },
    { name: "meetingUrl", type: "text" },
    {
      name: "calendarEventId",
      type: "text",
      admin: { description: "Idempotency key for the calendar-sync job." },
    },
    {
      name: "locale",
      type: "select",
      required: true,
      defaultValue: "en",
      options: [
        { label: "English", value: "en" },
        { label: "Deutsch", value: "de" },
      ],
      admin: { description: "Language the client booked in; emails use it." },
    },
    // Idempotency markers for the notification jobs (ENGINEERING.md §5.5):
    // each one is set once its email went out, so a retry never resends it.
    { name: "confirmationSentAt", type: "date" },
    { name: "ownerNotifiedAt", type: "date" },
    { name: "cancellationSentAt", type: "date" },
    { name: "notes", type: "textarea" },
    {
      name: "priceAmount",
      type: "number",
      admin: { description: "Snapshot of the price at booking time." },
    },
    { name: "currency", type: "text", defaultValue: "EUR" },
    // Phase 11 — every booking has a session room with music.
    {
      type: "collapsible",
      label: "Session room",
      admin: { initCollapsed: false },
      fields: [
        {
          name: "roomLinks",
          type: "ui",
          admin: {
            components: {
              Field: "@/payload/components/SessionRoomLinks#SessionRoomLinks",
            },
          },
        },
        {
          name: "roomNotes",
          type: "textarea",
          admin: {
            description:
              "Shown to the client in the session room (e.g. what to prepare).",
          },
        },
        {
          name: "roomPlaylist",
          type: "relationship",
          relationTo: "tracks",
          hasMany: true,
          admin: {
            description:
              "Leave empty to use the default playlist (Globals → Session room).",
          },
        },
      ],
    },
  ],
};
