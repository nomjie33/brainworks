/** Display status, computed from the time rather than stored (BR-10 to BR-13). */
export type SessionDisplayStatus = "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";

/** Matches the Prisma `SessionSource` enum. */
export type SessionSource = "GENERATED" | "MAKEUP" | "ADDITIONAL";

export interface SessionTiming {
  readonly startsAt: Date;
  readonly endsAt: Date;
  /** Set when the session was cancelled (stored status CANCELLED). */
  readonly cancelledAt?: Date | null;
}

export function getSessionStatus(session: SessionTiming, now: Date): SessionDisplayStatus {
  if (session.cancelledAt) return "CANCELLED";
  const t = now.getTime();
  if (t < session.startsAt.getTime()) return "UPCOMING";
  if (t < session.endsAt.getTime()) return "ONGOING";
  return "COMPLETED";
}
