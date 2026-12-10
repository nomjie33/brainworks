import { describe, expect, it } from "vitest";
import { computeCancellationCharge } from "@/domain/hours/cancellation";
import {
  checkBooking,
  checkScheduleEdit,
  computeLedger,
  INSUFFICIENT_HOURS_MESSAGE,
  isEnrollmentFullyUsed,
  type LedgerSession,
} from "@/domain/hours/ledger";

const MIN = 60_000;
const START = new Date("2026-12-14T08:00:00Z"); // Mon 16:00 Manila
const at = (minutesFromStart: number, seconds = 0) =>
  new Date(START.getTime() + minutesFromStart * MIN + seconds * 1000);
const session = (startMin: number, durationMin: number, extra: Partial<LedgerSession> = {}) => ({
  startsAt: at(startMin),
  endsAt: at(startMin + durationMin),
  ...extra,
});
const h = (hours: number) => hours * 60;

describe("late-cancellation charge (BR-22, Q27/Q28)", () => {
  const twoHours = session(0, 120);

  it.each([
    ["AT-05 one minute before start", at(-1), 0],
    ["exactly at start", at(0), 0],
    ["AT-06 29:59 elapsed", at(29, 59), 0],
    ["AT-07 30:00 elapsed", at(30), 30],
    ["59:59 elapsed", at(59, 59), 30],
    ["60:00 elapsed", at(60), 60],
    ["AT-08 75:00 elapsed", at(75), 60],
    ["1 s before end", at(119, 59), 90],
  ] as const)("%s → %s min, no reason needed", (_label, cancelledAt, charged) => {
    expect(computeCancellationCharge(twoHours, cancelledAt)).toEqual({
      chargedMinutes: charged,
      reasonRequired: false,
    });
  });

  it.each([
    ["exactly at end", at(120)],
    ["AT-09 a day after end", at(24 * 60)],
  ] as const)("%s → 0 min, reason required (correction)", (_label, cancelledAt) => {
    expect(computeCancellationCharge(twoHours, cancelledAt)).toEqual({
      chargedMinutes: 0,
      reasonRequired: true,
    });
  });
});

describe("hours ledger (BR-14 to BR-18)", () => {
  it("starts with everything available", () => {
    expect(computeLedger(h(10), [], at(0))).toEqual({
      purchasedMinutes: h(10),
      completedMinutes: 0,
      scheduledMinutes: 0,
      lateCancellationMinutes: 0,
      returnedMinutes: 0,
      availableMinutes: h(10),
    });
  });

  it("distinguishes completed, ongoing/upcoming, late-cancelled, returned and unscheduled", () => {
    const now = at(7 * 24 * 60 + 30); // 30 min into the second week's session
    const sessions: LedgerSession[] = [
      session(0, 90), // completed
      session(2 * 24 * 60, 60, { source: "MAKEUP" }), // completed, make-up counts the same
      session(7 * 24 * 60, 90), // ongoing → scheduled
      session(9 * 24 * 60, 90), // upcoming → scheduled
      session(4 * 24 * 60, 120, { cancelledAt: at(4 * 24 * 60 + 75), chargedMinutes: 60 }), // late cancel
      session(11 * 24 * 60, 90, { cancelledAt: at(0) }), // cancelled in advance
    ];
    expect(computeLedger(h(10), sessions, now)).toEqual({
      purchasedMinutes: 600,
      completedMinutes: 150,
      scheduledMinutes: 180,
      lateCancellationMinutes: 60,
      returnedMinutes: 60 + 90,
      availableMinutes: 600 - 150 - 60 - 180,
    });
  });

  it("AT-05..AT-08: available after a cancellation equals purchased minus the charge", () => {
    const cases: [Date, number][] = [
      [at(-1), h(10)],
      [at(29, 59), h(10)],
      [at(30), h(9.5)],
      [at(75), h(9)],
    ];
    for (const [cancelledAt, available] of cases) {
      const { chargedMinutes } = computeCancellationCharge(session(0, 120), cancelledAt);
      const ledger = computeLedger(
        h(10),
        [session(0, 120, { cancelledAt, chargedMinutes })],
        at(200),
      );
      expect(ledger.availableMinutes).toBe(available);
    }
  });

  it("AT-09: cancelling an ended session returns all of it", () => {
    const ledger = computeLedger(
      h(10),
      [session(0, 60, { cancelledAt: at(24 * 60), chargedMinutes: 0 })],
      at(24 * 60),
    );
    expect(ledger).toMatchObject({
      completedMinutes: 0,
      availableMinutes: h(10),
      returnedMinutes: 60,
    });
  });

  it("never charges more than a cancelled session's length", () => {
    const ledger = computeLedger(
      h(10),
      [session(0, 60, { cancelledAt: at(30), chargedMinutes: 999 })],
      at(0),
    );
    expect(ledger.lateCancellationMinutes).toBe(60);
  });

  it("BR-18: fully used only when nothing is left on the calendar", () => {
    const done = computeLedger(h(2), [session(0, 60), session(60, 60)], at(120));
    expect(isEnrollmentFullyUsed(done)).toBe(true);

    const notYet = computeLedger(h(2), [session(0, 60), session(60, 60)], at(90));
    expect(isEnrollmentFullyUsed(notYet)).toBe(false);

    const withLateCharge = computeLedger(
      h(1.5),
      [session(0, 60), session(60, 60, { cancelledAt: at(90), chargedMinutes: 30 })],
      at(120),
    );
    expect(isEnrollmentFullyUsed(withLateCharge)).toBe(true);

    const hoursLeft = computeLedger(h(3), [session(0, 60)], at(60));
    expect(isEnrollmentFullyUsed(hoursLeft)).toBe(false);
  });
});

describe("no overbooking (BR-17)", () => {
  const ledgerWithAvailable = (available: number) =>
    computeLedger(h(10), [session(24 * 60, h(10) - available)], at(0));

  it("AT-01: rejects a 1 h session with 0.5 h available", () => {
    const result = checkBooking(ledgerWithAvailable(30), 60);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].code).toBe("INSUFFICIENT_HOURS");
    expect(result.issues[0].message).toContain(INSUFFICIENT_HOURS_MESSAGE);
    expect(result.issues[0].message).toContain("Requested 1 h, available 0.5 h.");
  });

  it("AT-02: accepts an exact fit and leaves 0 h", () => {
    expect(checkBooking(ledgerWithAvailable(60), 60)).toEqual({
      ok: true,
      value: { remainingMinutes: 0 },
    });
  });

  it("never reports a negative availability in the message", () => {
    const over = computeLedger(h(1), [session(0, 120)], at(-10));
    const result = checkBooking(over, 30);
    expect(!result.ok && result.issues[0].message).toContain("available 0 h");
  });

  it("AT-04: rejects a 3 h weekly schedule with 2 h available for regeneration", () => {
    // 1 h unscheduled + 1 h of future generated sessions being replaced.
    const result = checkScheduleEdit(ledgerWithAvailable(60), 60, h(3));
    expect(!result.ok && result.issues[0].code).toBe("INSUFFICIENT_HOURS");
  });

  it("accepts a schedule edit that fits and returns the regeneration budget", () => {
    expect(checkScheduleEdit(ledgerWithAvailable(60), h(4), h(3))).toEqual({
      ok: true,
      value: { regenerationBudgetMinutes: h(5) },
    });
  });
});
