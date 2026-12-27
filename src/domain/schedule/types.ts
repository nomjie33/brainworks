/** Matches the Prisma `Cadence` enum. */
export type Cadence = "WEEKLY" | "BIWEEKLY";

/** A weekly recurring time window in the center's time zone (matches RequestedSlot/RecurringSlot). */
export interface WeeklySlot {
  /** ISO day of week: 1 = Monday ... 7 = Sunday. */
  readonly dayOfWeek: number;
  /** Minutes after local midnight. */
  readonly startMinute: number;
  /** Minutes after local midnight; 1440 means 24:00. */
  readonly endMinute: number;
}

export interface ScheduleRequest {
  /** H, in hours (BR-1). */
  readonly purchasedHours: number;
  /** "YYYY-MM-DD" in the center's time zone. */
  readonly startDate: string;
  readonly cadence: Cadence;
  readonly slots: readonly WeeklySlot[];
}

export function cadenceWeeks(cadence: Cadence): number {
  return cadence === "BIWEEKLY" ? 2 : 1;
}

export function slotMinutes(slot: WeeklySlot): number {
  return slot.endMinute - slot.startMinute;
}

/** W: total slot minutes in one cycle (BR-5). */
export function weeklyLoadMinutes(slots: readonly WeeklySlot[]): number {
  return slots.reduce((sum, slot) => sum + slotMinutes(slot), 0);
}

/** Orders slots Monday first, then by start time. */
export function compareSlots(a: WeeklySlot, b: WeeklySlot): number {
  return a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute || a.endMinute - b.endMinute;
}

/** Two slots overlap if they are on the same day and each starts before the other ends. */
export function slotsOverlap(a: WeeklySlot, b: WeeklySlot): boolean {
  return a.dayOfWeek === b.dayOfWeek && a.startMinute < b.endMinute && b.startMinute < a.endMinute;
}

/** Hours (multiples of 0.5) to whole minutes, avoiding floating-point drift. */
export function hoursToMinutes(hours: number): number {
  return Math.round(hours * 60);
}

/** "1 h", "1.5 h", "10 h". */
export function formatHours(minutes: number): string {
  return `${Number((minutes / 60).toFixed(2))} h`;
}
