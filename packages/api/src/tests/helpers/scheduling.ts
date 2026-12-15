import { eq } from "drizzle-orm";
import { db } from "@cogito-app/db";
import { booking, bookingSession } from "@cogito-app/db/schema";
import { LATE_CANCEL_THRESHOLD_MS } from "../../shared/constants";

export const HOUR_MS = 60 * 60 * 1000;

export function hoursFromNow(hours: number) {
  return new Date(Date.now() + hours * HOUR_MS);
}

/** A start time safely before the cancellation/reschedule cutoff. */
export function outsideCancellationCutoff(extraHours = 6) {
  return new Date(Date.now() + LATE_CANCEL_THRESHOLD_MS + extraHours * HOUR_MS);
}

/** A start time safely inside the cancellation/reschedule cutoff. */
export function insideCancellationCutoff(beforeHours = 2) {
  return new Date(
    Date.now() + LATE_CANCEL_THRESHOLD_MS - beforeHours * HOUR_MS,
  );
}

export async function moveBookingStart(bookingId: string, startAt: Date) {
  const [current] = await db
    .select({
      scheduledStartAt: booking.scheduledStartAt,
      scheduledEndAt: booking.scheduledEndAt,
    })
    .from(booking)
    .where(eq(booking.id, bookingId))
    .limit(1);
  if (!current) throw new Error(`Booking ${bookingId} not found`);
  const duration =
    current.scheduledEndAt.getTime() - current.scheduledStartAt.getTime();
  await db
    .update(booking)
    .set({
      scheduledStartAt: startAt,
      scheduledEndAt: new Date(startAt.getTime() + duration),
    })
    .where(eq(booking.id, bookingId));
}

export async function moveBookingSessionStart(
  sessionId: string,
  startAt: Date,
) {
  const [current] = await db
    .select({
      scheduledStartAt: bookingSession.scheduledStartAt,
      scheduledEndAt: bookingSession.scheduledEndAt,
    })
    .from(bookingSession)
    .where(eq(bookingSession.id, sessionId))
    .limit(1);
  if (!current) throw new Error(`Booking session ${sessionId} not found`);
  const duration =
    current.scheduledEndAt.getTime() - current.scheduledStartAt.getTime();
  await db
    .update(bookingSession)
    .set({
      scheduledStartAt: startAt,
      scheduledEndAt: new Date(startAt.getTime() + duration),
    })
    .where(eq(bookingSession.id, sessionId));
}
