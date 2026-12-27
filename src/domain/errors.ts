/**
 * Stable error codes produced by the domain layer. API handlers map these to the shared
 * `{ error: { code, message, fields } }` response format; the codes themselves must not change.
 */
export type ScheduleErrorCode =
  | "INVALID_HOURS" // BR-1
  | "INVALID_SLOT" // malformed slot (day of week or minutes not integers in range)
  | "INVALID_SLOT_DURATION" // BR-2
  | "OUTSIDE_OPERATING_HOURS" // BR-3
  | "SLOTS_OVERLAP" // BR-4
  | "SCHEDULE_EXCEEDS_HOURS" // BR-5
  | "INVALID_START_DATE" // BR-6
  | "NO_SLOTS"; // BR-7

export type BookingErrorCode = "INSUFFICIENT_HOURS"; // BR-17

export type DomainErrorCode = ScheduleErrorCode | BookingErrorCode;

export interface DomainIssue<C extends DomainErrorCode = DomainErrorCode> {
  readonly code: C;
  readonly message: string;
  /** Input field(s) the issue refers to, e.g. "purchasedHours", "slots.1", "startDate". */
  readonly fields: readonly string[];
}

export type Result<T, C extends DomainErrorCode = DomainErrorCode> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly DomainIssue<C>[] };

/** Thrown by `assert*` helpers when a caller needs to abort (e.g. inside a DB transaction). */
export class DomainError<C extends DomainErrorCode = DomainErrorCode> extends Error {
  constructor(public readonly issues: readonly DomainIssue<C>[]) {
    super(issues.map((issue) => issue.message).join(" "));
    this.name = "DomainError";
  }

  get code(): C {
    return this.issues[0].code;
  }
}

export function unwrap<T, C extends DomainErrorCode>(result: Result<T, C>): T {
  if (!result.ok) throw new DomainError(result.issues);
  return result.value;
}
