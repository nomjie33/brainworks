import { poolRequest } from "@/server/services/tutor.service";
export function GET(req: Request) {
  return poolRequest(req);
}
