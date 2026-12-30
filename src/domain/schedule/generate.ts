import { DEFAULT_SCHEDULING_CONFIG } from "../config";
import type { Result, ScheduleErrorCode } from "../errors";
import {
  addDays,
  compareLocalDates,
  formatLocalDate,
  MINUTE_MS,
  startOfIsoWeek,
  zonedToInstant,
  type LocalDate,
} from "../time/zoned";
import {
  cadenceWeeks,
  compareSlots,
  slotMinutes,
  type Cadence,
  type ScheduleRequest,
  type WeeklySlot,
} from "./types";
import { validateSchedule, type ValidateOptions } from "./validate";

export interface GenerateInput {
  /** Keep the original cadence anchor, skipping starts through this instant on reassignment. */
  readonly resumeAfter?: Date;
  readonly slots: readonly WeeklySlot[];
  readonly cadence: Cadence;
  /** First date sessions may fall on (enrollment start date, or "effective from" for an edit). */
  readonly startDate: LocalDate;
  /** Minutes to schedule: purchased hours, or the hours available for regeneration (BR-17). */
  readonly budgetMinutes: number;
  readonly timeZone: string;
}

export interface GeneratedSession {
  /** UTC instants, ready to store. */
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** Wall-clock values in the center's time zone, for display. */
  readonly localDate: string;
  readonly startMinute: number;
  readonly durationMinutes: number;
  /** The slot's full length; differs from durationMinutes only for a shortened final session. */
  readonly slotMinutes: number;
  readonly shortened: boolean;
}

/**
 * BR-8: walk cycles from the week containing startDate, taking slots in chronological order
 * (skipping any before startDate) until the budget is used. The last session may be shortened.
 *
 * A biweekly cadence repeats every second ISO week counted from the week of the start date,
 * so a slot whose weekday falls before the start date first occurs two weeks later.
 *
 * Each session starts at the slot's wall-clock time in the center's time zone and lasts exactly
 * its duration in elapsed time, so a DST change never alters the hours charged.
 */
export function generateSessions(input: GenerateInput): GeneratedSession[] {
  const slots = [...input.slots].sort(compareSlots);
  if (slots.length === 0 || slots.some((slot) => slotMinutes(slot) <= 0)) {
    throw new RangeError("generateSessions needs at least one slot with a positive duration.");
  }
  if (!Number.isInteger(input.budgetMinutes) || input.budgetMinutes < 0) {
    throw new RangeError("budgetMinutes must be a non-negative whole number of minutes.");
  }

  const sessions: GeneratedSession[] = [];
  const firstWeek = startOfIsoWeek(input.startDate);
  const cycleDays = 7 * cadenceWeeks(input.cadence);
  let remaining = input.budgetMinutes;

  for (let cycle = 0; remaining > 0; cycle++) {
    const cycleStart = addDays(firstWeek, cycle * cycleDays);
    for (const slot of slots) {
      if (remaining === 0) break;
      const date = addDays(cycleStart, slot.dayOfWeek - 1);
      if (compareLocalDates(date, input.startDate) < 0) continue;

      const full = slotMinutes(slot);
      const duration = Math.min(full, remaining);
      const startsAt = zonedToInstant(date, slot.startMinute, input.timeZone);
      if (input.resumeAfter && startsAt <= input.resumeAfter) continue;
      sessions.push({
        startsAt,
        endsAt: new Date(startsAt.getTime() + duration * MINUTE_MS),
        localDate: formatLocalDate(date),
        startMinute: slot.startMinute,
        durationMinutes: duration,
        slotMinutes: full,
        shortened: duration < full,
      });
      remaining -= duration;
    }
  }
  return sessions;
}

export interface SchedulePreview {
  readonly sessionCount: number;
  readonly totalMinutes: number;
  readonly firstDate: string;
  readonly lastDate: string;
  /** Present when the final session is shorter than its slot (FR-S5). */
  readonly shortenedFinal?: {
    readonly date: string;
    readonly durationMinutes: number;
    readonly slotMinutes: number;
  };
}

export function summarizeSessions(sessions: readonly GeneratedSession[]): SchedulePreview {
  if (sessions.length === 0) throw new RangeError("Cannot summarize an empty session list.");
  const last = sessions[sessions.length - 1];
  return {
    sessionCount: sessions.length,
    totalMinutes: sessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    firstDate: sessions[0].localDate,
    lastDate: last.localDate,
    ...(last.shortened && {
      shortenedFinal: {
        date: last.localDate,
        durationMinutes: last.durationMinutes,
        slotMinutes: last.slotMinutes,
      },
    }),
  };
}

export interface SchedulePlan {
  readonly sessions: readonly GeneratedSession[];
  readonly preview: SchedulePreview;
}

/** Validate (BR-1 to BR-7) then generate (BR-8). Used by the form preview and on submit. */
export function planSchedule(
  request: ScheduleRequest,
  options: ValidateOptions,
): Result<SchedulePlan, ScheduleErrorCode> {
  const validated = validateSchedule(request, options);
  if (!validated.ok) return validated;

  const sessions = generateSessions({
    slots: request.slots,
    cadence: request.cadence,
    startDate: validated.value.startDate,
    budgetMinutes: validated.value.purchasedMinutes,
    timeZone: (options.config ?? DEFAULT_SCHEDULING_CONFIG).timeZone,
  });
  return { ok: true, value: { sessions, preview: summarizeSessions(sessions) } };
}
