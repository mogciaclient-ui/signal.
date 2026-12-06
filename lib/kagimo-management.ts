import type { Pool } from "pg";
import { database } from "./store";
import { AppError, jstDay, type Account, type Post, type State } from "./model";
import { aiSettings } from "./ai-settings";
import {
  KAGIMO_MANAGEMENT_ISSUER,
  assertManagementOrganization,
  validOrganizationId,
  type ManagementPrincipal,
} from "./kagimo-management-auth";
type Db = Pick<Pool, "connect">;
const statuses = [
  "draft",
  "pending_approval",
  "rejected",
  "scheduled",
  "publishing",
  "published",
  "failed",
] as const;
export function managementWorkspaceSummary(
  workspace: State["workspace"],
  accounts: Account[],
  posts: Post[],
  operators: { name: string }[],
  at: string,
) {
  const active = accounts.filter((a) => !a.replacedBy);
  const visible = posts.filter((p) => !p.deletedAt);
  const month = jstDay(new Date(at)).slice(0, 7);
  const calls = (workspace.strategies || [])
    .flatMap((s) => s.aiRequests || [])
    .filter((r) => r.at.startsWith(month));
  return {
    id: workspace.id,
    name: workspace.name,
    approvalRequired: workspace.approvalRequired,
    operators: operators.map((o) => ({
      name: o.name,
      role: "operator" as const,
    })),
    snsAccounts: active.map((a) => ({
      platform: a.platform || "instagram",
      username: a.username,
      status: a.status,
      lastSyncedAt: a.lastSyncedAt,
      connectionCheck: a.connectionCheck
        ? {
            status: a.connectionCheck.status,
            checkedAt: a.connectionCheck.checkedAt,
            canPost: a.connectionCheck.canPost ?? null,
            canFetchAnalytics: a.connectionCheck.canFetchAnalytics ?? null,
          }
        : null,
    })),
    posts: {
      total: visible.length,
      byStatus: Object.fromEntries(
        statuses.map((status) => [
          status,
          visible.filter((p) => p.status === status).length,
        ]),
      ),
      nextScheduledAt:
        visible
          .filter((p) => p.status === "scheduled" && p.scheduledAt)
          .map((p) => p.scheduledAt!)
          .sort()[0] || null,
    },
    usage: {
      snsAccounts: {
        used: active.filter((a) => a.status !== "disconnected").length,
        unit: "account",
      },
      ai: {
        month,
        requests: calls.length,
        spentOrReservedUsd: calls.reduce(
          (sum, r) => sum + (r.actualUsd ?? r.reservedUsd),
          0,
        ),
        currency: "USD",
        workspaceBudgetUsd: aiSettings().budgetUsd,
        workspaceRequestLimit: 20,
      },
    },
  };
}
export async function readManagementOrganizations(
  principal: ManagementPrincipal,
  input: { organizationId?: string; after?: string; limit?: number },
  pool: Db = database(),
  at = new Date().toISOString(),
) {
  if (input.organizationId)
    assertManagementOrganization(principal, input.organizationId);
  if (input.after && !validOrganizationId(input.after))
    throw new AppError(400, "ページ位置を確認してください。");
  const limit = input.limit ?? 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50)
    throw new AppError(400, "取得件数は1〜50件で指定してください。");
  const client = await pool.connect();
  try {
    await client.query(
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
    );
    const identity = (
      await client.query(
        `SELECT l.auth_subject FROM signal_identity.links l JOIN signal_operator.operators o ON o.auth_subject=l.auth_subject WHERE l.issuer=$1 AND l.subject=$2 AND l.revoked_at IS NULL AND o.active AND o.is_admin`,
        [KAGIMO_MANAGEMENT_ISSUER, principal.actorSubject],
      )
    ).rows[0];
    if (!identity)
      throw new AppError(403, "有効なMOGCIA管理者との対応付けが必要です。");
    await client.query("SELECT set_config('signal.auth_subject',$1,true)", [
      identity.auth_subject,
    ]);
    const ids = (
      await client.query(
        `SELECT DISTINCT organization_id FROM signal_identity.workspace_bindings WHERE issuer=$1 AND active AND ($2::text[] IS NULL OR organization_id=ANY($2::text[])) AND ($3::text IS NULL OR organization_id=$3) AND ($4::text IS NULL OR organization_id>$4) ORDER BY organization_id LIMIT $5`,
        [
          KAGIMO_MANAGEMENT_ISSUER,
          principal.organizations.includes("*")
            ? null
            : principal.organizations,
          input.organizationId || null,
          input.after || null,
          input.organizationId ? 1 : limit + 1,
        ],
      )
    ).rows.map((r) => String(r.organization_id));
    if (input.organizationId && !ids.length)
      throw new AppError(404, "対応付け済みの会社が見つかりません。");
    const items = [];
    for (const organizationId of ids.slice(0, limit)) {
      const bindings = (
        await client.query(
          `SELECT workspace_id FROM signal_identity.workspace_bindings WHERE issuer=$1 AND organization_id=$2 AND active ORDER BY workspace_id`,
          [KAGIMO_MANAGEMENT_ISSUER, organizationId],
        )
      ).rows;
      const workspaces = [];
      for (const binding of bindings) {
        await client.query("SELECT set_config('signal.workspace_id',$1,true)", [
          binding.workspace_id,
        ]);
        const w = (
          await client.query(
            "SELECT id,name,approval_required,strategies FROM workspaces WHERE id=$1",
            [binding.workspace_id],
          )
        ).rows[0];
        if (!w)
          throw new AppError(
            503,
            "会社のワークスペース設定を確認してください。",
          );
        const accounts = (
          await client.query(
            "SELECT jsonb_build_object('id',id,'platform',payload->'platform','username',payload->'username','status',payload->'status','replacedBy',payload->'replacedBy','lastSyncedAt',payload->'lastSyncedAt','connectionCheck',payload->'connectionCheck') AS payload FROM social_accounts WHERE workspace_id=$1",
            [w.id],
          )
        ).rows.map((r) => r.payload as Account);
        const posts = (
          await client.query(
            "SELECT jsonb_build_object('status',status,'scheduledAt',scheduled_at,'deletedAt',payload->'deletedAt') AS payload FROM posts WHERE workspace_id=$1",
            [w.id],
          )
        ).rows.map((r) => r.payload as Post);
        const operators = (
          await client.query(
            `SELECT o.display_name AS name FROM signal_operator.operator_assignments a JOIN signal_operator.operators o ON o.auth_subject=a.auth_subject WHERE a.workspace_id=$1 AND a.active AND o.active ORDER BY o.display_name,a.auth_subject`,
            [w.id],
          )
        ).rows;
        workspaces.push(
          managementWorkspaceSummary(
            {
              id: w.id,
              name: w.name,
              approvalRequired: w.approval_required,
              strategies: w.strategies,
            },
            accounts,
            posts,
            operators,
            at,
          ),
        );
      }
      items.push({
        organizationId,
        workspaceCount: workspaces.length,
        workspaces,
        usage: {
          snsAccounts: workspaces.reduce(
            (n, w) => n + w.usage.snsAccounts.used,
            0,
          ),
          aiRequests: workspaces.reduce((n, w) => n + w.usage.ai.requests, 0),
          aiSpentOrReservedUsd: workspaces.reduce(
            (n, w) => n + w.usage.ai.spentOrReservedUsd,
            0,
          ),
          month: jstDay(new Date(at)).slice(0, 7),
          currency: "USD",
        },
        contract: null,
      });
    }
    await client.query("COMMIT");
    return {
      asOf: at,
      items,
      nextCursor: ids.length > limit ? ids[limit - 1] : null,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
