import { describe, expect, it } from "vitest";
import {
  addDays,
  daysBetween,
  formatLocalDate,
  instantToZoned,
  isoDayOfWeek,
  minutesBetween,
  parseLocalDate,
  startOfIsoWeek,
  timeZoneOffsetMs,
  zonedToInstant,
} from "@/domain/time/zoned";

const d = (s: string) => parseLocalDate(s)!;

describe("calendar dates", () => {
  it("parses and formats ISO dates", () => {
    expect(parseLocalDate("2028-02-29")).toEqual({ year: 2028, month: 2, day: 29 });
    expect(formatLocalDate(d("2026-01-05"))).toBe("2026-01-05");
  });

  it.each(["2026-02-29", "2026-13-01", "2026-00-10", "2026-1-5", "not a date"])(
    "rejects %s",
    (s) => {
      expect(parseLocalDate(s)).toBeUndefined();
    },
  );

  it("does day arithmetic across months and years", () => {
    expect(formatLocalDate(addDays(d("2026-12-30"), 3))).toBe("2027-01-02");
    expect(formatLocalDate(addDays(d("2026-03-01"), -1))).toBe("2026-02-28");
    expect(daysBetween(d("2026-12-10"), d("2027-02-08"))).toBe(60);
  });

  it("computes ISO weekdays and week starts", () => {
    expect(isoDayOfWeek(d("2026-12-14"))).toBe(1); // Monday
    expect(isoDayOfWeek(d("2026-12-20"))).toBe(7); // Sunday
    expect(isoDayOfWeek(d("1969-12-29"))).toBe(1); // before the epoch
    expect(formatLocalDate(startOfIsoWeek(d("2026-12-20")))).toBe("2026-12-14");
    expect(formatLocalDate(startOfIsoWeek(d("2027-01-01")))).toBe("2026-12-28");
  });
});

describe("time zone conversion", () => {
  it("Asia/Manila is a fixed UTC+08:00", () => {
    for (const iso of ["2026-01-15T00:00:00Z", "2026-07-15T00:00:00Z"]) {
      expect(timeZoneOffsetMs(Date.parse(iso), "Asia/Manila")).toBe(8 * 3600_000);
    }
  });

  it("ignores sub-second precision when computing offsets", () => {
    expect(timeZoneOffsetMs(Date.parse("2026-01-15T00:00:00.999Z"), "Asia/Manila")).toBe(
      8 * 3600_000,
    );
  });

  it("round-trips wall time and instants", () => {
    const instant = zonedToInstant(d("2026-12-14"), 16 * 60 + 30, "Asia/Manila");
    expect(instant.toISOString()).toBe("2026-12-14T08:30:00.000Z");
    expect(instantToZoned(instant, "Asia/Manila")).toEqual({
      date: d("2026-12-14"),
      minuteOfDay: 990,
    });
  });

  it("maps 24:00 to midnight starting the next day", () => {
    const instant = zonedToInstant(d("2026-12-14"), 24 * 60, "Asia/Manila");
    expect(instantToZoned(instant, "Asia/Manila")).toEqual({
      date: d("2026-12-15"),
      minuteOfDay: 0,
    });
  });

  it("converts across the date line", () => {
    expect(instantToZoned(new Date("2026-12-10T16:00:00Z"), "Asia/Manila").date).toEqual(
      d("2026-12-11"),
    );
    expect(instantToZoned(new Date("2026-12-10T04:00:00Z"), "America/New_York")).toEqual({
      date: d("2026-12-09"),
      minuteOfDay: 23 * 60,
    });
  });

  it("throws for an unknown time zone", () => {
    expect(() => timeZoneOffsetMs(0, "Mars/Olympus")).toThrow(RangeError);
  });

  it("measures whole minutes between instants", () => {
    expect(minutesBetween(new Date(0), new Date(90 * 60_000 + 59_000))).toBe(90);
  });
});
