import { expect, it } from "vitest";
import { DEFAULT_SCHEDULING_CONFIG, lessonHours } from "@/domain/config";
import { validateSlot } from "@/domain/schedule/validate";
import { centerSchema } from "@/schemas/center";

const center = {
  ...DEFAULT_SCHEDULING_CONFIG,
  ...centerSchema.parse({
    timeZone: "Asia/Manila",
    operatingStartMinute: 480,
    operatingEndMinute: 1080,
    onlineAllDay: true,
  }),
};

it.each([1, 2, 3, 4, 5, 6, 7])("distinguishes branch and online limits on day %i", (dayOfWeek) => {
  for (const [startMinute, endMinute, allowed] of [
    [0, 60, false],
    [450, 510, false],
    [480, 540, true],
    [1020, 1080, true],
    [1050, 1110, false],
    [1380, 1440, false],
  ] as const) {
    const slot = { dayOfWeek, startMinute, endMinute };
    expect(validateSlot(slot, "slot", lessonHours(center, "ONLINE"))).toEqual([]);
    expect(validateSlot(slot, "slot", lessonHours(center, "IN_PERSON")).length === 0).toBe(allowed);
  }
});

it("keeps legacy online hours unless explicitly enabled", () => {
  expect(lessonHours(DEFAULT_SCHEDULING_CONFIG, "ONLINE")).toEqual(DEFAULT_SCHEDULING_CONFIG);
  expect(lessonHours(center, "UNKNOWN")).toEqual(center);
});
