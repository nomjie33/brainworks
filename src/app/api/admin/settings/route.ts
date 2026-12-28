import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "settings");
export const PUT = (req: Request) => adminRequest(req, "instructions");
