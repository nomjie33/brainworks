import { spawnSync } from "node:child_process";
if (
  process.env.VERCEL_ENV === "preview" &&
  process.env.VERCEL_GIT_COMMIT_REF === "BW-026-release-audit"
) {
  const result = spawnSync(
    process.execPath,
    ["node_modules/vitest/vitest.mjs", "run", "tests/unit/pilot-once.test.ts"],
    { stdio: "inherit" },
  );
  process.exitCode = result.status ?? 1;
}
