import type { BookingErrorCode, DomainIssue, Result } from "../errors";
import { getSessionStatus, type SessionSource, type SessionTiming } from "../sessions/status";
import { formatHours } from "../schedule/types";
import { MINUTE_MS } from "../time/zoned";

export interface LedgerSession extends SessionTiming {
  /** Late-cancellation charge stored on a cancelled session (BR-22); 0 otherwise. */
  readonly chargedMinutes?: number;
  readonly source?: SessionSource;
}

/** Every figure is in whole minutes so no rounding error builds up (BR-22 note). */
export interface HoursLedger {
  readonly purchasedMinutes: number;
  /** BR-14: non-cancelled sessions that have ended. */
  readonly completedMinutes: number;
  /** BR-15: non-cancelled sessions that have not ended, including one in progress. */
  readonly scheduledMinutes: number;
  /** Time consumed by late cancellations (BR-22). */
  readonly lateCancellationMinutes: number;
  /** Uncharged time of cancelled sessions, returned to the balance (BR-16). */
  readonly returnedMinutes: number;
  /** BR-16: purchased − completed − late cancellations − scheduled. Never below 0 when BR-17 holds. */
  readonly availableMinutes: number;
}

function durationMinutes(session: SessionTiming): number {
  return Math.round((session.endsAt.getTime() - session.startsAt.getTime()) / MINUTE_MS);
}

export function computeLedger(
  purchasedMinutes: number,
  sessions: readonly LedgerSession[],
  now: Date,
): HoursLedger {
  let completed = 0;
  let scheduled = 0;
  let late = 0;
  let returned = 0;

  for (const session of sessions) {
    const minutes = durationMinutes(session);
    const status = getSessionStatus(session, now);
    if (status === "CANCELLED") {
      const charged = Math.min(session.chargedMinutes ?? 0, minutes);
      late += charged;
      returned += minutes - charged;
    } else if (status === "COMPLETED") {
      completed += minutes;
    } else {
      scheduled += minutes;
    }
  }

  return {
    purchasedMinutes,
    completedMinutes: completed,
    scheduledMinutes: scheduled,
    lateCancellationMinutes: late,
    returnedMinutes: returned,
    availableMinutes: purchasedMinutes - completed - late - scheduled,
  };
}

/** BR-18: all paid time is used and nothing is left on the calendar. */
export function isEnrollmentFullyUsed(ledger: HoursLedger): boolean {
  return (
    ledger.scheduledMinutes === 0 &&
    ledger.completedMinutes + ledger.lateCancellationMinutes >= ledger.purchasedMinutes
  );
}

export const INSUFFICIENT_HOURS_MESSAGE =
  "Not enough paid hours. The family must pay for more hours before this session can be booked.";

function insufficient(
  requestedMinutes: number,
  availableMinutes: number,
): DomainIssue<BookingErrorCode> {
  return {
    code: "INSUFFICIENT_HOURS",
    message: `${INSUFFICIENT_HOURS_MESSAGE} Requested ${formatHours(requestedMinutes)}, available ${formatHours(Math.max(availableMinutes, 0))}.`,
    fields: [],
  };
}

/**
 * BR-17 for adding sessions (make-up, additional, or a newly generated set):
 * the balance may never go below 0. Returns the balance left after booking.
 */
export function checkBooking(
  ledger: HoursLedger,
  requestedMinutes: number,
): Result<{ remainingMinutes: number }, BookingErrorCode> {
  if (requestedMinutes > ledger.availableMinutes) {
    return { ok: false, issues: [insufficient(requestedMinutes, ledger.availableMinutes)] };
  }
  return { ok: true, value: { remainingMinutes: ledger.availableMinutes - requestedMinutes } };
}

/**
 * BR-17 for a schedule edit (FR-T10): the hours available for regeneration are the available
 * balance plus the future generated sessions being replaced, and the new weekly load must fit.
 * Returns the budget to pass to generateSessions.
 */
export function checkScheduleEdit(
  ledger: HoursLedger,
  replacedFutureMinutes: number,
  newWeeklyLoadMinutes: number,
): Result<{ regenerationBudgetMinutes: number }, BookingErrorCode> {
  const budget = ledger.availableMinutes + replacedFutureMinutes;
  if (newWeeklyLoadMinutes > budget) {
    return { ok: false, issues: [insufficient(newWeeklyLoadMinutes, budget)] };
  }
  return { ok: true, value: { regenerationBudgetMinutes: budget } };
}
