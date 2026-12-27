import type { Pool } from "pg";
type OperatorDatabase = Pick<Pool, "query" | "connect">;
import { database } from "./store";
import { AppError, type Actor, type Role, demo } from "./model";
import { seed, DEMO_WORKSPACE } from "./seed";
export type Notice = {
  scope: string;
  message: string;
  active: boolean;
  revision: number;
  updatedAt: string | null;
  updatedBy?:string;
  history?:{actor:string;message:string;active:boolean;at:string}[];
};
export type Access = {
  uid?: string;
  admin?: boolean;
  operator: boolean;
  canManageNotices: boolean;
  workspaces: { id: string; name: string; role: Role }[];
};
export async function accessFor(
  subject: string,
  db?: OperatorDatabase,
): Promise<Access> {
  if (demo())
    return {
      operator: false,
      canManageNotices: false,
      workspaces: [
        { id: DEMO_WORKSPACE, name: seed().workspace.name, role: "owner" },
      ],
    };
  const client = await (db || database()).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('signal.auth_subject',$1,true)", [
      subject,
    ]);
    const operator = await client.query(
      "SELECT can_manage_notices,is_admin FROM signal_operator.operators WHERE auth_subject=$1 AND active",
      [subject],
    );
    const admin = operator.rows[0]?.is_admin === true;
    const rows = admin ? await client.query("SELECT id,name,'admin' AS role FROM workspaces ORDER BY name,id") : await client.query(
      `SELECT w.id,w.name,m.role FROM memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.auth_subject=$1
      UNION ALL SELECT w.id,w.name,'operator' AS role FROM signal_operator.operator_assignments a JOIN workspaces w ON w.id=a.workspace_id JOIN signal_operator.operators o ON o.auth_subject=a.auth_subject AND o.active WHERE a.auth_subject=$1 AND a.active AND NOT EXISTS(SELECT 1 FROM memberships m WHERE m.workspace_id=a.workspace_id AND m.auth_subject=$1) ORDER BY name,id`,
      [subject],
    );
    await client.query("COMMIT");
    return {
      uid: subject,
      admin,
      operator: !!operator.rowCount,
      canManageNotices: operator.rows[0]?.can_manage_notices === true,
      workspaces: rows.rows,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export function requireAssigned(access: Access, id: unknown) {
  if (typeof id !== "string" || !access.workspaces.some((w) => w.id === id))
    throw new AppError(
      403,
      "担当または所属しているワークスペースを選択してください。",
    );
  return id;
}
export async function noticeFor(
  workspaceId: string,
  db?: OperatorDatabase,
): Promise<Notice | null> {
  if (demo()) return null;
  const result = await (db || database()).query(
    "SELECT scope,message,active,revision,updated_at AS \"updatedAt\" FROM signal_operator.operator_notices WHERE active AND scope IN ('global',$1) ORDER BY (scope=$1) DESC LIMIT 1",
    [workspaceId],
  );
  return result.rows[0] || null;
}
export async function manageNotice(
  subject: string,
  input?: Record<string, unknown>,
  pool?: OperatorDatabase,
) {
  if (demo())
    throw new AppError(403, "デモでは運営のお知らせを変更できません。");
  pool ||= database();
  const access = await accessFor(subject, pool);
  if (!access.operator || !access.canManageNotices)
    throw new AppError(403, "運営のお知らせを管理する権限がありません。");
  if(input?.action==='list'){
    const scopes=['global',...access.workspaces.map(w=>w.id)];
    return {items:(await pool.query('SELECT scope,message,active,revision,updated_at AS "updatedAt",updated_by AS "updatedBy",history FROM signal_operator.operator_notices WHERE scope=ANY($1::text[]) ORDER BY updated_at DESC',[scopes])).rows};
  }
  const scope = input?.scope || "global";
  if (scope !== "global") requireAssigned(access, scope);
  if (!input || input.action === "read") {
    const r = await pool.query(
      'SELECT scope,message,active,revision,updated_at AS "updatedAt",updated_by AS "updatedBy",history FROM signal_operator.operator_notices WHERE scope=$1',
      [scope],
    );
    return (
      r.rows[0] || {
        scope,
        message: "",
        active: false,
        revision: 0,
        updatedAt: null,
      }
    );
  }
  if (
    typeof input.message !== "string" ||
    input.message.length > 500 ||
    typeof input.active !== "boolean" ||
    !Number.isInteger(input.revision) ||
    (input.active && !input.message.trim())
  )
    throw new AppError(400, "500文字以内のお知らせを入力してください。");
  const db = await (pool || database()).connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT set_config('signal.auth_subject',$1,true)", [
      subject,
    ]);
    const r = await db.query(
      `INSERT INTO signal_operator.operator_notices(scope,message,active,revision,updated_by,history) VALUES($1,$2,$3,1,$4,jsonb_build_array(jsonb_build_object('actor',$4::text,'message',$2::text,'active',$3::boolean,'at',now()))) ON CONFLICT(scope) DO UPDATE SET message=$2,active=$3,revision=operator_notices.revision+1,updated_by=$4,updated_at=now(),history=operator_notices.history || jsonb_build_array(jsonb_build_object('actor',$4::text,'message',$2::text,'active',$3::boolean,'at',now())) WHERE operator_notices.revision=$5 RETURNING scope,message,active,revision,updated_at AS "updatedAt"`,
      [scope, input.message.trim(), input.active, subject, input.revision],
    );
    if (!r.rowCount || (input.revision !== 0 && r.rows[0].revision === 1))
      throw new AppError(
        409,
        "お知らせが更新されています。読み直してから保存してください。",
      );
    await db.query("COMMIT");
    return r.rows[0];
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export async function registeredOperators(subject: string, pool?: OperatorDatabase) {
  if (demo()) return [];
  const db = pool || database();
  const admin = await db.query("SELECT auth_subject FROM signal_operator.operators WHERE auth_subject=$1 AND active AND is_admin",[subject]);
  if (!admin.rowCount) throw new AppError(403,"運営管理者だけが運用代行を確認できます。");
  return (await db.query("SELECT auth_subject AS uid,display_name AS name FROM signal_operator.operators WHERE active AND NOT is_admin ORDER BY display_name,auth_subject")).rows;
}
export async function workspaceOperators(
  actor: Actor,
  input?: Record<string, unknown>,
  pool?: OperatorDatabase,
) {
  if (demo()) throw new AppError(403, "デモでは運営担当を変更できません。");
  const db = await (pool || database()).connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT set_config('signal.workspace_id',$1,true)", [
      actor.workspaceId,
    ]);
    await db.query("SELECT set_config('signal.auth_subject',$1,true)", [
      actor.subject,
    ]);
    const administrator = await db.query("SELECT auth_subject FROM signal_operator.operators WHERE auth_subject=$1 AND active AND is_admin", [actor.subject]);
    if (!administrator.rowCount) throw new AppError(403, "運営管理者だけが運用代行の割り当てを設定できます。");
    if (input) {
      const uid = input.uid;
      if (
        typeof uid !== "string" ||
        !/^[A-Za-z0-9_-]{20,128}$/.test(uid) ||
        !["assign", "revoke"].includes(String(input.action))
      )
        throw new AppError(400, "運営担当のUIDを確認してください。");
      if (input.action === "assign") {
        const op = await db.query(
          "SELECT auth_subject FROM signal_operator.operators WHERE auth_subject=$1 AND active",
          [uid],
        );
        if (!op.rowCount)
          throw new AppError(400, "登録済みの運営担当UIDを指定してください。");
        const existing = await db.query(
          "SELECT role FROM memberships WHERE workspace_id=$1 AND auth_subject=$2",
          [actor.workspaceId, uid],
        );
        if (existing.rowCount)
          throw new AppError(
            409,
            "このユーザーには既存の所属権限があります。自動では置き換えません。",
          );
        await db.query(
          "INSERT INTO signal_operator.operator_assignments(workspace_id,auth_subject,active,updated_by) VALUES($1,$2,true,$3) ON CONFLICT(workspace_id,auth_subject) DO UPDATE SET active=true,updated_by=$3,updated_at=now()",
          [actor.workspaceId, uid, actor.subject],
        );
      } else
        await db.query(
          "UPDATE signal_operator.operator_assignments SET active=false,updated_by=$3,updated_at=now() WHERE workspace_id=$1 AND auth_subject=$2",
          [actor.workspaceId, uid, actor.subject],
        );
      await db.query(
        "INSERT INTO signal_operator.operator_access_events(id,workspace_id,auth_subject,actor,action) VALUES($1,$2,$3,$4,$5)",
        [
          crypto.randomUUID(),
          actor.workspaceId,
          uid,
          actor.subject,
          input.action,
        ],
      );
    }
    const result = await db.query(
      "SELECT a.auth_subject AS uid,o.display_name AS name FROM signal_operator.operator_assignments a JOIN signal_operator.operators o ON o.auth_subject=a.auth_subject WHERE a.workspace_id=$1 AND a.active ORDER BY o.display_name,a.auth_subject",
      [actor.workspaceId],
    );
    await db.query("COMMIT");
    return result.rows;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
