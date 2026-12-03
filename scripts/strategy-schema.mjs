import pg from "pg";
const c = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 30000,
});
try {
  await c.connect();
  await c.query("SET lock_timeout='5s'");
  await c.query(
    "ALTER TABLE public.workspaces ADD COLUMN IF NOT EXISTS strategies jsonb NOT NULL DEFAULT '[]'::jsonb",
  );
  const result = await c.query(
    "SELECT data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='workspaces' AND column_name='strategies'",
  );
  if (
    result.rows[0]?.data_type !== "jsonb" ||
    result.rows[0]?.is_nullable !== "NO"
  )
    throw Error("Schema validation failed");
  console.log(JSON.stringify({ strategySchemaReady: true }));
} catch (error) {
  console.error(
    JSON.stringify({
      strategySchemaReady: false,
      code: error.code || error.name,
    }),
  );
  process.exitCode = 1;
} finally {
  await c.end();
}
