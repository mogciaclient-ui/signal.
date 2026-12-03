import { database } from "../lib/store";
const [subject, name = "新しいワークスペース"] = process.argv.slice(2);
if (!subject)
  throw new Error(
    "Usage: node --import tsx scripts/provision-workspace.ts FIREBASE_UID [workspace_name]",
  );
const db = database();
const c = await db.connect();
try {
  await c.query("BEGIN");
  const id = crypto.randomUUID();
  await c.query("INSERT INTO workspaces(id,name) VALUES($1,$2)", [id, name]);
  await c.query(
    "INSERT INTO memberships(workspace_id,auth_subject,role) VALUES($1,$2,$3)",
    [id, subject, "owner"],
  );
  await c.query("COMMIT");
  console.log(`Workspace created: ${id}`);
} catch (e) {
  await c.query("ROLLBACK");
  throw e;
} finally {
  c.release();
  await db.end();
}
