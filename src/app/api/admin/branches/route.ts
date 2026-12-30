import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "branches");
export const POST = (req: Request) => adminRequest(req, "createBranch");
export const PATCH = (req: Request) => adminRequest(req, "editBranch");
