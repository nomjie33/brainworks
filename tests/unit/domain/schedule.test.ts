import { describe, expect, it } from "vitest";
import { DEFAULT_SCHEDULING_CONFIG } from "@/domain/config";
import { DomainError, unwrap } from "@/domain/errors";
import { generateSessions, planSchedule, summarizeSessions } from "@/domain/schedule/generate";
import type { ScheduleRequest, WeeklySlot } from "@/domain/schedule/types";
import { validateSchedule } from "@/domain/schedule/validate";
import { parseLocalDate } from "@/domain/time/zoned";

// Thursday 10 Dec 2026, 10:00 in Manila (UTC+08:00).
const NOW = new Date("2026-12-10T02:00:00Z");
const MONDAY = "2026-12-14";
const WEDNESDAY = "2026-12-16";

const h = (hours: number) => hours * 60;
const slot = (dayOfWeek: number, start: string, end: string): WeeklySlot => {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return { dayOfWeek, startMinute: toMin(start), endMinute: toMin(end) };
};
const days = (dayList: number[], start: string, end: string) =>
  dayList.map((d) => slot(d, start, end));

function request(overrides: Partial<ScheduleRequest>): ScheduleRequest {
  return {
    purchasedHours: 10,
    startDate: MONDAY,
    cadence: "WEEKLY",
    slots: [slot(1, "16:00", "17:00")],
    ...overrides,
  };
}

function plan(overrides: Partial<ScheduleRequest>) {
  return planSchedule(request(overrides), { now: NOW });
}

function codes(overrides: Partial<ScheduleRequest>, now = NOW) {
  const result = validateSchedule(request(overrides), { now });
  return result.ok ? [] : result.issues.map((i) => i.code);
}

describe("worked examples (02-requirements §2)", () => {
  it("#1 H=10, Mon–Fri 1 h weekly: 10 sessions over 2 weeks", () => {
    const { sessions, preview } = unwrap(
      plan({ purchasedHours: 10, slots: days([1, 2, 3, 4, 5], "16:00", "17:00") }),
    );
    expect(sessions).toHaveLength(10);
    expect(preview).toEqual({
      sessionCount: 10,
      totalMinutes: h(10),
      firstDate: "2026-12-14",
      lastDate: "2026-12-25",
    });
  });

  it("#2 H=3, Mon–Fri 2 h weekly: rejected by BR-5", () => {
    const result = plan({ purchasedHours: 3, slots: days([1, 2, 3, 4, 5], "16:00", "18:00") });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues).toEqual([
      {
        code: "SCHEDULE_EXCEEDS_HOURS",
        message:
          "Your weekly schedule adds up to 10 h but you are enrolling for 3 h. Remove sessions or increase your hours.",
        fields: ["slots", "purchasedHours"],
      },
    ]);
  });

  it("#3 H=3, Mon/Wed/Fri 1 h weekly: 3 sessions in 1 week", () => {
    const { preview } = unwrap(
      plan({ purchasedHours: 3, slots: days([1, 3, 5], "16:00", "17:00") }),
    );
    expect(preview).toMatchObject({
      sessionCount: 3,
      firstDate: "2026-12-14",
      lastDate: "2026-12-18",
    });
  });

  it("#4 H=10, Mon/Wed/Fri 1.5 h: 7 sessions, last shortened to 1 h", () => {
    const { sessions, preview } = unwrap(
      plan({ purchasedHours: 10, slots: days([1, 3, 5], "16:00", "17:30") }),
    );
    expect(sessions.map((s) => s.durationMinutes)).toEqual([90, 90, 90, 90, 90, 90, 60]);
    expect(sessions.slice(0, 6).every((s) => !s.shortened)).toBe(true);
    expect(preview.shortenedFinal).toEqual({
      date: "2026-12-28",
      durationMinutes: 60,
      slotMinutes: 90,
    });
    expect(sessions[6].endsAt.getTime() - sessions[6].startsAt.getTime()).toBe(60 * 60_000);
  });

  it("#5 H=8, Sat 2 h every other week: 4 sessions spread over 7 weeks", () => {
    const { sessions } = unwrap(
      plan({ purchasedHours: 8, cadence: "BIWEEKLY", slots: [slot(6, "09:00", "11:00")] }),
    );
    expect(sessions.map((s) => s.localDate)).toEqual([
      "2026-12-19",
      "2027-01-02",
      "2027-01-16",
      "2027-01-30",
    ]);
  });

  it("#6 Tue 16:00–17:00 and Tue 16:30–18:00: rejected by BR-4", () => {
    const result = validateSchedule(
      request({ purchasedHours: 4, slots: [slot(2, "16:00", "17:00"), slot(2, "16:30", "18:00")] }),
      { now: NOW },
    );
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: "SLOTS_OVERLAP",
          message: "These two time slots overlap.",
          fields: ["slots.0", "slots.1"],
        },
      ],
    });
  });

  it("#7 H=2.25: rejected by BR-1", () => {
    expect(codes({ purchasedHours: 2.25 })).toEqual(["INVALID_HOURS"]);
  });

  it("#8 H=5, Mon 1 h, start date a Wednesday: first session the following Monday", () => {
    const { sessions } = unwrap(plan({ purchasedHours: 5, startDate: WEDNESDAY }));
    expect(sessions).toHaveLength(5);
    expect(sessions[0].localDate).toBe("2026-12-21");
  });
});

describe("BR-1 purchased hours", () => {
  it.each([1, 1.5, 10, 199.5, 200])("accepts %s h", (hours) => {
    expect(codes({ purchasedHours: hours, slots: [slot(1, "16:00", "16:30")] })).toEqual([]);
  });

  it.each([0, 0.5, 2.25, 200.5, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects %s h",
    (hours) => {
      expect(codes({ purchasedHours: hours, slots: [slot(1, "16:00", "16:30")] })).toEqual([
        "INVALID_HOURS",
      ]);
    },
  );

  it("uses configured limits in the message", () => {
    const result = validateSchedule(request({ purchasedHours: 50 }), {
      now: NOW,
      config: { ...DEFAULT_SCHEDULING_CONFIG, maxPurchasedHours: 40 },
    });
    expect(!result.ok && result.issues[0].message).toBe(
      "Hours must be in half-hour steps between 1 and 40.",
    );
  });
});

describe("BR-2 slot length and half-hour precision", () => {
  it.each([
    ["16:00", "16:30"],
    ["16:00", "20:00"],
    ["06:30", "08:00"],
  ])("accepts %s–%s", (start, end) => {
    expect(codes({ slots: [slot(1, start, end)] })).toEqual([]);
  });

  it.each([
    ["16:00", "16:00"], // zero length
    ["17:00", "16:00"], // ends before it starts
    ["16:00", "20:30"], // over 4 h
    ["16:15", "17:15"], // not on a half-hour boundary
    ["16:00", "16:45"],
  ])("rejects %s–%s", (start, end) => {
    expect(codes({ slots: [slot(1, start, end)] })).toContain("INVALID_SLOT_DURATION");
  });

  it.each([
    { dayOfWeek: 0, startMinute: 960, endMinute: 1020 },
    { dayOfWeek: 8, startMinute: 960, endMinute: 1020 },
    { dayOfWeek: 1.5, startMinute: 960, endMinute: 1020 },
    { dayOfWeek: 1, startMinute: 960.5, endMinute: 1020 },
    { dayOfWeek: 1, startMinute: -30, endMinute: 30 },
    { dayOfWeek: 1, startMinute: 1410, endMinute: 1470 },
  ])("rejects malformed slot %o without further checks", (bad) => {
    expect(codes({ slots: [bad, bad] })).toEqual(["INVALID_SLOT", "INVALID_SLOT"]);
  });
});

describe("BR-3 operating hours 06:00–24:00 (AT-17)", () => {
  it("accepts 06:00–07:00 and 23:00–24:00, rejects 05:30–06:30", () => {
    const result = validateSchedule(
      request({
        slots: [slot(1, "06:00", "07:00"), slot(2, "23:00", "24:00"), slot(3, "05:30", "06:30")],
      }),
      { now: NOW },
    );
    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: "OUTSIDE_OPERATING_HOURS",
          message: "Sessions must be between 6:00 AM and 12:00 midnight.",
          fields: ["slots.2"],
        },
      ],
    });
  });

  it("formats custom operating hours in the message", () => {
    const result = validateSchedule(request({ slots: [slot(1, "08:00", "09:00")] }), {
      now: NOW,
      config: {
        ...DEFAULT_SCHEDULING_CONFIG,
        operatingStartMinute: 9 * 60,
        operatingEndMinute: 21 * 60,
      },
    });
    expect(!result.ok && result.issues[0].message).toBe(
      "Sessions must be between 9:00 AM and 9:00 PM.",
    );
  });

  it("formats a noon-to-midnight-adjacent range", () => {
    const result = validateSchedule(request({ slots: [slot(1, "08:00", "09:00")] }), {
      now: NOW,
      config: {
        ...DEFAULT_SCHEDULING_CONFIG,
        operatingStartMinute: 12 * 60,
        operatingEndMinute: 23 * 60 + 30,
      },
    });
    expect(!result.ok && result.issues[0].message).toBe(
      "Sessions must be between 12:00 PM and 11:30 PM.",
    );
  });

  it("a 23:00–24:00 slot ends at midnight Manila time, the next calendar day", () => {
    const { sessions } = unwrap(plan({ purchasedHours: 1, slots: [slot(1, "23:00", "24:00")] }));
    expect(sessions[0].startsAt.toISOString()).toBe("2026-12-14T15:00:00.000Z");
    expect(sessions[0].endsAt.toISOString()).toBe("2026-12-14T16:00:00.000Z");
  });
});

describe("BR-4 overlap boundaries", () => {
  it("allows back-to-back slots on the same day", () => {
    expect(codes({ slots: [slot(2, "16:00", "17:00"), slot(2, "17:00", "18:00")] })).toEqual([]);
  });

  it("allows the same time on different days", () => {
    expect(codes({ slots: [slot(2, "16:00", "17:00"), slot(3, "16:00", "17:00")] })).toEqual([]);
  });

  it("rejects an identical slot and a slot contained in another", () => {
    expect(
      codes({
        slots: [slot(2, "16:00", "18:00"), slot(2, "16:00", "18:00"), slot(2, "16:30", "17:00")],
      }),
    ).toEqual(["SLOTS_OVERLAP", "SLOTS_OVERLAP", "SLOTS_OVERLAP"]);
  });
});

describe("BR-5 weekly load vs purchased hours", () => {
  it("accepts W equal to H", () => {
    expect(codes({ purchasedHours: 3, slots: days([1, 3, 5], "16:00", "17:00") })).toEqual([]);
  });

  it("formats half hours in the message", () => {
    const result = validateSchedule(
      request({ purchasedHours: 1, slots: [slot(1, "16:00", "17:30")] }),
      { now: NOW },
    );
    expect(!result.ok && result.issues[0].message).toBe(
      "Your weekly schedule adds up to 1.5 h but you are enrolling for 1 h. Remove sessions or increase your hours.",
    );
  });

  it("is not evaluated when H itself is invalid", () => {
    expect(codes({ purchasedHours: 0.5, slots: [slot(1, "16:00", "18:00")] })).toEqual([
      "INVALID_HOURS",
    ]);
  });
});

describe("BR-6 start date", () => {
  it.each(["2026-12-10", "2026-12-11", "2027-02-08"])("accepts %s (today to today+60)", (date) => {
    expect(codes({ startDate: date })).toEqual([]);
  });

  it.each(["2026-12-09", "2027-02-09", "2026-02-30", "12/14/2026", ""])("rejects %s", (date) => {
    expect(codes({ startDate: date })).toEqual(["INVALID_START_DATE"]);
  });

  it("uses the Manila calendar date, not UTC, to decide today", () => {
    // 16:30 UTC on 10 Dec is already 00:30 on 11 Dec in Manila.
    const lateNight = new Date("2026-12-10T16:30:00Z");
    expect(codes({ startDate: "2026-12-10" }, lateNight)).toEqual(["INVALID_START_DATE"]);
    expect(codes({ startDate: "2026-12-11" }, lateNight)).toEqual([]);
    // One minute earlier it is still 10 Dec in Manila.
    expect(codes({ startDate: "2026-12-10" }, new Date("2026-12-10T15:59:00Z"))).toEqual([]);
  });

  it("uses the configured window in the message", () => {
    const result = validateSchedule(request({ startDate: "2027-01-30" }), {
      now: NOW,
      config: { ...DEFAULT_SCHEDULING_CONFIG, maxStartDaysAhead: 30 },
    });
    expect(!result.ok && result.issues[0].message).toBe(
      "Choose a start date within the next 30 days.",
    );
  });
});

describe("BR-7 at least one slot", () => {
  it("rejects an empty slot list", () => {
    expect(codes({ slots: [] })).toEqual(["NO_SLOTS"]);
  });

  it("reports every problem at once", () => {
    expect(codes({ purchasedHours: 2.25, slots: [], startDate: "2026-01-01" })).toEqual([
      "INVALID_HOURS",
      "NO_SLOTS",
      "INVALID_START_DATE",
    ]);
  });
});

describe("BR-8 generation", () => {
  const generate = (overrides: Partial<Parameters<typeof generateSessions>[0]> = {}) =>
    generateSessions({
      slots: [slot(1, "16:00", "17:00")],
      cadence: "WEEKLY",
      startDate: parseLocalDate(MONDAY)!,
      budgetMinutes: h(3),
      timeZone: "Asia/Manila",
      ...overrides,
    });

  it("stores UTC instants for Manila wall-clock times (UTC+08:00)", () => {
    const [first] = generate({ budgetMinutes: h(1) });
    expect(first.startsAt.toISOString()).toBe("2026-12-14T08:00:00.000Z");
    expect(first.endsAt.toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(first.startMinute).toBe(16 * 60);
  });

  it("orders unsorted slots chronologically within each week", () => {
    const sessions = generate({
      slots: [slot(5, "09:00", "10:00"), slot(1, "18:00", "19:00"), slot(1, "08:00", "09:00")],
    });
    expect(sessions.map((s) => [s.localDate, s.startMinute])).toEqual([
      ["2026-12-14", 8 * 60],
      ["2026-12-14", 18 * 60],
      ["2026-12-18", 9 * 60],
    ]);
  });

  it("weekly: skips slots before a midweek start date and stops exactly at the budget", () => {
    const sessions = generate({
      slots: [slot(1, "16:00", "17:00"), slot(3, "16:00", "17:00"), slot(5, "16:00", "17:00")],
      startDate: parseLocalDate(WEDNESDAY)!,
      budgetMinutes: h(4),
    });
    expect(sessions.map((s) => s.localDate)).toEqual([
      "2026-12-16",
      "2026-12-18",
      "2026-12-21",
      "2026-12-23",
    ]);
    expect(sessions.reduce((sum, s) => sum + s.durationMinutes, 0)).toBe(h(4));
  });

  it("biweekly: skips slots before a midweek start and repeats every second week", () => {
    const sessions = generate({
      cadence: "BIWEEKLY",
      slots: [slot(1, "16:00", "17:00"), slot(3, "16:00", "17:00")],
      startDate: parseLocalDate(WEDNESDAY)!,
      budgetMinutes: h(4),
    });
    expect(sessions.map((s) => s.localDate)).toEqual([
      "2026-12-16",
      "2026-12-28",
      "2026-12-30",
      "2027-01-11",
    ]);
  });

  it("includes a slot on the start date itself", () => {
    const [first] = generate({ startDate: parseLocalDate(MONDAY)!, budgetMinutes: h(1) });
    expect(first.localDate).toBe(MONDAY);
  });

  it("shortens the final session to the half-hour left", () => {
    const sessions = generate({ slots: [slot(1, "16:00", "18:00")], budgetMinutes: h(4.5) });
    expect(sessions.map((s) => s.durationMinutes)).toEqual([120, 120, 30]);
    expect(summarizeSessions(sessions).shortenedFinal).toEqual({
      date: "2026-12-28",
      durationMinutes: 30,
      slotMinutes: 120,
    });
  });

  it("returns no sessions for a zero budget", () => {
    expect(generate({ budgetMinutes: 0 })).toEqual([]);
  });

  it("rejects input that could never finish", () => {
    expect(() => generate({ slots: [] })).toThrow(RangeError);
    expect(() => generate({ slots: [slot(1, "16:00", "16:00")] })).toThrow(RangeError);
    expect(() => generate({ budgetMinutes: -30 })).toThrow(RangeError);
    expect(() => generate({ budgetMinutes: 1.5 })).toThrow(RangeError);
    expect(() => summarizeSessions([])).toThrow(RangeError);
  });

  it("is deterministic", () => {
    expect(generate()).toEqual(generate());
  });
});

describe("DST-safe generation", () => {
  const ny = (overrides: Partial<Parameters<typeof generateSessions>[0]>) =>
    generateSessions({
      slots: [slot(7, "10:00", "11:00")],
      cadence: "WEEKLY",
      startDate: parseLocalDate("2026-03-01")!,
      budgetMinutes: h(2),
      timeZone: "America/New_York",
      ...overrides,
    });

  it("keeps the wall-clock time across spring-forward (UTC shifts by an hour)", () => {
    const sessions = ny({});
    expect(sessions.map((s) => s.startsAt.toISOString())).toEqual([
      "2026-03-01T15:00:00.000Z", // 10:00 EST
      "2026-03-08T14:00:00.000Z", // 10:00 EDT
    ]);
  });

  it("keeps the wall-clock time across fall-back", () => {
    const sessions = ny({ startDate: parseLocalDate("2026-10-25")! });
    expect(sessions.map((s) => s.startsAt.toISOString())).toEqual([
      "2026-10-25T14:00:00.000Z", // 10:00 EDT
      "2026-11-01T15:00:00.000Z", // 10:00 EST
    ]);
  });

  it("moves a start inside the spring-forward gap forward and keeps the paid duration", () => {
    const [session] = ny({
      slots: [slot(7, "02:00", "03:00")],
      startDate: parseLocalDate("2026-03-08")!,
      budgetMinutes: h(1),
    });
    expect(session.startsAt.toISOString()).toBe("2026-03-08T07:00:00.000Z"); // 03:00 EDT
    expect(session.endsAt.getTime() - session.startsAt.getTime()).toBe(60 * 60_000);
  });

  it("charges elapsed time when a session spans the change", () => {
    const [session] = ny({
      slots: [slot(7, "01:00", "03:00")],
      startDate: parseLocalDate("2026-03-08")!,
      budgetMinutes: h(2),
    });
    expect(session.startsAt.toISOString()).toBe("2026-03-08T06:00:00.000Z"); // 01:00 EST
    expect(session.endsAt.toISOString()).toBe("2026-03-08T08:00:00.000Z"); // 04:00 EDT, 2 h later
  });

  it("resolves a repeated fall-back time to the earlier instant", () => {
    const [session] = ny({
      slots: [slot(7, "01:30", "02:00")],
      startDate: parseLocalDate("2026-11-01")!,
      budgetMinutes: 30,
    });
    expect(session.startsAt.toISOString()).toBe("2026-11-01T05:30:00.000Z"); // 01:30 EDT
  });
});

describe("planSchedule / unwrap", () => {
  it("throws a typed DomainError from unwrap on invalid input", () => {
    const result = plan({ purchasedHours: 2.25 });
    expect(() => unwrap(result)).toThrow(DomainError);
    try {
      unwrap(result);
    } catch (error) {
      expect((error as DomainError).code).toBe("INVALID_HOURS");
      expect((error as DomainError).message).toBe(
        "Hours must be in half-hour steps between 1 and 200.",
      );
    }
  });

  it("uses the configured time zone", () => {
    const { sessions } = unwrap(
      planSchedule(request({ purchasedHours: 1 }), {
        now: NOW,
        config: { ...DEFAULT_SCHEDULING_CONFIG, timeZone: "UTC" },
      }),
    );
    expect(sessions[0].startsAt.toISOString()).toBe("2026-12-14T16:00:00.000Z");
  });
});
