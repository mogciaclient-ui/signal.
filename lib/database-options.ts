import type { PoolConfig } from "pg";
export function databaseOptions(
  connectionString: string,
  ca?: string,
): PoolConfig {
  if (!ca) return { connectionString };
  const url = new URL(connectionString);
  // pg otherwise replaces the explicit TLS object with connection-string options.
  for (const key of ["sslmode", "sslrootcert", "sslcert", "sslkey"])
    url.searchParams.delete(key);
  return {
    connectionString: url.toString(),
    ssl: { ca, rejectUnauthorized: true },
  };
}
