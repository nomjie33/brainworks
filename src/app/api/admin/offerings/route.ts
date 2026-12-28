import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "rates");
export const PATCH = (req: Request) => adminRequest(req, "rate");
