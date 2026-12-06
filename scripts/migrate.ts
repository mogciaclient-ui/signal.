import { readFile } from "node:fs/promises";
import { database } from "../lib/store";
const db = database();
try {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    for (const name of ["001_core.sql", "002_private_api.sql"])
      await client.query(
        await readFile(new URL(`../db/${name}`, import.meta.url), "utf8"),
      );
    await client.query(
      await readFile(
        new URL(
          "../supabase/migrations/20261205222141_operator_support.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await client.query(await readFile(new URL("../supabase/migrations/20261206023907_managed_settings_roles.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../supabase/migrations/20261206041203_kagimo_management_readonly.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../supabase/migrations/20261206090000_common_profile.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../supabase/migrations/20261206061915_kagimo_login_pilot.sql", import.meta.url), "utf8"));
    await client.query(await readFile(new URL("../supabase/migrations/20261206064859_identity_management_api.sql", import.meta.url), "utf8"));
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
  console.log("Signal v2 migration completed");
} finally {
  await db.end();
}
