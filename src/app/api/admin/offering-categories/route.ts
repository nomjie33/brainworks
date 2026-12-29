import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "categories");
export const POST = (req: Request) => adminRequest(req, "createCategory");
export const PATCH = (req: Request) => adminRequest(req, "editCategory");
