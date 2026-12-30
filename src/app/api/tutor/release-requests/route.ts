import { releases } from "@/server/services/releases";
export const GET = (req: Request) => releases(req, "tutor");
export const POST = (req: Request) => releases(req, "tutor");
