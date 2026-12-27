import { DEFAULT_SCHEDULING_CONFIG, STEP_MINUTES, type SchedulingConfig } from "../config";
import type { DomainIssue, Result, ScheduleErrorCode } from "../errors";
import {
  addDays,
  compareLocalDates,
  instantToZoned,
  parseLocalDate,
  type LocalDate,
} from "../time/zoned";
import {
  formatHours,
  hoursToMinutes,
  slotMinutes,
  slotsOverlap,
  weeklyLoadMinutes,
  type ScheduleRequest,
  type WeeklySlot,
} from "./types";

/** Fixed messages. Messages for BR-1, BR-3, BR-5 and BR-6 include configured values. */
export const SCHEDULE_MESSAGES = {
  INVALID_SLOT: "Choose a day and a start and end time for each session.",
  INVALID_SLOT_DURATION: "Sessions must be 30 minutes to 4 hours, in 30-minute steps.",
  SLOTS_OVERLAP: "These two time slots overlap.",
  NO_SLOTS: "Add at least one time slot.",
} as const;

export interface ValidatedSchedule {
  readonly purchasedMinutes: number;
  readonly startDate: LocalDate;
  readonly weeklyLoadMinutes: number;
}

export interface ValidateOptions {
  /** The current instant; never read from the system clock in the domain. */
  readonly now: Date;
  readonly config?: SchedulingConfig;
}

type Issue = DomainIssue<ScheduleErrorCode>;

function issue(code: ScheduleErrorCode, message: string, ...fields: string[]): Issue {
  return { code, message, fields };
}

function formatClock(minute: number): string {
  const hour24 = Math.floor(minute / 60) % 24;
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const mins = String(minute % 60).padStart(2, "0");
  if (minute === 24 * 60) return "12:00 midnight";
  return `${hour12}:${mins} ${hour24 < 12 ? "AM" : "PM"}`;
}

/** BR-1. */
export function validatePurchasedHours(
  hours: number,
  config: SchedulingConfig = DEFAULT_SCHEDULING_CONFIG,
): Issue[] {
  const valid =
    Number.isFinite(hours) &&
    Number.isInteger(hours * 2) &&
    hours >= config.minPurchasedHours &&
    hours <= config.maxPurchasedHours;
  if (valid) return [];
  return [
    issue(
      "INVALID_HOURS",
      `Hours must be in half-hour steps between ${config.minPurchasedHours} and ${config.maxPurchasedHours}.`,
      "purchasedHours",
    ),
  ];
}

/** BR-2 and BR-3 for one slot. */
export function validateSlot(
  slot: WeeklySlot,
  field: string,
  config: SchedulingConfig = DEFAULT_SCHEDULING_CONFIG,
): Issue[] {
  const wellFormed =
    Number.isInteger(slot.dayOfWeek) &&
    slot.dayOfWeek >= 1 &&
    slot.dayOfWeek <= 7 &&
    Number.isInteger(slot.startMinute) &&
    Number.isInteger(slot.endMinute) &&
    slot.startMinute >= 0 &&
    slot.endMinute <= 24 * 60;
  if (!wellFormed) return [issue("INVALID_SLOT", SCHEDULE_MESSAGES.INVALID_SLOT, field)];

  const issues: Issue[] = [];
  const duration = slotMinutes(slot);
  if (
    slot.startMinute % STEP_MINUTES !== 0 ||
    slot.endMinute % STEP_MINUTES !== 0 ||
    duration < config.minSlotMinutes ||
    duration > config.maxSlotMinutes
  ) {
    issues.push(issue("INVALID_SLOT_DURATION", SCHEDULE_MESSAGES.INVALID_SLOT_DURATION, field));
  }
  if (
    slot.startMinute < config.operatingStartMinute ||
    slot.endMinute > config.operatingEndMinute
  ) {
    issues.push(
      issue(
        "OUTSIDE_OPERATING_HOURS",
        `Sessions must be between ${formatClock(config.operatingStartMinute)} and ${formatClock(config.operatingEndMinute)}.`,
        field,
      ),
    );
  }
  return issues;
}

/** BR-4: one issue per overlapping pair. */
export function findOverlaps(slots: readonly WeeklySlot[]): Issue[] {
  const issues: Issue[] = [];
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (slotsOverlap(slots[i], slots[j])) {
        issues.push(
          issue("SLOTS_OVERLAP", SCHEDULE_MESSAGES.SLOTS_OVERLAP, `slots.${i}`, `slots.${j}`),
        );
      }
    }
  }
  return issues;
}

/** BR-6: start date is today or later (center time zone) and at most N days ahead. */
export function validateStartDate(
  startDate: string,
  now: Date,
  config: SchedulingConfig = DEFAULT_SCHEDULING_CONFIG,
): Issue[] {
  const date = parseLocalDate(startDate);
  const today = instantToZoned(now, config.timeZone).date;
  const latest = addDays(today, config.maxStartDaysAhead);
  if (date && compareLocalDates(date, today) >= 0 && compareLocalDates(date, latest) <= 0) {
    return [];
  }
  return [
    issue(
      "INVALID_START_DATE",
      `Choose a start date within the next ${config.maxStartDaysAhead} days.`,
      "startDate",
    ),
  ];
}

/**
 * Checks a requested schedule against BR-1 to BR-7 and returns every problem found,
 * so the form can show them all at once (FR-S5). The server runs the same function (FR-S7).
 */
export function validateSchedule(
  request: ScheduleRequest,
  options: ValidateOptions,
): Result<ValidatedSchedule, ScheduleErrorCode> {
  const config = options.config ?? DEFAULT_SCHEDULING_CONFIG;
  const issues: Issue[] = [];

  const hourIssues = validatePurchasedHours(request.purchasedHours, config);
  issues.push(...hourIssues);

  if (request.slots.length === 0) {
    issues.push(issue("NO_SLOTS", SCHEDULE_MESSAGES.NO_SLOTS, "slots"));
  }

  const slotIssues = request.slots.flatMap((slot, i) => validateSlot(slot, `slots.${i}`, config));
  issues.push(...slotIssues);
  const slotsWellFormed = !slotIssues.some((i) => i.code === "INVALID_SLOT");
  if (slotsWellFormed) issues.push(...findOverlaps(request.slots));

  if (hourIssues.length === 0 && slotsWellFormed && request.slots.length > 0) {
    const purchased = hoursToMinutes(request.purchasedHours);
    const load = weeklyLoadMinutes(request.slots);
    if (load > purchased) {
      issues.push(
        issue(
          "SCHEDULE_EXCEEDS_HOURS",
          `Your weekly schedule adds up to ${formatHours(load)} but you are enrolling for ${formatHours(purchased)}. Remove sessions or increase your hours.`,
          "slots",
          "purchasedHours",
        ),
      );
    }
  }

  issues.push(...validateStartDate(request.startDate, options.now, config));

  if (issues.length > 0) return { ok: false, issues };
  return {
    ok: true,
    value: {
      purchasedMinutes: hoursToMinutes(request.purchasedHours),
      startDate: parseLocalDate(request.startDate)!,
      weeklyLoadMinutes: weeklyLoadMinutes(request.slots),
    },
  };
}
