import { randomUUID, createHash } from "node:crypto";
import { expect, it, vi } from "vitest";
import { assignmentCron } from "@/server/services/assignment-mail";

vi.mock("@/server/repositories/assignment-mail", () => ({
  claimAssignments: async () =>
    ["TUTOR_ASSIGNED", "ADMIN_UNASSIGNED_ALERT"].map((kind, i) => ({
      kind,
      id: randomUUID(),
      recipient: process.env.PREVIEW_TEST_INBOX,
      reference: "DEMO-ONLY-" + i,
      tutor: "Demo Tutor",
      student: "Demo Student",
      programs: "Sample mathematics",
      sessions: ["Example only — Monday at 10 AM"],
      attempts: 1,
    })),
  finishAssignment: async () => {},
}));

it.skipIf(
  process.env.VERCEL_ENV !== "preview" ||
    process.env.VERCEL_GIT_COMMIT_REF !== "BW-026-release-audit",
)(
  "pilot SMTP acceptance",
  async () => {
    const e = process.env;
    if (
      Date.now() > Date.parse("2026-12-30T05:50:00Z") ||
      !e.VERCEL_GIT_COMMIT_MESSAGE?.startsWith("test(BW-025): preview pilot 7d4621")
    )
      throw Error("Inactive pilot");
    if (
      e.MAIL_PROVIDER !== "gmail-pilot" ||
      !e.GMAIL_APP_PASSWORD ||
      createHash("sha256")
        .update(e.PREVIEW_TEST_INBOX ?? "")
        .digest("hex") !== "e610a5076da05b1c3b29415f712e0960a0405ac65722d0a6cfcc5f7605b71e5c"
    )
      throw Error("Unexpected pilot settings");
    const secret = randomUUID();
    vi.stubEnv("CRON_SECRET", secret);
    vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "true");
    vi.stubEnv("AUTH_URL", "https://example.invalid");
    const res = await assignmentCron(
      new Request("https://example.invalid/", { headers: { authorization: "Bearer " + secret } }),
    );
    expect(await res.json()).toEqual({ sent: 2, failed: 0 });
  },
  40000,
);
