import { describe, expect, it } from "vitest";
import { getSessionStatus } from "@/domain/sessions/status";

const START = new Date("2026-12-14T08:00:00Z"); // Mon 16:00 Manila
const at = (minutesFromStart: number) => new Date(START.getTime() + minutesFromStart * 60_000);

describe("session status (BR-10 to BR-13)", () => {
  const s = { startsAt: at(0), endsAt: at(60) };

  it.each([
    ["1 ms before start", new Date(START.getTime() - 1), "UPCOMING"],
    ["exactly at start", at(0), "ONGOING"],
    ["1 ms before end", new Date(at(60).getTime() - 1), "ONGOING"],
    ["exactly at end", at(60), "COMPLETED"],
    ["a day later", at(24 * 60), "COMPLETED"],
  ] as const)("%s → %s", (_label, now, expected) => {
    expect(getSessionStatus(s, now)).toBe(expected);
  });

  it("cancelled wins at any time", () => {
    for (const now of [at(-10), at(30), at(120)]) {
      expect(getSessionStatus({ ...s, cancelledAt: at(-60) }, now)).toBe("CANCELLED");
    }
  });

  it("treats a null cancelledAt as not cancelled", () => {
    expect(getSessionStatus({ ...s, cancelledAt: null }, at(-1))).toBe("UPCOMING");
  });
});
