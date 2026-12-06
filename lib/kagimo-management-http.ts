import { NextResponse } from "next/server";
import { AppError } from "./model";
import { authenticateManagement } from "./kagimo-management-auth";
import { readManagementOrganizations } from "./kagimo-management";
export async function managementGet(req: Request, organizationId?: string) {
  const requestId = crypto.randomUUID();
  const headers = {
    "Cache-Control": "private, no-store",
    Vary: "Authorization",
    "X-Request-Id": requestId,
  };
  try {
    const principal = authenticateManagement(req);
    const url = new URL(req.url);
    const allowed = organizationId ? [] : ["after", "limit"];
    if (
      [...url.searchParams.keys()].some((k) => !allowed.includes(k)) ||
      allowed.some((k) => url.searchParams.getAll(k).length > 1)
    )
      throw new AppError(400, "検索条件を確認してください。");
    const result = await readManagementOrganizations(principal, {
      organizationId,
      after: url.searchParams.get("after") || undefined,
      limit: url.searchParams.has("limit")
        ? Number(url.searchParams.get("limit"))
        : undefined,
    });
    console.info(
      JSON.stringify({
        event: "management_read",
        requestId,
        status: 200,
        resource: organizationId ? "organization" : "organizations",
      }),
    );
    return NextResponse.json(
      organizationId ? { asOf: result.asOf, ...result.items[0] } : result,
      { headers },
    );
  } catch (error) {
    const status = error instanceof AppError ? error.status : 503;
    console.warn(
      JSON.stringify({ event: "management_read", requestId, status }),
    );
    return NextResponse.json(
      {
        error:
          error instanceof AppError
            ? error.message
            : "管理APIのデータ接続を確認してください。",
        requestId,
      },
      { status, headers },
    );
  }
}
