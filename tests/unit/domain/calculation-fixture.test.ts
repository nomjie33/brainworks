/**
 * Calculation fixture for DQ (BW-004 QA): one enrollment walked end to end with totals that
 * can be checked by hand. Times are Asia/Manila (UTC+08:00).
 *
 * Enrollment: H = 10 h, Mon/Wed/Fri 16:00–17:30 weekly, start Mon 14 Dec 2026.
 *   Generated: 7 sessions = 6 × 1.5 h + 1 × 1 h (Mon 28 Dec, shortened) = 10 h.
 * Events:
 *   - Wed 16 Dec session cancelled 45 min after it started → charged 0.5 h (Q27).
 *   - Fri 25 Dec session cancelled the day before → 0 h charged, 1.5 h returned.
 *   - Tutor adds a 1 h make-up on Sat 26 Dec 10:00–11:00 (2.5 h available on 24 Dec, so allowed).
 * Check at Mon 28 Dec 16:30 (30 min into the last session):
 *   completed   = Mon14 1.5 + Fri18 1.5 + Mon21 1.5 + Wed23 1.5 + Sat26 1 = 7 h
 *   scheduled   = Mon28 1 h (ongoing)                                      = 1 h
 *   late charge = 0.5 h
 *   returned    = 1 h (Wed16) + 1.5 h (Fri25)                              = 2.5 h
 *   available   = 10 − 7 − 0.5 − 1                                         = 1.5 h
 */
import { describe, expect, it } from "vitest";
import {
  checkBooking,
  computeCancellationCharge,
  computeLedger,
  planSchedule,
  unwrap,
  zonedToInstant,
  parseLocalDate,
  type LedgerSession,
} from "@/domain";

const manila = (date: string, hhmm: string) =>
  zonedToInstant(
    parseLocalDate(date)!,
    Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)),
    "Asia/Manila",
  );

describe("DQ calculation fixture", () => {
  it("matches the hand-calculated totals", () => {
    const { sessions: generated, preview } = unwrap(
      planSchedule(
        {
          purchasedHours: 10,
          startDate: "2026-12-14",
          cadence: "WEEKLY",
          slots: [1, 3, 5].map((dayOfWeek) => ({ dayOfWeek, startMinute: 960, endMinute: 1050 })),
        },
        { now: manila("2026-12-10", "10:00") },
      ),
    );
    expect(preview).toEqual({
      sessionCount: 7,
      totalMinutes: 600,
      firstDate: "2026-12-14",
      lastDate: "2026-12-28",
      shortenedFinal: { date: "2026-12-28", durationMinutes: 60, slotMinutes: 90 },
    });

    const sessions: LedgerSession[] = generated.map((s) => ({
      startsAt: s.startsAt,
      endsAt: s.endsAt,
    }));
    const byDate = (date: string) => generated.findIndex((s) => s.localDate === date);

    const wed16 = byDate("2026-12-16");
    const lateCancel = manila("2026-12-16", "16:45");
    sessions[wed16] = {
      ...sessions[wed16],
      cancelledAt: lateCancel,
      chargedMinutes: computeCancellationCharge(sessions[wed16], lateCancel).chargedMinutes,
    };
    expect(sessions[wed16].chargedMinutes).toBe(30);

    const fri25 = byDate("2026-12-25");
    const earlyCancel = manila("2026-12-24", "12:00");
    sessions[fri25] = {
      ...sessions[fri25],
      cancelledAt: earlyCancel,
      chargedMinutes: computeCancellationCharge(sessions[fri25], earlyCancel).chargedMinutes,
    };

    const beforeMakeup = computeLedger(600, sessions, manila("2026-12-24", "12:00"));
    expect(checkBooking(beforeMakeup, 60).ok).toBe(true);
    sessions.push({
      startsAt: manila("2026-12-26", "10:00"),
      endsAt: manila("2026-12-26", "11:00"),
      source: "MAKEUP",
    });

    expect(computeLedger(600, sessions, manila("2026-12-28", "16:30"))).toEqual({
      purchasedMinutes: 600,
      completedMinutes: 420,
      scheduledMinutes: 60,
      lateCancellationMinutes: 30,
      returnedMinutes: 150,
      availableMinutes: 90,
    });
  });
});
