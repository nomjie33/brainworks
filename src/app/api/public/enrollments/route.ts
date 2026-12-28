import { getEnv } from "@/lib/env";
import { submit, withinLimit } from "@/server/services/submission.service";
export async function POST(request: Request) {
  const error = (status: number, code: string, message: string) =>
    Response.json({ error: { code, message, fields: {} } }, { status });
  if (!getEnv().FLAG_PUBLIC_ENROLLMENT) return error(404, "DISABLED", "Enrollment is closed.");
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return error(415, "INVALID_FORMAT", "Send JSON.");
  try {
    const ip = process.env.VERCEL
      ? (request.headers.get("x-vercel-forwarded-for")?.split(",")[0] ?? "unknown")
      : "local";
    if (!(await withinLimit(ip)))
      return error(429, "RATE_LIMIT", "Please wait a minute before retrying.");
    const bytes = await request.text();
    if (bytes.length > 32768) return error(413, "TOO_LARGE", "Request too large.");
    let raw;
    try {
      raw = JSON.parse(bytes);
    } catch {
      return error(400, "INVALID_JSON", "Invalid JSON.");
    }
    const { body, status } = await submit(raw);
    return Response.json(body, { status });
  } catch {
    return error(503, "UNAVAILABLE", "Please retry shortly using the same form.");
  }
}
