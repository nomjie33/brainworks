import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "list");
