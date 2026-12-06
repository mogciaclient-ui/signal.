import { managementGet } from "../../../../lib/kagimo-management-http";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(req: Request) {
  return managementGet(req);
}
