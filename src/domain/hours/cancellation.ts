import { STEP_MINUTES } from "../config";
import { MINUTE_MS } from "../time/zoned";
import type { SessionTiming } from "../sessions/status";

/** A session must have run this long before cancelling it costs anything (BR-22). */
export const LATE_CANCELLATION_THRESHOLD_MINUTES = 30;

export interface CancellationCharge {
  /** Minutes taken from the family's balance; the rest of the session is returned. */
  readonly chargedMinutes: number;
  /** Cancelling after the session ended is a correction and needs a reason (BR-22, Q28). */
  readonly reasonRequired: boolean;
}

/**
 * BR-22 / Q27: elapsed = cancelledAt − start.
 * - before the start or under 30:00 elapsed: 0
 * - 30:00 or more elapsed, session not yet ended: elapsed rounded down to 30-minute blocks
 * - at or after the end: 0, reason required
 */
export function computeCancellationCharge(
  session: Omit<SessionTiming, "cancelledAt">,
  cancelledAt: Date,
): CancellationCharge {
  const at = cancelledAt.getTime();
  if (at >= session.endsAt.getTime()) return { chargedMinutes: 0, reasonRequired: true };

  const elapsedMs = at - session.startsAt.getTime();
  if (elapsedMs < LATE_CANCELLATION_THRESHOLD_MINUTES * MINUTE_MS) {
    return { chargedMinutes: 0, reasonRequired: false };
  }
  const blocks = Math.floor(elapsedMs / (STEP_MINUTES * MINUTE_MS));
  return { chargedMinutes: blocks * STEP_MINUTES, reasonRequired: false };
}
