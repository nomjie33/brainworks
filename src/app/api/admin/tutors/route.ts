import { adminRequest } from "@/server/services/admin.service";
export const GET = (req: Request) => adminRequest(req, "tutors");
export const POST = (req: Request) => adminRequest(req, "createTutor");
export const PATCH = (req: Request) => adminRequest(req, "editTutor");
