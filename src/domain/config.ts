/**
 * Center settings that the scheduling rules depend on. Admin can change these (FR-A5),
 * so the domain takes them as an argument; these are the agreed defaults.
 */
export interface SchedulingConfig {
  readonly onlineAllDay?: boolean;
  /** IANA time zone the center works in. */
  readonly timeZone: string;
  /** Operating hours as minutes after local midnight; end may be 1440 (24:00). BR-3. */
  readonly operatingStartMinute: number;
  readonly operatingEndMinute: number;
  /** Purchased-hours limits, in hours. BR-1. */
  readonly minPurchasedHours: number;
  readonly maxPurchasedHours: number;
  /** Slot length limits, in minutes. BR-2. */
  readonly minSlotMinutes: number;
  readonly maxSlotMinutes: number;
  /** Latest allowed start date, in days after today. BR-6. */
  readonly maxStartDaysAhead: number;
}

/** Every duration and boundary is a multiple of this (BR-1, BR-2). */
export const STEP_MINUTES = 30;

export function lessonHours(center: SchedulingConfig, mode: string): SchedulingConfig {
  return mode === "ONLINE" && center.onlineAllDay
    ? { ...center, operatingStartMinute: 0, operatingEndMinute: 1440 }
    : center;
}

export const DEFAULT_SCHEDULING_CONFIG: SchedulingConfig = {
  timeZone: "Asia/Manila",
  operatingStartMinute: 6 * 60,
  operatingEndMinute: 24 * 60,
  minPurchasedHours: 1,
  maxPurchasedHours: 200,
  minSlotMinutes: 30,
  maxSlotMinutes: 4 * 60,
  maxStartDaysAhead: 60,
};
