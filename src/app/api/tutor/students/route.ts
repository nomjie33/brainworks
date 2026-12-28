import { studentRequest } from "@/server/services/tutor.service";
export function GET(req: Request) {
  return studentRequest(req);
}
