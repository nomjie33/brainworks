import { releases } from "@/server/services/releases";
export const GET = (req: Request) => releases(req, "admin");
export const PATCH = (req: Request) => releases(req, "admin");
