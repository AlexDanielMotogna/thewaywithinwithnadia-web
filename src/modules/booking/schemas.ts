import { z } from "zod";

export const bookingFormSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  startsAt: z.iso.datetime(),
  mode: z.enum(["online", "in_person"]),
  // Language of the page the client booked on; their emails use it.
  locale: z.enum(["en", "de"]),
  clientName: z.string().trim().min(1).max(200),
  clientEmail: z.email(),
  clientPhone: z.string().trim().max(50).optional(),
  // LEGAL.md §4.3.2 — never collect health/special-category data here; the
  // UI must show a "please don't share health information" hint and this
  // field must never be required.
  notes: z.string().trim().max(2000).optional(),
});

export type BookingFormValues = z.infer<typeof bookingFormSchema>;

export const getAvailableSlotsInputSchema = z.object({
  serviceId: z.coerce.number().int().positive(),
  from: z.iso.datetime(),
  to: z.iso.datetime(),
});

export type GetAvailableSlotsInput = z.infer<
  typeof getAvailableSlotsInputSchema
>;

export const rescheduleBookingInputSchema = z.object({
  bookingId: z.coerce.number().int().positive(),
  newStartsAt: z.iso.datetime(),
});

export type RescheduleBookingInput = z.infer<
  typeof rescheduleBookingInputSchema
>;

export const manageBookingInputSchema = z.object({
  token: z.string().min(1).max(500),
});

export const rescheduleManagedBookingInputSchema =
  manageBookingInputSchema.extend({
    newStartsAt: z.iso.datetime(),
  });

// Session room commands (Phase 11), as posted by the room page.
export const roomCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("play") }),
  z.object({ type: z.literal("pause") }),
  z.object({ type: z.literal("next") }),
  z.object({ type: z.literal("previous") }),
  z.object({ type: z.literal("select"), trackIndex: z.number().int().min(0) }),
  z.object({ type: z.literal("ended"), trackIndex: z.number().int().min(0) }),
]);
